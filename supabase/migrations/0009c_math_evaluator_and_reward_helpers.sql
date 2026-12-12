CREATE OR REPLACE FUNCTION internal.evaluate_math_expression(p_expr text)
RETURNS TABLE(ok boolean, val double precision, primary_operator text, err_code text)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_clean text;
  v_len integer;
  v_i integer := 1;
  v_ch text;
  v_tok_types text[] := ARRAY[]::text[];
  v_tok_vals text[] := ARRAY[]::text[];
  v_last_type text;
  v_expects_unary boolean;
  v_num_str text;
  v_has_digit boolean;
  v_has_dot boolean;
  v_c text;
  v_col_types text[] := ARRAY[]::text[];
  v_col_nums double precision[] := ARRAY[]::double precision[];
  v_col_ops text[] := ARRAY[]::text[];
  v_ops_all text[] := ARRAY[]::text[];
  v_primary_op text := 'single';
  v_p1_nums double precision[] := ARRAY[]::double precision[];
  v_p1_ops text[] := ARRAY[]::text[];
  v_idx integer;
  v_count integer;
  v_lhs double precision;
  v_rhs double precision;
  v_tmp double precision;
  v_total double precision;
  v_op text;
BEGIN
  v_clean := coalesce(p_expr, '');
  v_clean := replace(replace(v_clean, '×', '*'), '÷', '/');
  v_clean := regexp_replace(v_clean, '\s+', '', 'g');
  v_len := char_length(v_clean);

  IF v_len = 0 THEN
    ok := false; val := 0; primary_operator := 'single'; err_code := 'EMPTY';
    RETURN NEXT; RETURN;
  END IF;

  IF v_len > 120 THEN
    ok := false; val := 0; primary_operator := 'single'; err_code := 'SYNTAX';
    RETURN NEXT; RETURN;
  END IF;

  WHILE v_i <= v_len LOOP
    v_ch := substr(v_clean, v_i, 1);
    v_last_type := CASE WHEN coalesce(array_length(v_tok_types, 1), 0) > 0
      THEN v_tok_types[array_length(v_tok_types, 1)] ELSE NULL END;
    v_expects_unary := (v_last_type IS NULL OR v_last_type = 'op');

    IF (v_ch = '-' OR v_ch = '+') AND v_expects_unary THEN
      v_num_str := v_ch;
      v_i := v_i + 1;
      v_has_digit := false;
      v_has_dot := false;
      WHILE v_i <= v_len LOOP
        v_c := substr(v_clean, v_i, 1);
        IF v_c >= '0' AND v_c <= '9' THEN
          v_has_digit := true;
          v_num_str := v_num_str || v_c;
          v_i := v_i + 1;
        ELSIF v_c = '.' AND NOT v_has_dot THEN
          v_has_dot := true;
          v_num_str := v_num_str || v_c;
          v_i := v_i + 1;
        ELSE
          EXIT;
        END IF;
      END LOOP;

      IF NOT v_has_digit THEN
        ok := false; val := 0; primary_operator := 'single'; err_code := 'SYNTAX';
        RETURN NEXT; RETURN;
      END IF;

      v_tok_types := array_append(v_tok_types, 'num');
      v_tok_vals := array_append(v_tok_vals, v_num_str);
      CONTINUE;
    END IF;

    IF (v_ch >= '0' AND v_ch <= '9') OR v_ch = '.' THEN
      v_num_str := '';
      v_has_digit := false;
      v_has_dot := false;
      WHILE v_i <= v_len LOOP
        v_c := substr(v_clean, v_i, 1);
        IF v_c >= '0' AND v_c <= '9' THEN
          v_has_digit := true;
          v_num_str := v_num_str || v_c;
          v_i := v_i + 1;
        ELSIF v_c = '.' AND NOT v_has_dot THEN
          v_has_dot := true;
          v_num_str := v_num_str || v_c;
          v_i := v_i + 1;
        ELSE
          EXIT;
        END IF;
      END LOOP;

      IF NOT v_has_digit THEN
        ok := false; val := 0; primary_operator := 'single'; err_code := 'SYNTAX';
        RETURN NEXT; RETURN;
      END IF;

      v_tok_types := array_append(v_tok_types, 'num');
      v_tok_vals := array_append(v_tok_vals, v_num_str);
      CONTINUE;
    END IF;

    IF v_ch = '%' THEN
      IF v_last_type IS NULL OR (v_last_type <> 'num' AND v_last_type <> 'pct') THEN
        ok := false; val := 0; primary_operator := 'single'; err_code := 'SYNTAX';
        RETURN NEXT; RETURN;
      END IF;
      v_tok_types := array_append(v_tok_types, 'pct');
      v_tok_vals := array_append(v_tok_vals, '%');
      v_i := v_i + 1;
      CONTINUE;
    END IF;

    IF v_ch IN ('+', '-', '*', '/') THEN
      IF v_last_type IS NULL OR v_last_type = 'op' THEN
        ok := false; val := 0; primary_operator := 'single'; err_code := 'SYNTAX';
        RETURN NEXT; RETURN;
      END IF;
      v_tok_types := array_append(v_tok_types, 'op');
      v_tok_vals := array_append(v_tok_vals, v_ch);
      v_i := v_i + 1;
      CONTINUE;
    END IF;

    ok := false; val := 0; primary_operator := 'single'; err_code := 'SYNTAX';
    RETURN NEXT; RETURN;
  END LOOP;

  v_count := coalesce(array_length(v_tok_types, 1), 0);
  IF v_count = 0 OR v_tok_types[v_count] = 'op' THEN
    ok := false; val := 0; primary_operator := 'single'; err_code := 'SYNTAX';
    RETURN NEXT; RETURN;
  END IF;

  FOR v_idx IN 1..v_count LOOP
    IF v_tok_types[v_idx] = 'pct' THEN
      IF coalesce(array_length(v_col_types, 1), 0) = 0
         OR v_col_types[array_length(v_col_types, 1)] <> 'num' THEN
        ok := false; val := 0; primary_operator := 'single'; err_code := 'SYNTAX';
        RETURN NEXT; RETURN;
      END IF;
      v_col_nums[array_length(v_col_nums, 1)] := v_col_nums[array_length(v_col_nums, 1)] / 100.0;
    ELSIF v_tok_types[v_idx] = 'num' THEN
      BEGIN
        v_tmp := v_tok_vals[v_idx]::double precision;
      EXCEPTION WHEN OTHERS THEN
        ok := false; val := 0; primary_operator := 'single'; err_code := 'OVERFLOW';
        RETURN NEXT; RETURN;
      END;
      v_col_types := array_append(v_col_types, 'num');
      v_col_nums := array_append(v_col_nums, v_tmp);
      v_col_ops := array_append(v_col_ops, '');
    ELSE
      v_col_types := array_append(v_col_types, 'op');
      v_col_nums := array_append(v_col_nums, 0.0);
      v_col_ops := array_append(v_col_ops, v_tok_vals[v_idx]);
      v_ops_all := array_append(v_ops_all, v_tok_vals[v_idx]);
    END IF;
  END LOOP;

  IF coalesce(array_length(v_ops_all, 1), 0) > 0 THEN
    v_primary_op := v_ops_all[array_length(v_ops_all, 1)];
    FOR v_idx IN 1..array_length(v_ops_all, 1) LOOP
      IF v_ops_all[v_idx] IN ('*', '/') THEN
        v_primary_op := v_ops_all[v_idx];
      END IF;
    END LOOP;
  END IF;

  v_count := array_length(v_col_types, 1);
  v_idx := 1;
  WHILE v_idx <= v_count LOOP
    IF v_col_types[v_idx] = 'op' AND v_col_ops[v_idx] IN ('*', '/') THEN
      v_lhs := v_p1_nums[array_length(v_p1_nums, 1)];
      v_rhs := v_col_nums[v_idx + 1];
      IF v_col_ops[v_idx] = '/' AND abs(v_rhs) < 1e-15 THEN
        ok := false; val := 0; primary_operator := 'single'; err_code := 'DIV_ZERO';
        RETURN NEXT; RETURN;
      END IF;
      BEGIN
        v_tmp := CASE WHEN v_col_ops[v_idx] = '*' THEN v_lhs * v_rhs ELSE v_lhs / v_rhs END;
      EXCEPTION WHEN OTHERS THEN
        ok := false; val := 0; primary_operator := 'single'; err_code := 'OVERFLOW';
        RETURN NEXT; RETURN;
      END;
      v_p1_nums[array_length(v_p1_nums, 1)] := v_tmp;
      v_idx := v_idx + 2;
    ELSIF v_col_types[v_idx] = 'num' THEN
      v_p1_nums := array_append(v_p1_nums, v_col_nums[v_idx]);
      v_idx := v_idx + 1;
    ELSE
      v_p1_ops := array_append(v_p1_ops, v_col_ops[v_idx]);
      v_idx := v_idx + 1;
    END IF;
  END LOOP;

  v_total := v_p1_nums[1];
  FOR v_idx IN 1..coalesce(array_length(v_p1_ops, 1), 0) LOOP
    v_op := v_p1_ops[v_idx];
    v_rhs := v_p1_nums[v_idx + 1];
    BEGIN
      v_total := CASE WHEN v_op = '+' THEN v_total + v_rhs ELSE v_total - v_rhs END;
    EXCEPTION WHEN OTHERS THEN
      ok := false; val := 0; primary_operator := 'single'; err_code := 'OVERFLOW';
      RETURN NEXT; RETURN;
    END;
  END LOOP;

  IF v_total = 'NaN'::double precision OR v_total = 'Infinity'::double precision OR v_total = '-Infinity'::double precision OR abs(v_total) > 1e15 THEN
    ok := false; val := 0; primary_operator := 'single'; err_code := 'OVERFLOW';
    RETURN NEXT; RETURN;
  END IF;

  IF abs(v_total) < 1e-12 THEN
    v_total := 0.0;
  END IF;

  ok := true;
  val := v_total;
  primary_operator := v_primary_op;
  err_code := NULL;
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION internal.compute_battle_duration_ms(p_level integer)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_lvl integer;
  v_progress double precision;
  v_eased double precision;
