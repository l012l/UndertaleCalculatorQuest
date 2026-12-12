CREATE OR REPLACE FUNCTION internal.compute_difficulty_level(p_result_value double precision)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_abs double precision;
  v_log double precision;
  v_raw integer;
BEGIN
  IF p_result_value IS NULL OR p_result_value = 'NaN'::double precision THEN
    RETURN 1;
  END IF;
  IF p_result_value = 'Infinity'::double precision OR p_result_value = '-Infinity'::double precision THEN
    RETURN 1000;
  END IF;

  v_abs := abs(p_result_value);
  v_log := ln(1.0 + v_abs) / ln(10.0);
  v_raw := 1 + floor(4.33 * v_log * v_log + 1.8 * v_log)::integer;
  RETURN greatest(1, least(1000, v_raw));
END;
$$;
