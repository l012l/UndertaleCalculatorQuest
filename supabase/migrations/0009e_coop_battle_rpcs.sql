-- Phase 12e: Co-op unlocked level enforcement, frozen individual progress,
-- proportional individual rewards & team victory/defeat separation

CREATE OR REPLACE FUNCTION public.start_coop_battle(
  p_lobby_id uuid,
  p_expression text,
  p_formatted_result text,
  p_result_value double precision,
  p_operator text,
  p_difficulty_level integer,
  p_duration_ms integer,
  p_max_hp integer DEFAULT 20
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_room public.lobby_rooms%ROWTYPE;
  v_eval RECORD;
  v_diff integer;
  v_duration integer;
  v_leader_unlocked integer := 1;
  v_room_min_unlocked integer := 1000;
  v_blocking_username text := NULL;
  v_rec RECORD;
  v_participants jsonb;
  v_seed bigint;
  v_max_hp integer;
  v_session public.game_sessions%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT internal.is_lobby_member(p_lobby_id, v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'No perteneces a esta sala.');
  END IF;

  SELECT * INTO v_room
  FROM public.lobby_rooms
  WHERE id = p_lobby_id
  FOR UPDATE;

  IF NOT FOUND OR v_room.status = 'closed' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'La sala ya no existe.');
  END IF;

  IF v_room.leader_id <> v_uid THEN
    RETURN jsonb_build_object('ok', false, 'code', 'LEADER_ONLY', 'message', 'EL LÍDER DEBE INICIAR LA BATALLA');
  END IF;

  IF v_room.status <> 'waiting' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_ACTIVE', 'message', 'Ya hay un combate en curso.');
  END IF;

  SELECT * INTO v_eval FROM internal.evaluate_math_expression(p_expression);
  IF NOT coalesce(v_eval.ok, false) THEN
    RETURN jsonb_build_object('ok', false, 'code', coalesce(v_eval.err_code, 'SYNTAX'), 'message', 'EXPRESIÓN INCOMPLETA O INVÁLIDA');
  END IF;

  v_diff := internal.compute_difficulty_level(v_eval.val);
  v_duration := internal.compute_battle_duration_ms(v_diff);

  FOR v_rec IN
    SELECT p.id, p.username, greatest(1, least(1000, p.max_level_reached)) AS unlocked
    FROM public.lobby_members lm
    JOIN public.profiles p ON p.id = lm.user_id
    WHERE lm.lobby_id = p_lobby_id
    ORDER BY (lm.user_id = v_room.leader_id) DESC, lm.join_order ASC
  LOOP
    IF v_rec.id = v_uid THEN
      v_leader_unlocked := v_rec.unlocked;
    END IF;
    IF v_rec.unlocked < v_room_min_unlocked THEN
      v_room_min_unlocked := v_rec.unlocked;
      v_blocking_username := v_rec.username;
    END IF;
  END LOOP;

  IF v_diff > v_leader_unlocked THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'LEVEL_LOCKED',
      'unlocked_level', v_leader_unlocked,
      'attempted_level', v_diff,
      'message', 'NIVEL BLOQUEADO · TU NIVEL MÁXIMO ACTUAL ES ' || v_leader_unlocked
    );
  END IF;

  IF v_diff > v_room_min_unlocked THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'TEAM_LEVEL_LOCKED',
      'unlocked_level', v_room_min_unlocked,
      'attempted_level', v_diff,
      'blocking_username', v_blocking_username,
      'message', 'NIVEL BLOQUEADO · ' || coalesce(v_blocking_username, 'Un aliado') || ' TIENE NIVEL MÁXIMO ACTUAL ' || v_room_min_unlocked
    );
  END IF;

  v_max_hp := least(50, greatest(10, coalesce(p_max_hp, 20)));
  v_seed := floor(random() * 2147483640)::bigint + 1;

  WITH ordered_members AS (
    SELECT
      lm.user_id,
      pp.username,
      pp.avatar_url,
      (lm.user_id = v_room.leader_id) AS is_leader,
      greatest(1, least(1000, pp.max_level_reached)) AS unlocked_level,
      row_number() OVER (ORDER BY (lm.user_id = v_room.leader_id) DESC, lm.join_order ASC) - 1 AS slot_index
    FROM public.lobby_members lm
    JOIN public.player_profiles pp ON pp.id = lm.user_id
    WHERE lm.lobby_id = p_lobby_id
  )
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'user_id', user_id,
        'username', username,
        'avatar_url', avatar_url,
        'is_leader', is_leader,
        'slot_index', slot_index,
        'hp', v_max_hp,
        'max_hp', v_max_hp,
        'alive', true,
        'survival_ms', 0,
        'survival_pct', 0,
        'phase_reached', 1,
        'phase_progress', 0,
        'attacks_dodged', 0,
        'reward_points', 0,
        'bonus_points', 0,
        'unlocked_level_before', unlocked_level,
        'unlocked_level_after', unlocked_level,
        'level_unlocked', NULL
      )
      ORDER BY slot_index ASC
    ),
    '[]'::jsonb
  ) INTO v_participants
  FROM ordered_members;

  INSERT INTO public.game_sessions (
    lobby_id,
    started_by,
    seed,
    start_at,
    expression,
    formatted_result,
    result_value,
    operator,
    difficulty_level,
    duration_ms,
    status,
    participants
  )
  VALUES (
    p_lobby_id,
    v_uid,
    v_seed,
    now() + interval '2600 milliseconds',
    left(btrim(coalesce(p_expression, '0')), 120),
    left(coalesce(p_formatted_result, v_eval.val::text), 64),
    v_eval.val,
    v_eval.primary_operator,
    v_diff,
    v_duration,
    'fracturing',
    v_participants
  )
  RETURNING * INTO v_session;

  INSERT INTO public.game_events (session_id, user_id, event_type, payload)
  VALUES (
    v_session.id,
    v_uid,
    'start',
    jsonb_build_object('seed', v_seed, 'difficulty_level', v_session.difficulty_level)
  );

  UPDATE public.lobby_rooms
  SET status = 'in_battle',
      active_session_id = v_session.id,
      calc_expression = left(coalesce(p_expression, ''), 42),
      calc_result_preview = left(coalesce(p_formatted_result, v_eval.val::text), 32),
      calc_last_key = '=',
      calc_seq = v_room.calc_seq + 1,
      calc_editor_id = NULL,
      calc_lock_expires_at = NULL,
      updated_at = now()
  WHERE id = p_lobby_id;

  RETURN jsonb_build_object('ok', true, 'session', to_jsonb(v_session));
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_coop_session_active(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_session public.game_sessions%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_session
  FROM public.game_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND OR v_session.lobby_id IS NULL OR NOT internal.is_lobby_member(v_session.lobby_id, v_uid) THEN
    RETURN jsonb_build_object('ok', false);
  END IF;

  IF v_session.status = 'fracturing' THEN
    UPDATE public.game_sessions
    SET status = 'active',
        activated_at = coalesce(activated_at, now())
    WHERE id = p_session_id
    RETURNING * INTO v_session;
  END IF;

  RETURN jsonb_build_object('ok', true, 'session', to_jsonb(v_session));
END;
$$;

CREATE OR REPLACE FUNCTION public.report_coop_player_progress(
  p_session_id uuid,
  p_hp integer,
  p_alive boolean,
  p_survival_ms integer DEFAULT 0,
  p_attacks_dodged integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_session public.game_sessions%ROWTYPE;
  v_updated_participants jsonb := '[]'::jsonb;
  v_final_participants jsonb := '[]'::jsonb;
  v_elem jsonb;
  v_elem_uid uuid;
  v_clamped_hp integer;
  v_prev_hp integer;
  v_prev_alive boolean;
  v_prev_surv integer;
  v_prev_dodged integer;
  v_elapsed_wall_ms integer;
  v_clamped_surv integer;
  v_clamped_dodged integer;
  v_ratio double precision;
  v_phase_count integer;
  v_scaled double precision;
  v_phase_reached integer;
  v_in_phase_pct integer;
  v_any_alive boolean := false;
  v_is_participant boolean := false;
  v_p_profile public.profiles%ROWTYPE;
  v_calc jsonb;
  v_ind_reward integer;
  v_max_reward integer := 0;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_session
  FROM public.game_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Sesión no encontrada.');
  END IF;

  IF v_session.lobby_id IS NOT NULL THEN
    PERFORM 1 FROM public.lobby_rooms WHERE id = v_session.lobby_id FOR UPDATE;
  END IF;

  IF v_session.status IN ('won', 'lost', 'aborted') OR v_session.rewards_granted_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'already_completed', true, 'session', to_jsonb(v_session));
  END IF;

  v_elapsed_wall_ms := greatest(300, floor(extract(epoch FROM (now() - v_session.created_at)) * 1000.0)::integer + 1000);
  v_phase_count := CASE WHEN v_session.difficulty_level >= 501 THEN 3 WHEN v_session.difficulty_level >= 51 THEN 2 ELSE 1 END;

  FOR v_elem IN SELECT value FROM jsonb_array_elements(v_session.participants)
  LOOP
    v_elem_uid := (v_elem->>'user_id')::uuid;
    IF v_elem_uid = v_uid THEN
      v_is_participant := true;
      v_prev_hp := coalesce((v_elem->>'hp')::integer, 20);
      v_prev_alive := coalesce((v_elem->>'alive')::boolean, true);
      v_prev_surv := coalesce((v_elem->>'survival_ms')::integer, 0);
      v_prev_dodged := coalesce((v_elem->>'attacks_dodged')::integer, 0);

      -- Freeze stats upon elimination so Spectator Mode never inflates survival
      IF v_prev_alive THEN
        v_clamped_hp := least(v_prev_hp, greatest(0, coalesce(p_hp, 0)));
        v_clamped_surv := least(
          v_session.duration_ms,
          v_elapsed_wall_ms,
          greatest(v_prev_surv, greatest(0, coalesce(p_survival_ms, 0)))
        );
        v_clamped_dodged := greatest(v_prev_dodged, least(300, coalesce(p_attacks_dodged, 0)));

        v_ratio := least(1.0, greatest(0.0, v_clamped_surv::double precision / greatest(1, v_session.duration_ms)::double precision));
        v_scaled := v_ratio * v_phase_count;
        v_phase_reached := CASE WHEN v_ratio >= 0.999 THEN v_phase_count ELSE least(v_phase_count, 1 + floor(v_scaled)::integer) END;
        v_in_phase_pct := CASE WHEN v_ratio >= 0.999 THEN 100 ELSE greatest(0, least(100, round((v_scaled - floor(v_scaled)) * 100.0)::integer)) END;

        IF v_clamped_hp = 0 OR NOT coalesce(p_alive, false) THEN
          v_elem := v_elem || jsonb_build_object(
            'hp', 0,
            'alive', false,
            'survival_ms', v_clamped_surv,
            'survival_pct', greatest(0, least(100, round(v_ratio * 100.0)::integer)),
            'phase_reached', v_phase_reached,
            'phase_progress', v_in_phase_pct,
            'attacks_dodged', v_clamped_dodged
          );
        ELSE
          v_elem := v_elem || jsonb_build_object(
            'hp', v_clamped_hp,
            'alive', true,
            'survival_ms', v_clamped_surv,
            'survival_pct', greatest(0, least(100, round(v_ratio * 100.0)::integer)),
            'phase_reached', v_phase_reached,
            'phase_progress', v_in_phase_pct,
            'attacks_dodged', v_clamped_dodged
          );
        END IF;
      END IF;
    END IF;

    IF coalesce((v_elem->>'alive')::boolean, false) THEN
      v_any_alive := true;
    END IF;

    v_updated_participants := v_updated_participants || jsonb_build_array(v_elem);
  END LOOP;

  IF NOT v_is_participant THEN
    RETURN jsonb_build_object('ok', false, 'message', 'No eres participante de este combate.');
  END IF;

  IF NOT p_alive THEN
    INSERT INTO public.game_events (session_id, user_id, event_type, payload)
    VALUES (p_session_id, v_uid, 'eliminated', jsonb_build_object('survival_ms', p_survival_ms));
  END IF;

  IF NOT v_any_alive THEN
    -- Team Defeat: proportional individual rewards based on each member's frozen progress, ZERO level unlocks!
    FOR v_elem IN SELECT value FROM jsonb_array_elements(v_updated_participants)
    LOOP
      v_elem_uid := (v_elem->>'user_id')::uuid;
      SELECT * INTO v_p_profile FROM public.profiles WHERE id = v_elem_uid FOR UPDATE;

      v_clamped_surv := coalesce((v_elem->>'survival_ms')::integer, 0);
      v_clamped_dodged := coalesce((v_elem->>'attacks_dodged')::integer, 0);

      v_calc := internal.compute_individual_reward(
        v_session.difficulty_level,
        v_session.duration_ms,
        v_clamped_surv,
        false,
        false,
        false,
        0,
        v_clamped_dodged,
        0
      );
      v_ind_reward := (v_calc->>'reward_points')::integer;
      v_max_reward := greatest(v_max_reward, v_ind_reward);

      v_p_profile := internal.apply_battle_stats_to_user(
        v_elem_uid,
        v_session.expression,
        v_session.result_value,
        v_session.operator,
        v_session.difficulty_level,
        false,
        (v_calc->>'survival_ms')::integer,
        0,
        v_clamped_dodged,
        v_ind_reward
      );

      v_elem := v_elem || jsonb_build_object(
        'survival_ms', (v_calc->>'survival_ms')::integer,
        'survival_pct', (v_calc->>'survival_pct')::integer,
        'phase_reached', (v_calc->>'phase_reached')::integer,
        'phase_progress', (v_calc->>'phase_progress')::integer,
        'reward_points', v_ind_reward,
        'bonus_points', 0,
        'unlocked_level_before', v_p_profile.max_level_reached,
        'unlocked_level_after', v_p_profile.max_level_reached,
        'level_unlocked', NULL
      );
      v_final_participants := v_final_participants || jsonb_build_array(v_elem);
    END LOOP;

    UPDATE public.game_sessions
    SET participants = v_final_participants,
        status = 'lost',
        all_survived = false,
        bonus_points = 0,
        reward_points = v_max_reward,
        rewards_granted_at = now(),
        completed_at = now()
    WHERE id = p_session_id
    RETURNING * INTO v_session;

    INSERT INTO public.game_events (session_id, user_id, event_type, payload)
    VALUES (p_session_id, v_uid, 'defeat', jsonb_build_object('max_reward_points', v_max_reward));

    UPDATE public.lobby_rooms
    SET status = 'waiting',
        active_session_id = NULL,
        updated_at = now()
    WHERE id = v_session.lobby_id;

    RETURN jsonb_build_object('ok', true, 'team_lost', true, 'session', to_jsonb(v_session));
  ELSE
    UPDATE public.game_sessions
    SET participants = v_updated_participants,
        status = CASE WHEN status = 'fracturing' THEN 'active' ELSE status END,
        activated_at = coalesce(activated_at, now())
    WHERE id = p_session_id
    RETURNING * INTO v_session;

    RETURN jsonb_build_object('ok', true, 'team_lost', false, 'session', to_jsonb(v_session));
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.report_coop_player_state(
  p_session_id uuid,
  p_hp integer,
  p_alive boolean,
  p_survival_ms integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN public.report_coop_player_progress(p_session_id, p_hp, p_alive, p_survival_ms, 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_coop_battle(
  p_session_id uuid,
  p_attacks_dodged integer DEFAULT 0,
  p_hp_remaining integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_session public.game_sessions%ROWTYPE;
  v_updated_participants jsonb := '[]'::jsonb;
  v_final_participants jsonb := '[]'::jsonb;
  v_elem jsonb;
  v_elem_uid uuid;
  v_total_count integer := 0;
  v_alive_count integer := 0;
  v_is_participant boolean := false;
  v_all_survived boolean := false;
  v_p_profile public.profiles%ROWTYPE;
  v_before_unlocked integer;
  v_p_alive boolean;
  v_p_hp integer;
  v_p_surv integer;
  v_p_dodged integer;
  v_calc jsonb;
  v_ind_reward integer;
  v_ind_bonus integer;
  v_team_bonus integer := 0;
  v_max_reward integer := 0;
  v_caller_profile public.profiles%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_session
  FROM public.game_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Sesión no encontrada.');
  END IF;

  IF v_session.lobby_id IS NOT NULL THEN
    PERFORM 1 FROM public.lobby_rooms WHERE id = v_session.lobby_id FOR UPDATE;
  END IF;

  IF v_session.status IN ('won', 'lost', 'aborted') OR v_session.rewards_granted_at IS NOT NULL THEN
    SELECT * INTO v_caller_profile FROM public.profiles WHERE id = v_uid;
    RETURN jsonb_build_object(
      'ok', true,
      'already_completed', true,
      'session', to_jsonb(v_session),
      'profile', to_jsonb(v_caller_profile)
    );
  END IF;

  IF now() < v_session.created_at + (greatest(2500, v_session.duration_ms - 2800)) * interval '1 millisecond' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'TOO_EARLY', 'message', 'El combate todavía no ha concluido.');
  END IF;

  FOR v_elem IN SELECT value FROM jsonb_array_elements(v_session.participants)
  LOOP
    v_total_count := v_total_count + 1;
    v_elem_uid := (v_elem->>'user_id')::uuid;
    IF v_elem_uid = v_uid THEN
      v_is_participant := true;
      IF coalesce((v_elem->>'alive')::boolean, false) THEN
        v_elem := v_elem || jsonb_build_object(
          'hp', least(coalesce((v_elem->>'hp')::integer, 20), coalesce(p_hp_remaining, coalesce((v_elem->>'hp')::integer, 20))),
          'attacks_dodged', greatest(coalesce((v_elem->>'attacks_dodged')::integer, 0), least(300, greatest(0, coalesce(p_attacks_dodged, 0))))
        );
      END IF;
    END IF;
    IF coalesce((v_elem->>'alive')::boolean, false) THEN
      v_alive_count := v_alive_count + 1;
    END IF;
    v_updated_participants := v_updated_participants || jsonb_build_array(v_elem);
  END LOOP;

  IF NOT v_is_participant THEN
    RETURN jsonb_build_object('ok', false, 'message', 'No perteneces a esta sesión.');
  END IF;

  IF v_alive_count <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Ningún jugador sobrevivió.');
  END IF;

  v_all_survived := (v_total_count > 1 AND v_alive_count = v_total_count);

  FOR v_elem IN SELECT value FROM jsonb_array_elements(v_updated_participants)
  LOOP
    v_elem_uid := (v_elem->>'user_id')::uuid;
    v_p_alive := coalesce((v_elem->>'alive')::boolean, false);
    v_p_hp := CASE WHEN v_p_alive THEN greatest(1, coalesce((v_elem->>'hp')::integer, 20)) ELSE 0 END;
    v_p_surv := CASE WHEN v_p_alive THEN v_session.duration_ms ELSE coalesce((v_elem->>'survival_ms')::integer, 0) END;
    v_p_dodged := CASE
      WHEN v_p_alive AND v_elem_uid = v_uid THEN greatest(coalesce((v_elem->>'attacks_dodged')::integer, 0), least(300, greatest(0, coalesce(p_attacks_dodged, 0))))
      ELSE coalesce((v_elem->>'attacks_dodged')::integer, 0)
    END;

    SELECT * INTO v_p_profile FROM public.profiles WHERE id = v_elem_uid FOR UPDATE;
    v_before_unlocked := greatest(1, least(1000, v_p_profile.max_level_reached));

    v_calc := internal.compute_individual_reward(
      v_session.difficulty_level,
      v_session.duration_ms,
      v_p_surv,
      v_p_alive,
      true,
      v_all_survived,
      v_p_hp,
      v_p_dodged,
      v_p_profile.current_streak
    );
    v_ind_reward := (v_calc->>'reward_points')::integer;
    v_ind_bonus := (v_calc->>'bonus_points')::integer;
    v_team_bonus := greatest(v_team_bonus, v_ind_bonus);
    v_max_reward := greatest(v_max_reward, v_ind_reward);

    v_p_profile := internal.apply_battle_stats_to_user(
      v_elem_uid,
      v_session.expression,
      v_session.result_value,
      v_session.operator,
      v_session.difficulty_level,
      true,
      (v_calc->>'survival_ms')::integer,
      v_p_hp,
      v_p_dodged,
      v_ind_reward
    );

    IF v_elem_uid = v_uid THEN
      v_caller_profile := v_p_profile;
    END IF;

    v_elem := v_elem || jsonb_build_object(
      'hp', v_p_hp,
      'alive', v_p_alive,
      'survival_ms', (v_calc->>'survival_ms')::integer,
      'survival_pct', (v_calc->>'survival_pct')::integer,
      'phase_reached', (v_calc->>'phase_reached')::integer,
      'phase_progress', (v_calc->>'phase_progress')::integer,
      'attacks_dodged', v_p_dodged,
      'reward_points', v_ind_reward,
      'bonus_points', v_ind_bonus,
      'unlocked_level_before', v_before_unlocked,
      'unlocked_level_after', v_p_profile.max_level_reached,
      'level_unlocked', CASE WHEN v_p_profile.max_level_reached > v_before_unlocked THEN v_p_profile.max_level_reached ELSE NULL END
    );

    v_final_participants := v_final_participants || jsonb_build_array(v_elem);
  END LOOP;

  UPDATE public.game_sessions
  SET participants = v_final_participants,
      status = 'won',
      all_survived = v_all_survived,
      bonus_points = v_team_bonus,
      reward_points = v_max_reward,
      rewards_granted_at = now(),
      completed_at = now()
  WHERE id = p_session_id
  RETURNING * INTO v_session;

  INSERT INTO public.game_events (session_id, user_id, event_type, payload)
  VALUES (
    p_session_id,
    v_uid,
    'victory',
    jsonb_build_object('alive_count', v_alive_count, 'total_count', v_total_count, 'bonus_points', v_team_bonus, 'max_reward_points', v_max_reward)
  );

  UPDATE public.lobby_rooms
  SET status = 'waiting',
      active_session_id = NULL,
      updated_at = now()
  WHERE id = v_session.lobby_id;

  RETURN jsonb_build_object(
    'ok', true,
    'session', to_jsonb(v_session),
    'profile', to_jsonb(v_caller_profile)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.report_coop_player_progress(uuid, integer, boolean, integer, integer) TO authenticated;
