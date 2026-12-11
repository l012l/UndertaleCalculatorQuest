-- Phase 7: Real-time Shared Calculator Turn Locks & Sequenced Input RPCs

ALTER TABLE public.lobby_rooms
  ADD COLUMN IF NOT EXISTS calc_seq bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS calc_result_preview text,
  ADD COLUMN IF NOT EXISTS calc_last_key text;

CREATE OR REPLACE FUNCTION public.lobby_calc_input(
  p_lobby_id uuid,
  p_key text,
  p_next_expression text,
  p_next_result text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_room public.lobby_rooms%ROWTYPE;
  v_editor_name text;
  v_key text;
  v_release boolean;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT internal.is_lobby_member(p_lobby_id, v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_MEMBER', 'message', 'No perteneces a esta sala.');
  END IF;

  SELECT * INTO v_room
  FROM public.lobby_rooms
  WHERE id = p_lobby_id
  FOR UPDATE;

  IF NOT FOUND OR v_room.status <> 'waiting' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_STATE', 'message', 'La sala no está en modo calculadora.');
  END IF;

  v_key := left(btrim(coalesce(p_key, '')), 8);

  IF v_key = '=' AND v_room.leader_id <> v_uid THEN
    RETURN jsonb_build_object('ok', false, 'code', 'LEADER_ONLY', 'message', 'EL LÍDER DEBE INICIAR LA BATALLA');
  END IF;

  IF NOT (v_key = '=' AND v_room.leader_id = v_uid) THEN
    IF v_room.calc_editor_id IS NOT NULL
       AND v_room.calc_editor_id <> v_uid
       AND v_room.calc_lock_expires_at IS NOT NULL
       AND v_room.calc_lock_expires_at > now() THEN
      SELECT username INTO v_editor_name FROM public.profiles WHERE id = v_room.calc_editor_id;
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'LOCKED',
        'editor_id', v_room.calc_editor_id,
        'editor_username', v_editor_name,
        'message', 'Turno ocupado por ' || coalesce(v_editor_name, 'otro jugador') || '.'
      );
    END IF;
  END IF;

  v_release := (v_key = 'C' OR v_key = '=' OR btrim(coalesce(p_next_expression, '')) = '');

  UPDATE public.lobby_rooms
  SET calc_expression = left(coalesce(p_next_expression, ''), 42),
      calc_result_preview = CASE WHEN p_next_result IS NULL THEN NULL ELSE left(p_next_result, 32) END,
      calc_last_key = v_key,
      calc_seq = v_room.calc_seq + 1,
      calc_editor_id = CASE WHEN v_release THEN NULL ELSE v_uid END,
      calc_lock_expires_at = CASE WHEN v_release THEN NULL ELSE now() + interval '6 seconds' END,
      updated_at = now()
  WHERE id = p_lobby_id
  RETURNING * INTO v_room;

  IF v_room.calc_editor_id IS NOT NULL THEN
    SELECT username INTO v_editor_name FROM public.profiles WHERE id = v_room.calc_editor_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'seq', v_room.calc_seq,
    'expression', v_room.calc_expression,
    'result_preview', v_room.calc_result_preview,
    'last_key', v_room.calc_last_key,
    'editor_id', v_room.calc_editor_id,
    'editor_username', v_editor_name,
    'lock_expires_at', v_room.calc_lock_expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.lobby_calc_input(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lobby_calc_input(uuid, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.lobby_calc_release(p_lobby_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_room public.lobby_rooms%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT internal.is_lobby_member(p_lobby_id, v_uid) THEN
    RETURN jsonb_build_object('ok', false);
  END IF;

  SELECT * INTO v_room
  FROM public.lobby_rooms
  WHERE id = p_lobby_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false);
  END IF;

  IF v_room.calc_editor_id = v_uid
     OR (v_room.calc_lock_expires_at IS NOT NULL AND v_room.calc_lock_expires_at <= now()) THEN
    UPDATE public.lobby_rooms
    SET calc_editor_id = NULL,
        calc_lock_expires_at = NULL,
        calc_seq = v_room.calc_seq + 1,
        updated_at = now()
    WHERE id = p_lobby_id
    RETURNING * INTO v_room;

    RETURN jsonb_build_object(
      'ok', true,
      'seq', v_room.calc_seq,
      'expression', v_room.calc_expression,
      'result_preview', v_room.calc_result_preview
    );
  END IF;

  RETURN jsonb_build_object('ok', false);
END;
$$;

REVOKE ALL ON FUNCTION public.lobby_calc_release(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lobby_calc_release(uuid) TO authenticated;
