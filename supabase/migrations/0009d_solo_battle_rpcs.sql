-- Phase 12d: Solo session enforcement, server-side unlock gate & anti-cheat reward RPCs

CREATE OR REPLACE FUNCTION public.start_solo_battle(
  p_expression text,
  p_formatted_result text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_profile public.profiles%ROWTYPE;
  v_eval RECORD;
  v_diff integer;
  v_duration integer;
  v_unlocked integer;
  v_session public.solo_sessions%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_eval FROM internal.evaluate_math_expression(p_expression);
  IF NOT coalesce(v_eval.ok, false) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', coalesce(v_eval.err_code, 'SYNTAX'),
      'message', 'EXPRESIÓN INCOMPLETA O INVÁLIDA'
    );
  END IF;

  v_diff := internal.compute_difficulty_level(v_eval.val);
  v_duration := internal.compute_battle_duration_ms(v_diff);

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.profiles (id, username)
    VALUES (v_uid, 'calc_' || substr(replace(v_uid::text, '-', ''), 1, 8))
    RETURNING * INTO v_profile;
  END IF;

  v_unlocked := greatest(1, least(1000, v_profile.max_level_reached));
  IF v_diff > v_unlocked THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'LEVEL_LOCKED',
      'unlocked_level', v_unlocked,
      'attempted_level', v_diff,
      'message', 'NIVEL BLOQUEADO · TU NIVEL MÁXIMO ACTUAL ES ' || v_unlocked
    );
  END IF;

  INSERT INTO public.solo_sessions (
    user_id,
    expression,
    formatted_result,
    result_value,
    operator,
    difficulty_level,
    duration_ms,
    status,
    unlocked_level_before,
    unlocked_level_after
  )
  VALUES (
    v_uid,
    left(btrim(coalesce(p_expression, '0')), 120),
    left(coalesce(p_formatted_result, v_eval.val::text), 64),
    v_eval.val,
    v_eval.primary_operator,
    v_diff,
    v_duration,
    'active',
    v_unlocked,
    v_unlocked
  )
  RETURNING * INTO v_session;

  RETURN jsonb_build_object(
    'ok', true,
    'session', to_jsonb(v_session),
    'profile', to_jsonb(v_profile)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.record_solo_battle_result(
  p_session_id uuid,
  p_won boolean,
  p_survival_ms integer,
  p_hp_remaining integer,
  p_attacks_dodged integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_profile public.profiles%ROWTYPE;
  v_session public.solo_sessions%ROWTYPE;
  v_battle public.battles%ROWTYPE;
  v_diff integer;
  v_hp integer;
  v_elapsed_wall_ms integer;
  v_survival integer;
  v_dodged integer;
  v_unlocked_before integer;
  v_calc jsonb;
  v_reward integer;
  v_new_unlocked integer;
  v_level_unlocked integer;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_session_id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'SESSION_REQUIRED',
      'message', 'Sesión de combate válida requerida.'
    );
  END IF;

  SELECT * INTO v_session
  FROM public.solo_sessions
  WHERE id = p_session_id
    AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Sesión no encontrada.');
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Perfil no encontrado.');
  END IF;

  -- Idempotency: return prior stored result if already completed
  IF v_session.status IN ('won', 'lost', 'aborted') OR v_session.rewards_granted_at IS NOT NULL THEN
    SELECT * INTO v_battle
    FROM public.battles
    WHERE user_id = v_uid
    ORDER BY created_at DESC
    LIMIT 1;

    RETURN jsonb_build_object(
      'ok', true,
      'already_completed', true,
      'profile', to_jsonb(v_profile),
      'battle', to_jsonb(v_battle),
      'unlocked_level_before', v_session.unlocked_level_before,
      'unlocked_level_after', v_session.unlocked_level_after,
      'level_unlocked', v_session.level_unlocked
    );
  END IF;

  v_diff := v_session.difficulty_level;
  v_unlocked_before := greatest(1, least(1000, v_profile.max_level_reached));

  IF v_diff > v_unlocked_before THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'LEVEL_LOCKED',
      'unlocked_level', v_unlocked_before,
      'attempted_level', v_diff,
      'message', 'NIVEL BLOQUEADO · TU NIVEL MÁXIMO ACTUAL ES ' || v_unlocked_before
    );
  END IF;

  -- Anti-cheat: on victory, require real combat duration to have elapsed
  IF p_won AND now() < v_session.created_at + (greatest(2500, v_session.duration_ms - 2800)) * interval '1 millisecond' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'TOO_EARLY',
      'message', 'El combate todavía no ha concluido.'
    );
  END IF;

  v_elapsed_wall_ms := greatest(500, floor(extract(epoch FROM (now() - v_session.created_at)) * 1000.0)::integer + 1000);
  v_survival := CASE
    WHEN p_won THEN v_session.duration_ms
    ELSE greatest(0, least(v_session.duration_ms, v_elapsed_wall_ms, coalesce(p_survival_ms, 0)))
  END;

  v_hp := CASE WHEN p_won THEN greatest(1, least(50, coalesce(p_hp_remaining, 20))) ELSE 0 END;
  v_dodged := greatest(0, least(300, coalesce(p_attacks_dodged, 0)));

  v_calc := internal.compute_individual_reward(
    v_diff,
    v_session.duration_ms,
    v_survival,
    p_won,
    p_won,
    false,
    v_hp,
    v_dodged,
    v_profile.current_streak
  );
  v_reward := (v_calc->>'reward_points')::integer;

  v_profile := internal.apply_battle_stats_to_user(
    v_uid,
    v_session.expression,
    v_session.result_value,
    v_session.operator,
    v_diff,
    p_won,
    v_survival,
    v_hp,
    v_dodged,
    v_reward
  );

  SELECT * INTO v_battle
  FROM public.battles
  WHERE user_id = v_uid
  ORDER BY created_at DESC
  LIMIT 1;

  v_new_unlocked := v_profile.max_level_reached;
  v_level_unlocked := CASE WHEN v_new_unlocked > v_unlocked_before THEN v_new_unlocked ELSE NULL END;

  UPDATE public.solo_sessions
  SET
    status = CASE WHEN p_won THEN 'won' ELSE 'lost' END,
    reward_points = v_reward,
    unlocked_level_before = v_unlocked_before,
    unlocked_level_after = v_new_unlocked,
    level_unlocked = v_level_unlocked,
    rewards_granted_at = now(),
    completed_at = now()
  WHERE id = v_session.id;

  RETURN jsonb_build_object(
    'ok', true,
    'profile', to_jsonb(v_profile),
    'battle', to_jsonb(v_battle),
    'unlocked_level_before', v_unlocked_before,
    'unlocked_level_after', v_new_unlocked,
    'level_unlocked', v_level_unlocked,
    'phase_reached', (v_calc->>'phase_reached')::integer,
    'phase_progress', (v_calc->>'phase_progress')::integer
  );
END;
$$;

-- Hard-lock legacy 8-arg RPC so direct client calls without a validated solo_session fail
CREATE OR REPLACE FUNCTION public.record_battle_result(
  p_expression text,
  p_result_value double precision,
  p_operator text,
  p_difficulty_level integer,
  p_won boolean,
  p_survival_ms integer,
  p_hp_remaining integer,
  p_attacks_dodged integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN jsonb_build_object(
    'ok', false,
    'code', 'SESSION_REQUIRED',
    'message', 'Sesión de combate válida requerida.'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.start_solo_battle(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_solo_battle_result(uuid, boolean, integer, integer, integer) TO authenticated;
