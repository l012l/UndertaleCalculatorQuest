-- Phase 3: Friends system, blocks, player reports, search RPC, and strict server-side mutations

-- 1. Extend friendships with blocked_by and lock down direct client mutations
ALTER TABLE public.friendships
  ADD COLUMN IF NOT EXISTS blocked_by uuid REFERENCES public.profiles(id) ON DELETE CASCADE;

REVOKE INSERT, UPDATE, DELETE ON public.friendships FROM authenticated, anon;
GRANT SELECT ON public.friendships TO authenticated;

-- 2. Player reports table with anti-spam rate limiting
CREATE TABLE IF NOT EXISTS public.player_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reported_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 300),
  context text CHECK (context IS NULL OR char_length(context) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (reporter_id <> reported_id)
);

CREATE INDEX IF NOT EXISTS player_reports_reporter_idx
  ON public.player_reports (reporter_id, created_at DESC);

ALTER TABLE public.player_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "player_reports_select_own" ON public.player_reports
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = reporter_id);

REVOKE ALL ON public.player_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.player_reports TO authenticated;

-- 3. Search players by username (excludes self and blocked relationships)
CREATE OR REPLACE FUNCTION public.search_players(
  p_query text,
  p_limit integer DEFAULT 20
)
RETURNS TABLE (
  id uuid,
  username text,
  avatar_url text,
  level integer,
  xp bigint,
  total_battles integer,
  wins integer,
  losses integer,
  best_difficulty integer,
  max_level_reached integer,
  max_level_cleared integer,
  personal_record bigint,
  current_streak integer,
  best_streak integer,
  total_score bigint,
  is_online boolean,
  last_seen_at timestamptz,
  created_at timestamptz,
  friendship_id uuid,
  relation_status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_q text;
  v_lim integer;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  v_q := regexp_replace(btrim(coalesce(p_query, '')), '([%_\\])', '\\\1', 'g');
  IF char_length(v_q) < 1 THEN
    RETURN;
  END IF;

  v_lim := greatest(1, least(30, coalesce(p_limit, 20)));

  RETURN QUERY
  SELECT
    p.id,
    p.username,
    p.avatar_url,
    p.level,
    p.xp,
    p.total_battles,
    p.wins,
    p.losses,
    p.best_difficulty,
    p.max_level_reached,
    p.max_level_cleared,
    p.personal_record,
    p.current_streak,
    p.best_streak,
    p.total_score,
    p.is_online,
    p.last_seen_at,
    p.created_at,
    f.id AS friendship_id,
    CASE
      WHEN f.id IS NULL THEN 'none'
      WHEN f.status = 'accepted' THEN 'accepted'
      WHEN f.status = 'pending' AND f.requester_id = v_uid THEN 'pending_sent'
      WHEN f.status = 'pending' AND f.addressee_id = v_uid THEN 'pending_received'
      ELSE 'blocked'
    END AS relation_status
  FROM public.player_profiles p
  LEFT JOIN public.friendships f
    ON least(f.requester_id, f.addressee_id) = least(v_uid, p.id)
   AND greatest(f.requester_id, f.addressee_id) = greatest(v_uid, p.id)
  WHERE p.id <> v_uid
    AND p.username ILIKE '%' || v_q || '%' ESCAPE '\'
    AND (f.id IS NULL OR f.status <> 'blocked')
  ORDER BY
    p.is_online DESC,
    (lower(p.username) = lower(btrim(coalesce(p_query, '')))) DESC,
    lower(p.username) ASC
  LIMIT v_lim;
END;
$$;

REVOKE ALL ON FUNCTION public.search_players(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_players(text, integer) TO authenticated;

-- 4. Send friend request (prevents self, duplicate, spam, and blocked users)
CREATE OR REPLACE FUNCTION public.send_friend_request(p_target_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_existing public.friendships%ROWTYPE;
  v_pending_count integer;
  v_row public.friendships%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_target_id IS NULL OR p_target_id = v_uid THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_TARGET', 'message', 'No puedes enviarte una solicitud a ti mismo.');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_id) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Jugador no encontrado.');
  END IF;

  SELECT * INTO v_existing
  FROM public.friendships
  WHERE least(requester_id, addressee_id) = least(v_uid, p_target_id)
    AND greatest(requester_id, addressee_id) = greatest(v_uid, p_target_id)
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.status = 'blocked' THEN
      RETURN jsonb_build_object('ok', false, 'code', 'BLOCKED', 'message', 'No es posible enviar solicitud a este jugador.');
    END IF;
    IF v_existing.status = 'accepted' THEN
      RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_FRIENDS', 'message', 'Este jugador ya está en tu lista de amigos.');
    END IF;
    IF v_existing.status = 'pending' AND v_existing.requester_id = v_uid THEN
      RETURN jsonb_build_object('ok', false, 'code', 'DUPLICATE', 'message', 'Ya enviaste una solicitud pendiente a este jugador.');
    END IF;
    -- Mutual request: auto-accept
    IF v_existing.status = 'pending' AND v_existing.addressee_id = v_uid THEN
      UPDATE public.friendships
      SET status = 'accepted', updated_at = now()
      WHERE id = v_existing.id
      RETURNING * INTO v_row;
      RETURN jsonb_build_object('ok', true, 'status', 'accepted', 'friendship', to_jsonb(v_row));
    END IF;
  END IF;

  SELECT count(*) INTO v_pending_count
  FROM public.friendships
  WHERE requester_id = v_uid AND status = 'pending';

  IF v_pending_count >= 25 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RATE_LIMIT', 'message', 'Has alcanzado el límite de solicitudes pendientes.');
  END IF;

  INSERT INTO public.friendships (requester_id, addressee_id, status)
  VALUES (v_uid, p_target_id, 'pending')
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('ok', true, 'status', 'pending', 'friendship', to_jsonb(v_row));
END;
$$;

REVOKE ALL ON FUNCTION public.send_friend_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_friend_request(uuid) TO authenticated;

-- 5. Respond to incoming friend request (accept or silent delete on reject)
CREATE OR REPLACE FUNCTION public.respond_friend_request(
  p_friendship_id uuid,
  p_accept boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_row public.friendships%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_row
  FROM public.friendships
  WHERE id = p_friendship_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'message', 'La solicitud ya no existe.');
  END IF;

  IF v_row.addressee_id <> v_uid OR v_row.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'No tienes permiso para responder a esta solicitud.');
  END IF;

  IF p_accept THEN
    UPDATE public.friendships
    SET status = 'accepted', updated_at = now()
    WHERE id = v_row.id
    RETURNING * INTO v_row;
    RETURN jsonb_build_object('ok', true, 'status', 'accepted', 'friendship', to_jsonb(v_row));
  ELSE
    -- Silent delete: sender is not notified
    DELETE FROM public.friendships WHERE id = v_row.id;
    RETURN jsonb_build_object('ok', true, 'status', 'rejected');
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.respond_friend_request(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_friend_request(uuid, boolean) TO authenticated;

-- 6. Remove friend or cancel outgoing request
CREATE OR REPLACE FUNCTION public.remove_friend(p_target_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  DELETE FROM public.friendships
  WHERE least(requester_id, addressee_id) = least(v_uid, p_target_id)
    AND greatest(requester_id, addressee_id) = greatest(v_uid, p_target_id)
    AND status IN ('accepted', 'pending');

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.remove_friend(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_friend(uuid) TO authenticated;

-- 7. Block / Unblock player
CREATE OR REPLACE FUNCTION public.block_player(p_target_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_row public.friendships%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_target_id IS NULL OR p_target_id = v_uid THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Jugador inválido.');
  END IF;

  DELETE FROM public.friendships
  WHERE least(requester_id, addressee_id) = least(v_uid, p_target_id)
    AND greatest(requester_id, addressee_id) = greatest(v_uid, p_target_id);

  INSERT INTO public.friendships (requester_id, addressee_id, status, blocked_by)
  VALUES (v_uid, p_target_id, 'blocked', v_uid)
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('ok', true, 'friendship', to_jsonb(v_row));
END;
$$;

REVOKE ALL ON FUNCTION public.block_player(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.block_player(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.unblock_player(p_target_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  DELETE FROM public.friendships
  WHERE least(requester_id, addressee_id) = least(v_uid, p_target_id)
    AND greatest(requester_id, addressee_id) = greatest(v_uid, p_target_id)
    AND status = 'blocked'
    AND blocked_by = v_uid;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.unblock_player(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unblock_player(uuid) TO authenticated;

-- 8. Report player (rate-limited anti-spam)
CREATE OR REPLACE FUNCTION public.report_player(
  p_target_id uuid,
  p_reason text,
  p_context text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_reason text;
  v_recent_same integer;
  v_recent_total integer;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_target_id IS NULL OR p_target_id = v_uid THEN
    RETURN jsonb_build_object('ok', false, 'message', 'No puedes denunciarte a ti mismo.');
  END IF;

  v_reason := btrim(coalesce(p_reason, ''));
  IF char_length(v_reason) < 3 OR char_length(v_reason) > 300 THEN
    RETURN jsonb_build_object('ok', false, 'message', 'El motivo debe tener entre 3 y 300 caracteres.');
  END IF;

  SELECT count(*) INTO v_recent_same
  FROM public.player_reports
  WHERE reporter_id = v_uid
    AND reported_id = p_target_id
    AND created_at > now() - interval '24 hours';

  IF v_recent_same > 0 THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Ya enviaste una denuncia reciente contra este jugador.');
  END IF;

  SELECT count(*) INTO v_recent_total
  FROM public.player_reports
  WHERE reporter_id = v_uid
    AND created_at > now() - interval '1 hour';

  IF v_recent_total >= 10 THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Has alcanzado el límite temporal de denuncias.');
  END IF;

  INSERT INTO public.player_reports (reporter_id, reported_id, reason, context)
  VALUES (v_uid, p_target_id, v_reason, left(btrim(coalesce(p_context, '')), 500));

  RETURN jsonb_build_object('ok', true, 'message', 'Denuncia registrada para revisión.');
END;
$$;

REVOKE ALL ON FUNCTION public.report_player(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_player(uuid, text, text) TO authenticated;

-- 9. Enable Realtime on friendships and player_profiles
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'friendships'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.friendships;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'player_profiles'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.player_profiles;
  END IF;
END $$;

-- 10. Replica identity & single-roundtrip list RPC
ALTER TABLE public.friendships REPLICA IDENTITY FULL;

CREATE OR REPLACE FUNCTION public.list_friendships_with_profiles()
RETURNS TABLE (
  friendship_id uuid,
  requester_id uuid,
  addressee_id uuid,
  status text,
  blocked_by uuid,
  created_at timestamptz,
  updated_at timestamptz,
  other_id uuid,
  other_username text,
  other_avatar_url text,
  other_level integer,
  other_xp bigint,
  other_total_battles integer,
  other_wins integer,
  other_losses integer,
  other_best_difficulty integer,
  other_max_level_reached integer,
  other_max_level_cleared integer,
  other_personal_record bigint,
  other_current_streak integer,
  other_best_streak integer,
  other_total_score bigint,
  other_is_online boolean,
  other_last_seen_at timestamptz,
  other_created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  RETURN QUERY
  SELECT
    f.id AS friendship_id,
    f.requester_id,
    f.addressee_id,
    f.status,
    f.blocked_by,
    f.created_at,
    f.updated_at,
    p.id AS other_id,
    p.username AS other_username,
    p.avatar_url AS other_avatar_url,
    p.level AS other_level,
    p.xp AS other_xp,
    p.total_battles AS other_total_battles,
    p.wins AS other_wins,
    p.losses AS other_losses,
    p.best_difficulty AS other_best_difficulty,
    p.max_level_reached AS other_max_level_reached,
    p.max_level_cleared AS other_max_level_cleared,
    p.personal_record AS other_personal_record,
    p.current_streak AS other_current_streak,
    p.best_streak AS other_best_streak,
    p.total_score AS other_total_score,
    p.is_online AS other_is_online,
    p.last_seen_at AS other_last_seen_at,
    p.created_at AS other_created_at
  FROM public.friendships f
  JOIN public.player_profiles p
    ON p.id = CASE WHEN f.requester_id = v_uid THEN f.addressee_id ELSE f.requester_id END
  WHERE (f.requester_id = v_uid OR f.addressee_id = v_uid)
    AND (f.status <> 'blocked' OR f.blocked_by = v_uid)
  ORDER BY p.is_online DESC, lower(p.username) ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.list_friendships_with_profiles() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_friendships_with_profiles() TO authenticated;