BEGIN
  v_lvl := greatest(1, least(1000, coalesce(p_level, 1)));
  v_progress := (v_lvl - 1)::double precision / 999.0;
  v_eased := power(v_progress, 0.72);
  RETURN greatest(14000, least(32000, round(14000.0 + v_eased * 18000.0)::integer));
END;
$$;

CREATE OR REPLACE FUNCTION internal.compute_individual_reward(
  p_diff integer,
  p_duration_ms integer,
  p_survival_ms integer,
  p_alive boolean,
  p_team_won boolean,
  p_all_survived boolean,
  p_hp_remaining integer,
  p_attacks_dodged integer,
  p_streak integer
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_diff integer;
  v_dur integer;
  v_surv integer;
  v_ratio double precision;
  v_phase_count integer;
  v_scaled double precision;
  v_phase_reached integer;
  v_in_phase_pct integer;
  v_base integer;
  v_bonus integer := 0;
  v_dodged integer;
  v_hp integer;
  v_streak integer;
  v_reward integer;
BEGIN
  v_diff := greatest(1, least(1000, coalesce(p_diff, 1)));
  v_dur := greatest(5000, coalesce(p_duration_ms, 14000));
  v_surv := CASE
    WHEN p_team_won AND p_alive THEN v_dur
    ELSE greatest(0, least(v_dur, coalesce(p_survival_ms, 0)))
  END;

  v_ratio := least(1.0, greatest(0.0, v_surv::double precision / v_dur::double precision));
  v_phase_count := CASE WHEN v_diff >= 501 THEN 3 WHEN v_diff >= 51 THEN 2 ELSE 1 END;
  v_scaled := v_ratio * v_phase_count;

  IF v_ratio >= 0.999 THEN
    v_phase_reached := v_phase_count;
    v_in_phase_pct := 100;
  ELSE
    v_phase_reached := least(v_phase_count, 1 + floor(v_scaled)::integer);
    v_in_phase_pct := greatest(0, least(100, round((v_scaled - floor(v_scaled)) * 100.0)::integer));
  END IF;

  v_base := 100 + floor(v_diff * 8.0 + sqrt(v_diff::double precision) * 45.0)::integer;
  v_dodged := greatest(0, least(300, coalesce(p_attacks_dodged, 0)));
  v_hp := greatest(0, least(50, coalesce(p_hp_remaining, 0)));
  v_streak := greatest(0, least(15, coalesce(p_streak, 0)));

  IF p_team_won AND p_alive THEN
    IF p_all_survived THEN
      v_bonus := greatest(40, round(v_base * 0.25)::integer);
    END IF;
    v_reward := least(
      50000,
      v_base + (v_dodged * 6) + (v_hp * 3) + (v_streak * 20) + v_bonus
    );
  ELSIF p_team_won THEN
    v_reward := least(
      50000,
      greatest(10, round(v_base * (0.10 + 0.80 * v_ratio))::integer + (v_dodged * 4))
    );
  ELSE
    v_reward := least(
      50000,
      greatest(5, round(v_base * (0.05 + 0.55 * v_ratio))::integer + (v_dodged * 2))
    );
  END IF;

  RETURN jsonb_build_object(
    'reward_points', v_reward,
    'bonus_points', v_bonus,
    'survival_ms', v_surv,
    'survival_pct', greatest(0, least(100, round(v_ratio * 100.0)::integer)),
    'phase_reached', v_phase_reached,
    'phase_progress', v_in_phase_pct
  );
END;
$$;

CREATE OR REPLACE FUNCTION internal.apply_battle_stats_to_user(
  p_user_id uuid,
  p_expression text,
  p_result_value double precision,
  p_operator text,
  p_difficulty_level integer,
  p_won boolean,
  p_survival_ms integer,
  p_hp_remaining integer,
  p_attacks_dodged integer,
  p_reward_points integer
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_diff integer;
  v_next_streak integer;
  v_safe_reward integer;
  v_xp_gain bigint;
  v_new_total_xp bigint;
  v_prev_unlocked integer;
  v_prev_cleared integer;
  v_new_cleared integer;
  v_new_unlocked integer;
BEGIN
  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.profiles (id, username)
    VALUES (p_user_id, 'calc_' || substr(replace(p_user_id::text, '-', ''), 1, 8))
    RETURNING * INTO v_profile;
  END IF;

  v_diff := least(1000, greatest(1, coalesce(p_difficulty_level, 1)));
  v_safe_reward := least(50000, greatest(0, coalesce(p_reward_points, 0)));
  v_next_streak := CASE WHEN p_won THEN v_profile.current_streak + 1 ELSE 0 END;
  v_xp_gain := CASE WHEN p_won THEN greatest(25, v_safe_reward / 2) ELSE greatest(5, v_safe_reward / 3) END;
  v_new_total_xp := v_profile.xp + v_xp_gain;

  v_prev_unlocked := greatest(1, least(1000, v_profile.max_level_reached));
  v_prev_cleared := greatest(0, least(1000, v_profile.max_level_cleared));

  IF p_won AND v_diff <= v_prev_unlocked THEN
    v_new_cleared := greatest(v_prev_cleared, v_diff);
    v_new_unlocked := least(1000, greatest(v_prev_unlocked, v_new_cleared + 1));
  ELSE
    v_new_cleared := v_prev_cleared;
    v_new_unlocked := v_prev_unlocked;
  END IF;

  PERFORM set_config('app.bypass_stat_guard', 'true', true);

  INSERT INTO public.battles (
    user_id, expression, result_value, operator, difficulty_level,
    won, survival_ms, hp_remaining, attacks_dodged, reward_points
  ) VALUES (
    p_user_id,
    left(coalesce(p_expression, '0'), 120),
    coalesce(p_result_value, 0),
    CASE WHEN p_operator IN ('+', '-', '*', '/', 'single') THEN p_operator ELSE 'single' END,
    v_diff,
    p_won,
    least(600000, greatest(0, coalesce(p_survival_ms, 0))),
    least(100, greatest(0, coalesce(p_hp_remaining, 0))),
    least(10000, greatest(0, coalesce(p_attacks_dodged, 0))),
    v_safe_reward
  );

  UPDATE public.profiles
  SET
    total_battles = v_profile.total_battles + 1,
    wins = v_profile.wins + CASE WHEN p_won THEN 1 ELSE 0 END,
    losses = v_profile.losses + CASE WHEN p_won THEN 0 ELSE 1 END,
    best_difficulty = v_new_cleared,
    max_level_reached = v_new_unlocked,
    max_level_cleared = v_new_cleared,
    personal_record = greatest(v_profile.personal_record, v_safe_reward::bigint),
    current_streak = v_next_streak,
    best_streak = greatest(v_profile.best_streak, v_next_streak),
    total_score = v_profile.total_score + v_safe_reward,
    xp = v_new_total_xp,
    level = v_new_unlocked
  WHERE id = p_user_id
  RETURNING * INTO v_profile;

  PERFORM set_config('app.bypass_stat_guard', 'false', true);
  RETURN v_profile;
END;
$$;
