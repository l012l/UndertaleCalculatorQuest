-- Migration 0008: Expand difficulty validation and battle recording from 0..8 to 1..1000
ALTER TABLE public.battles
  DROP CONSTRAINT IF EXISTS battles_difficulty_level_check;

ALTER TABLE public.battles
  ADD CONSTRAINT battles_difficulty_level_check
  CHECK (difficulty_level BETWEEN 0 AND 1000);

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
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_profile public.profiles%ROWTYPE;
  v_battle public.battles%ROWTYPE;
  v_diff integer;
  v_hp integer;
  v_survival integer;
  v_dodged integer;
  v_op text;
  v_expr text;
  v_reward integer;
  v_new_streak integer;
  v_new_xp bigint;
  v_new_level integer;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  v_diff := greatest(1, least(1000, coalesce(p_difficulty_level, 1)));
  v_hp := greatest(0, least(100, coalesce(p_hp_remaining, 0)));
  v_survival := greatest(0, least(600000, coalesce(p_survival_ms, 0)));
  v_dodged := greatest(0, least(10000, coalesce(p_attacks_dodged, 0)));
  v_op := CASE WHEN p_operator IN ('+', '-', '*', '/', 'single') THEN p_operator ELSE 'single' END;
  v_expr := left(btrim(coalesce(p_expression, '0')), 120);
  IF char_length(v_expr) = 0 THEN
    v_expr := '0';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.profiles (id, username)
    VALUES (v_uid, 'calc_' || substr(replace(v_uid::text, '-', ''), 1, 8))
    RETURNING * INTO v_profile;
  END IF;

  IF p_won THEN
    v_new_streak := v_profile.current_streak + 1;
    v_reward := least(
      50000,
      100 + floor(v_diff * 4.5 + sqrt(v_diff::double precision) * 35)::integer + (v_dodged * 8) + (v_hp * 3) + (least(v_new_streak, 15) * 40)
    );
  ELSE
    v_new_streak := 0;
    v_reward := least(50000, 15 + (v_dodged * 3) + (v_survival / 1000));
  END IF;

  INSERT INTO public.battles (
    user_id, expression, result_value, operator, difficulty_level,
    won, survival_ms, hp_remaining, attacks_dodged, reward_points
  ) VALUES (
    v_uid, v_expr, coalesce(p_result_value, 0), v_op, v_diff,
    p_won, v_survival, v_hp, v_dodged, v_reward
  )
  RETURNING * INTO v_battle;

  v_new_xp := v_profile.xp + v_reward;
  v_new_level := greatest(1, least(1000, 1 + floor(sqrt(greatest(0, v_new_xp)::double precision / 120.0))::integer));

  PERFORM set_config('app.bypass_stat_guard', 'true', true);

  UPDATE public.profiles
  SET
    total_battles = total_battles + 1,
    wins = wins + CASE WHEN p_won THEN 1 ELSE 0 END,
    losses = losses + CASE WHEN NOT p_won THEN 1 ELSE 0 END,
    best_difficulty = CASE WHEN p_won THEN greatest(best_difficulty, v_diff) ELSE best_difficulty END,
    max_level_reached = greatest(max_level_reached, v_diff),
    max_level_cleared = CASE WHEN p_won THEN greatest(max_level_cleared, v_diff) ELSE max_level_cleared END,
    current_streak = v_new_streak,
    best_streak = greatest(best_streak, v_new_streak),
    total_score = total_score + v_reward,
    personal_record = greatest(personal_record, v_reward::bigint),
    xp = v_new_xp,
    level = v_new_level
  WHERE id = v_uid
  RETURNING * INTO v_profile;

  RETURN jsonb_build_object(
    'profile', to_jsonb(v_profile),
    'battle', to_jsonb(v_battle)
  );
END;
$function$;
