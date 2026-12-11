-- Phase 2: Extended profiles, level/XP/records, online status, synced player_profiles table, and Storage avatars bucket

-- 1. Expand profiles columns for avatars, progression, records, and online presence
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_url text,
  ADD COLUMN IF NOT EXISTS avatar_path text,
  ADD COLUMN IF NOT EXISTS level integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS xp bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS personal_record bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_level_reached integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS max_level_cleared integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_online boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_best_difficulty_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_best_difficulty_check CHECK (best_difficulty BETWEEN 0 AND 1000);

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_level_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_level_check CHECK (level BETWEEN 1 AND 1000);

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_xp_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_xp_check CHECK (xp >= 0);

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_personal_record_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_personal_record_check CHECK (personal_record >= 0);

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_max_level_reached_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_max_level_reached_check CHECK (max_level_reached BETWEEN 1 AND 1000);

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_max_level_cleared_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_max_level_cleared_check CHECK (max_level_cleared BETWEEN 0 AND 1000);

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_avatar_path_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_avatar_path_check CHECK (
    avatar_path IS NULL OR (
      char_length(avatar_path) <= 180
      AND avatar_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9_.-]+\.(png|jpg|jpeg|webp)$'
    )
  );

UPDATE public.profiles
SET
  max_level_cleared = greatest(max_level_cleared, best_difficulty),
  max_level_reached = greatest(max_level_reached, greatest(1, best_difficulty)),
  xp = greatest(xp, total_score),
  level = greatest(1, least(1000, 1 + floor(sqrt(greatest(0, total_score)::double precision / 120.0))::integer))
WHERE total_score > 0 OR best_difficulty > 0;

-- 2. Harden protect_profile_stats()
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
    NEW.level := OLD.level;
    NEW.xp := OLD.xp;
    NEW.personal_record := OLD.personal_record;
    NEW.max_level_reached := OLD.max_level_reached;
    NEW.max_level_cleared := OLD.max_level_cleared;
    NEW.created_at := OLD.created_at;

    IF NEW.avatar_path IS NOT NULL AND split_part(NEW.avatar_path, '/', 1) <> OLD.id::text THEN
      RAISE EXCEPTION 'Invalid avatar path ownership';
    END IF;
    IF NEW.avatar_url IS NOT NULL AND NEW.avatar_path IS NULL THEN
      RAISE EXCEPTION 'avatar_url requires a valid owned avatar_path';
    END IF;
    IF NEW.avatar_url IS NOT NULL AND NEW.avatar_url !~ ('^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/avatars/' || OLD.id::text || '/[A-Za-z0-9_.-]+(\?.*)?$') THEN
      RAISE EXCEPTION 'Invalid avatar_url format';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- 3. Public-safe player_profiles table synced from profiles (never exposes emails or private settings)
