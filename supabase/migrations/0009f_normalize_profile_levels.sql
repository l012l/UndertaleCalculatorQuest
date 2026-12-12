CREATE OR REPLACE FUNCTION internal.normalize_all_profile_levels()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_count integer := 0;
BEGIN
  PERFORM set_config('app.bypass_stat_guard', 'true', true);
  UPDATE public.profiles
  SET
    max_level_cleared = least(1000, greatest(0, max_level_cleared, best_difficulty)),
    max_level_reached = least(1000, greatest(1, least(1000, greatest(0, max_level_cleared, best_difficulty)) + 1)),
    level = least(1000, greatest(1, least(1000, greatest(0, max_level_cleared, best_difficulty)) + 1)),
    best_difficulty = least(1000, greatest(0, max_level_cleared, best_difficulty))
  WHERE id IS NOT NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  PERFORM set_config('app.bypass_stat_guard', 'false', true);
  RETURN v_count;
END;
$$;

SELECT internal.normalize_all_profile_levels();
