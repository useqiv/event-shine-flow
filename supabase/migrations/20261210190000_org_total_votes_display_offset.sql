-- Display-only adjustment of "Total Votes" for a single contest (MISS EDO CARNIVAL 2026).
-- Does NOT modify votes, contestant vote counts, contests.total_votes, or revenue.
-- Displayed contest total = real total + contests.total_votes_display_offset.
-- New votes keep adding on top, so counting continues from the adjusted number.
ALTER TABLE public.organization_approvals
  DROP COLUMN IF EXISTS total_votes_display_offset;

ALTER TABLE public.contests
  ADD COLUMN IF NOT EXISTS total_votes_display_offset integer NOT NULL DEFAULT 0;

-- MISS EDO CARNIVAL 2026: real 3,289 -> displayed 2,573
UPDATE public.contests
SET total_votes_display_offset = -716
WHERE id = '2f83e4d1-29ab-4784-a23d-06695f1051d2';
