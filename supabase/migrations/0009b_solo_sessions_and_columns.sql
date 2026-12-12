ALTER TABLE public.game_sessions
  ADD COLUMN IF NOT EXISTS activated_at timestamptz,
  ADD COLUMN IF NOT EXISTS rewards_granted_at timestamptz;

CREATE TABLE IF NOT EXISTS public.solo_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expression text NOT NULL,
  formatted_result text NOT NULL,
  result_value double precision NOT NULL,
  operator text NOT NULL,
  difficulty_level integer NOT NULL CHECK (difficulty_level >= 1 AND difficulty_level <= 1000),
  duration_ms integer NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'won', 'lost', 'aborted')),
  reward_points integer NOT NULL DEFAULT 0,
  unlocked_level_before integer NOT NULL DEFAULT 1,
  unlocked_level_after integer NOT NULL DEFAULT 1,
  level_unlocked integer,
  rewards_granted_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.solo_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "solo_sessions_select_own" ON public.solo_sessions
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