CREATE TABLE IF NOT EXISTS public.player_profiles (
  id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  username text NOT NULL,
  avatar_url text,
  level integer NOT NULL DEFAULT 1,
  xp bigint NOT NULL DEFAULT 0,
  total_battles integer NOT NULL DEFAULT 0,
  wins integer NOT NULL DEFAULT 0,
  losses integer NOT NULL DEFAULT 0,
  best_difficulty integer NOT NULL DEFAULT 0,
  max_level_reached integer NOT NULL DEFAULT 1,
  max_level_cleared integer NOT NULL DEFAULT 0,
  personal_record bigint NOT NULL DEFAULT 0,
  current_streak integer NOT NULL DEFAULT 0,
  best_streak integer NOT NULL DEFAULT 0,
  total_score bigint NOT NULL DEFAULT 0,
  is_online boolean NOT NULL DEFAULT false,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS player_profiles_username_lower_idx
  ON public.player_profiles (lower(username));

ALTER TABLE public.player_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "player_profiles_select_authenticated" ON public.player_profiles
  FOR SELECT TO authenticated
  USING (true);

REVOKE ALL ON public.player_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.player_profiles TO authenticated;

CREATE OR REPLACE FUNCTION internal.sync_player_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.player_profiles (
    id, username, avatar_url, level, xp, total_battles, wins, losses,
    best_difficulty, max_level_reached, max_level_cleared, personal_record,
    current_streak, best_streak, total_score, is_online, last_seen_at, created_at
  ) VALUES (
    NEW.id, NEW.username, NEW.avatar_url, NEW.level, NEW.xp, NEW.total_battles, NEW.wins, NEW.losses,
    NEW.best_difficulty, NEW.max_level_reached, NEW.max_level_cleared, NEW.personal_record,
    NEW.current_streak, NEW.best_streak, NEW.total_score, NEW.is_online, NEW.last_seen_at, NEW.created_at
  )
  ON CONFLICT (id) DO UPDATE SET
    username = EXCLUDED.username,
    avatar_url = EXCLUDED.avatar_url,
    level = EXCLUDED.level,
    xp = EXCLUDED.xp,
    total_battles = EXCLUDED.total_battles,
    wins = EXCLUDED.wins,
    losses = EXCLUDED.losses,
    best_difficulty = EXCLUDED.best_difficulty,
    max_level_reached = EXCLUDED.max_level_reached,
    max_level_cleared = EXCLUDED.max_level_cleared,
    personal_record = EXCLUDED.personal_record,
    current_streak = EXCLUDED.current_streak,
    best_streak = EXCLUDED.best_streak,
    total_score = EXCLUDED.total_score,
    is_online = EXCLUDED.is_online,
    last_seen_at = EXCLUDED.last_seen_at;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_player_profile
  AFTER INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION internal.sync_player_profile();

INSERT INTO public.player_profiles (
  id, username, avatar_url, level, xp, total_battles, wins, losses,
  best_difficulty, max_level_reached, max_level_cleared, personal_record,
  current_streak, best_streak, total_score, is_online, last_seen_at, created_at
)
SELECT
  id, username, avatar_url, level, xp, total_battles, wins, losses,
  best_difficulty, max_level_reached, max_level_cleared, personal_record,
  current_streak, best_streak, total_score, is_online, last_seen_at, created_at
FROM public.profiles
ON CONFLICT (id) DO UPDATE SET
  username = EXCLUDED.username,
  avatar_url = EXCLUDED.avatar_url,
  level = EXCLUDED.level,
  xp = EXCLUDED.xp,
  total_battles = EXCLUDED.total_battles,
  wins = EXCLUDED.wins,
  losses = EXCLUDED.losses,
  best_difficulty = EXCLUDED.best_difficulty,
  max_level_reached = EXCLUDED.max_level_reached,
  max_level_cleared = EXCLUDED.max_level_cleared,
  personal_record = EXCLUDED.personal_record,
  current_streak = EXCLUDED.current_streak,
  best_streak = EXCLUDED.best_streak,
  total_score = EXCLUDED.total_score,
  is_online = EXCLUDED.is_online,
  last_seen_at = EXCLUDED.last_seen_at;

-- 4. Heartbeat RPC to update own online status cleanly
CREATE OR REPLACE FUNCTION public.set_presence_status(p_online boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.profiles
  SET
    is_online = coalesce(p_online, false),
    last_seen_at = now()
  WHERE id = v_uid;
END;
$$;

REVOKE ALL ON FUNCTION public.set_presence_status(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_presence_status(boolean) TO authenticated;

-- 5. Update record_battle_result to track xp, level, personal_record, max_level_reached, max_level_cleared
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
  v_new_xp bigint;
  v_new_level integer;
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

  v_new_xp := v_profile.xp + v_reward;
  v_new_level := greatest(1, least(1000, 1 + floor(sqrt(greatest(0, v_new_xp)::double precision / 120.0))::integer));

  PERFORM set_config('app.bypass_stat_guard', 'true', true);

  UPDATE public.profiles
  SET
    total_battles = total_battles + 1,
    wins = wins + CASE WHEN p_won THEN 1 ELSE 0 END,
    losses = losses + CASE WHEN NOT p_won THEN 1 ELSE 0 END,
    best_difficulty = CASE WHEN p_won THEN greatest(best_difficulty, v_diff) ELSE best_difficulty END,
    max_level_reached = greatest(max_level_reached, greatest(1, v_diff)),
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
$$;

REVOKE ALL ON FUNCTION public.record_battle_result(text, double precision, text, integer, boolean, integer, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_battle_result(text, double precision, text, integer, boolean, integer, integer, integer) TO authenticated;

-- 6. Storage bucket for profile avatars (PNG, JPG, WEBP, max 2 MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  true,
  2097152,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "avatars_public_read" ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'avatars');

CREATE POLICY "avatars_insert_own" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

CREATE POLICY "avatars_update_own" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

CREATE POLICY "avatars_delete_own" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );
