-- Align the database limit with the planner. 27:00 is 03:00 on the following day.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.meeting_votes
  DROP CONSTRAINT time_valid,
  ADD CONSTRAINT time_valid CHECK (time_start >= 9 AND time_end <= 27 AND time_start < time_end);

COMMIT;
