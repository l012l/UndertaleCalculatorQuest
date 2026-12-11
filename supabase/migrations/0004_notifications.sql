-- Phase 4: Persistent & real-time notifications with deduplication, expiry, and action triggers

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  type text NOT NULL CHECK (type IN ('friend_request', 'room_invite', 'lobby_join', 'lobby_update')),
  title text NOT NULL CHECK (char_length(title) <= 120),
  body text NOT NULL CHECK (char_length(body) <= 300),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key text,
  expires_at timestamptz,
  read_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_active
  ON public.notifications (user_id, created_at DESC)
  WHERE resolved_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_active_dedupe
  ON public.notifications (user_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL AND resolved_at IS NULL;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'notifications' AND policyname = 'notifications_select_own'
  ) THEN
    CREATE POLICY notifications_select_own
      ON public.notifications
      FOR SELECT
      TO authenticated
      USING ((SELECT auth.uid()) = user_id);
  END IF;
END $$;

REVOKE INSERT, UPDATE, DELETE ON public.notifications FROM anon, authenticated;
GRANT SELECT ON public.notifications TO authenticated;

ALTER TABLE public.notifications REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION internal.handle_friendship_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_name text;
  v_actor_avatar text;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status = 'pending' THEN
    SELECT username, avatar_url INTO v_actor_name, v_actor_avatar
    FROM public.profiles
    WHERE id = NEW.requester_id;

    INSERT INTO public.notifications (
      user_id, actor_id, type, title, body, payload, dedupe_key, expires_at
    )
    VALUES (
      NEW.addressee_id,
      NEW.requester_id,
      'friend_request',
      'SOLICITUD DE AMISTAD',
      coalesce(v_actor_name, 'Un jugador') || ' quiere añadirte como amigo.',
      jsonb_build_object(
        'friendship_id', NEW.id,
        'from_user_id', NEW.requester_id,
        'from_username', coalesce(v_actor_name, 'Jugador'),
        'from_avatar_url', v_actor_avatar
      ),
      'friend_req:' || NEW.id::text,
      now() + interval '14 days'
    )
    ON CONFLICT DO NOTHING;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status <> 'pending' THEN
    UPDATE public.notifications
    SET resolved_at = now(), read_at = coalesce(read_at, now())
    WHERE user_id = NEW.addressee_id
      AND dedupe_key = 'friend_req:' || NEW.id::text
      AND resolved_at IS NULL;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' AND OLD.status = 'pending' THEN
    UPDATE public.notifications
    SET resolved_at = now(), read_at = coalesce(read_at, now())
    WHERE user_id = OLD.addressee_id
      AND dedupe_key = 'friend_req:' || OLD.id::text
      AND resolved_at IS NULL;
    RETURN OLD;
  END IF;

  RETURN coalesce(NEW, OLD);
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_friendships_notifications'
      AND tgrelid = 'public.friendships'::regclass
  ) THEN
    CREATE TRIGGER trg_friendships_notifications
      AFTER INSERT OR UPDATE OR DELETE ON public.friendships
      FOR EACH ROW
      EXECUTE FUNCTION internal.handle_friendship_notification();
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.mark_notifications_read(p_ids uuid[] DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_count integer;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  UPDATE public.notifications
  SET read_at = now()
  WHERE user_id = v_uid
    AND read_at IS NULL
    AND resolved_at IS NULL
    AND (p_ids IS NULL OR id = ANY(p_ids));

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_notifications_read(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_notifications_read(uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.dismiss_notification(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_updated integer;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  UPDATE public.notifications
  SET resolved_at = now(), read_at = coalesce(read_at, now())
  WHERE id = p_id
    AND user_id = v_uid
    AND resolved_at IS NULL;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.dismiss_notification(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dismiss_notification(uuid) TO authenticated;
