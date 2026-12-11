-- Phase 5 & 6: Private Lobby Rooms, Invitations, Atomic Leadership & Reconnection Grace

CREATE TABLE IF NOT EXISTS public.lobby_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  leader_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'in_battle', 'closed')),
  max_players integer NOT NULL DEFAULT 4 CHECK (max_players BETWEEN 2 AND 8),
  leader_disconnected_at timestamptz,
  calc_expression text NOT NULL DEFAULT '',
  calc_editor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  calc_lock_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lobby_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lobby_id uuid NOT NULL REFERENCES public.lobby_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  join_order bigint GENERATED ALWAYS AS IDENTITY,
  connection_status text NOT NULL DEFAULT 'connected' CHECK (connection_status IN ('connected', 'reconnecting')),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  joined_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lobby_members_lobby_order
  ON public.lobby_members (lobby_id, join_order ASC);

CREATE TABLE IF NOT EXISTS public.lobby_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lobby_id uuid NOT NULL REFERENCES public.lobby_rooms(id) ON DELETE CASCADE,
  inviter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invitee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'expired', 'cancelled')),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '10 minutes'),
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  CONSTRAINT chk_lobby_invite_not_self CHECK (inviter_id <> invitee_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_lobby_invites_pending_unique
  ON public.lobby_invites (lobby_id, invitee_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_lobby_invites_invitee_pending
  ON public.lobby_invites (invitee_id, status)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION internal.is_lobby_member(p_lobby_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.lobby_members
    WHERE lobby_id = p_lobby_id
      AND user_id = p_user_id
  );
$$;

REVOKE ALL ON FUNCTION internal.is_lobby_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION internal.is_lobby_member(uuid, uuid) TO authenticated;

ALTER TABLE public.lobby_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lobby_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lobby_invites ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='lobby_rooms' AND policyname='lobby_rooms_select_authorized'
  ) THEN
    CREATE POLICY lobby_rooms_select_authorized
      ON public.lobby_rooms
      FOR SELECT
      TO authenticated
      USING (
        internal.is_lobby_member(id, (SELECT auth.uid()))
        OR EXISTS (
          SELECT 1
          FROM public.lobby_invites li
          WHERE li.lobby_id = id
            AND li.invitee_id = (SELECT auth.uid())
            AND li.status = 'pending'
            AND li.expires_at > now()
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='lobby_members' AND policyname='lobby_members_select_member'
  ) THEN
    CREATE POLICY lobby_members_select_member
      ON public.lobby_members
      FOR SELECT
      TO authenticated
      USING (internal.is_lobby_member(lobby_id, (SELECT auth.uid())));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='lobby_invites' AND policyname='lobby_invites_select_involved'
  ) THEN
    CREATE POLICY lobby_invites_select_involved
      ON public.lobby_invites
      FOR SELECT
      TO authenticated
      USING (
        (SELECT auth.uid()) = invitee_id
        OR internal.is_lobby_member(lobby_id, (SELECT auth.uid()))
      );
  END IF;
END $$;

REVOKE INSERT, UPDATE, DELETE ON public.lobby_rooms FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.lobby_members FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.lobby_invites FROM anon, authenticated;
GRANT SELECT ON public.lobby_rooms, public.lobby_members, public.lobby_invites TO authenticated;

ALTER TABLE public.lobby_rooms REPLICA IDENTITY FULL;
ALTER TABLE public.lobby_members REPLICA IDENTITY FULL;
ALTER TABLE public.lobby_invites REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='lobby_rooms') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.lobby_rooms;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='lobby_members') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.lobby_members;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='lobby_invites') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.lobby_invites;
  END IF;
END $$;

-- Note: RPC definitions get_current_lobby, create_lobby, invite_to_lobby, cancel_lobby_invite,
-- respond_lobby_invite, leave_lobby, heartbeat_lobby, report_leader_disconnect,
-- claim_leadership_after_grace are applied in the live DB migration 0005_lobbies_and_invites.
