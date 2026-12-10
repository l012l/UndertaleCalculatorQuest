-- Calculator Fracture initial database schema (Supabase / PostgreSQL 17)
-- Keeps trigger functions in private `internal` schema and enforces RLS on all exposed tables.

CREATE SCHEMA IF NOT EXISTS internal;
REVOKE ALL ON SCHEMA internal FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL CHECK (username ~ '^[A-Za-z0-9_]{3,24}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  total_battles integer NOT NULL DEFAULT 0 CHECK (total_battles >= 0),
  wins integer NOT NULL DEFAULT 0 CHECK (wins >= 0),
  losses integer NOT NULL DEFAULT 0 CHECK (losses >= 0),
  best_difficulty integer NOT NULL DEFAULT 0 CHECK (best_difficulty BETWEEN 0 AND 8),
  current_streak integer NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
  best_streak integer NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
  total_score bigint NOT NULL DEFAULT 0 CHECK (total_score >= 0),
  settings jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_uidx
  ON public.profiles (lower(username));

CREATE TABLE IF NOT EXISTS public.battles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expression text NOT NULL CHECK (char_length(expression) BETWEEN 1 AND 120),
  result_value double precision NOT NULL,
  operator text NOT NULL CHECK (operator IN ('+', '-', '*', '/', 'single')),
  difficulty_level integer NOT NULL CHECK (difficulty_level BETWEEN 0 AND 8),
  won boolean NOT NULL,
  survival_ms integer NOT NULL CHECK (survival_ms BETWEEN 0 AND 600000),
  hp_remaining integer NOT NULL CHECK (hp_remaining BETWEEN 0 AND 100),
  attacks_dodged integer NOT NULL CHECK (attacks_dodged BETWEEN 0 AND 10000),
  reward_points integer NOT NULL CHECK (reward_points BETWEEN 0 AND 50000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS battles_user_created_idx
  ON public.battles (user_id, created_at DESC);

-- Future-ready tables for friends, requests, and unlockables
CREATE TABLE IF NOT EXISTS public.friendships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  addressee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'blocked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (requester_id <> addressee_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS friendships_pair_uidx
  ON public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

CREATE INDEX IF NOT EXISTS friendships_requester_idx ON public.friendships (requester_id);
CREATE INDEX IF NOT EXISTS friendships_addressee_idx ON public.friendships (addressee_id);

CREATE TABLE IF NOT EXISTS public.user_unlockables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  item_key text NOT NULL CHECK (char_length(item_key) BETWEEN 1 AND 64),
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, item_key)
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.battles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_unlockables ENABLE ROW LEVEL SECURITY;

CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = id);

CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = id);

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = id)
  WITH CHECK ((select auth.uid()) = id);

CREATE POLICY "battles_select_own" ON public.battles
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "friendships_select_own" ON public.friendships
  FOR SELECT TO authenticated
  USING ((select auth.uid()) IN (requester_id, addressee_id));

CREATE POLICY "friendships_insert_own" ON public.friendships
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = requester_id);

CREATE POLICY "friendships_update_own" ON public.friendships
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) IN (requester_id, addressee_id))
  WITH CHECK ((select auth.uid()) IN (requester_id, addressee_id));

CREATE POLICY "unlockables_select_own" ON public.user_unlockables
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

REVOKE ALL ON public.profiles FROM anon;
REVOKE ALL ON public.battles FROM anon;
REVOKE ALL ON public.friendships FROM anon;
REVOKE ALL ON public.user_unlockables FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT ON public.battles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.friendships TO authenticated;
GRANT SELECT ON public.user_unlockables TO authenticated;

CREATE OR REPLACE FUNCTION internal.protect_profile_stats()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF coalesce(current_setting('app.bypass_stat_guard', true), '') <> 'true' THEN
    NEW.total_battles := OLD.total_battles;
    NEW.wins := OLD.wins;
    NEW.losses := OLD.losses;
    NEW.best_difficulty := OLD.best_difficulty;
    NEW.current_streak := OLD.current_streak;
    NEW.best_streak := OLD.best_streak;
    NEW.total_score := OLD.total_score;
    NEW.created_at := OLD.created_at;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_protect_profile_stats
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION internal.protect_profile_stats();

CREATE OR REPLACE FUNCTION internal.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_raw text;
  v_clean text;
  v_candidate text;
BEGIN
  v_raw := coalesce(NEW.raw_user_meta_data ->> 'username', '');
  v_clean := regexp_replace(v_raw, '[^A-Za-z0-9_]', '', 'g');
  IF char_length(v_clean) < 3 THEN
    v_clean := 'calc_' || substr(replace(NEW.id::text, '-', ''), 1, 8);
  ELSIF char_length(v_clean) > 24 THEN
    v_clean := substr(v_clean, 1, 24);
  END IF;

  v_candidate := v_clean;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE lower(username) = lower(v_candidate)) THEN
    v_candidate := substr(v_clean, 1, 17) || '_' || substr(replace(NEW.id::text, '-', ''), 1, 6);
  END IF;

  INSERT INTO public.profiles (id, username)
  VALUES (NEW.id, v_candidate)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION internal.handle_new_user();

CREATE OR REPLACE FUNCTION public.check_username_available(p_username text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_trimmed text;
BEGIN
  v_trimmed := btrim(coalesce(p_username, ''));
  IF v_trimmed !~ '^[A-Za-z0-9_]{3,24}$' THEN
    RETURN false;
  END IF;
  RETURN NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE lower(username) = lower(v_trimmed)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_username_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_username_available(text) TO anon, authenticated;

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
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  v_diff := greatest(0, least(8, coalesce(p_difficulty_level, 0)));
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
      100 + (v_diff * 75) + (v_dodged * 8) + (v_hp * 3) + (least(v_new_streak, 15) * 40)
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

  PERFORM set_config('app.bypass_stat_guard', 'true', true);

  UPDATE public.profiles
  SET
    total_battles = total_battles + 1,
    wins = wins + CASE WHEN p_won THEN 1 ELSE 0 END,
    losses = losses + CASE WHEN NOT p_won THEN 1 ELSE 0 END,
    best_difficulty = CASE WHEN p_won THEN greatest(best_difficulty, v_diff) ELSE best_difficulty END,
    current_streak = v_new_streak,
    best_streak = greatest(best_streak, v_new_streak),
    total_score = total_score + v_reward
  WHERE id = v_uid
  RETURNING * INTO v_profile;

  RETURN jsonb_build_object(
    'profile', to_jsonb(v_profile),
    'battle', to_jsonb(v_battle)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_battle_result(text, double precision, text, integer, boolean, integer, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_battle_result(text, double precision, text, integer, boolean, integer, integer, integer) TO authenticated;
