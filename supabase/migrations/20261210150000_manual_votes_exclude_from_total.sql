-- Manually added (admin) votes count toward the contestant's vote_count
-- but must NOT be added to the contest's total_votes (Org Dashboard "Total Votes").
CREATE OR REPLACE FUNCTION public.update_vote_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Contestant vote count always includes every vote (paid + manual)
  UPDATE public.contestants
  SET vote_count = vote_count + NEW.quantity,
      updated_at = NOW()
  WHERE id = NEW.contestant_id;

  -- Contest total votes excludes manually added (admin) votes
  IF COALESCE(NEW.payment_method, '') <> 'admin' THEN
    UPDATE public.contests
    SET total_votes = total_votes + NEW.quantity,
        updated_at = NOW()
    WHERE id = NEW.contest_id;
  END IF;

  RETURN NEW;
END;
$$;

-- Backfill: recompute contests.total_votes without manual (admin) votes
UPDATE public.contests c
SET total_votes = COALESCE((
  SELECT SUM(v.quantity)
  FROM public.votes v
  WHERE v.contest_id = c.id
    AND COALESCE(v.payment_method, '') <> 'admin'
), 0);
