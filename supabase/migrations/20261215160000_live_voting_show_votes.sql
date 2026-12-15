-- Per-contest setting: show or hide contestant vote totals on the Live Voting present board
ALTER TABLE public.contests
ADD COLUMN IF NOT EXISTS live_voting_show_votes boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.contests.live_voting_show_votes IS
  'When true, Present Live Leaderboard shows contestant vote totals/progress; when false, ranks only';
