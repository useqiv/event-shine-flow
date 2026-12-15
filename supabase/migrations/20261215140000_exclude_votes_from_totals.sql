-- Per-contest toggle: paid votes still credit contestants, but do not increase
-- contests.total_votes and must be excluded from contest/org revenue.
ALTER TABLE public.contests
  ADD COLUMN IF NOT EXISTS exclude_votes_from_totals boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.contests.exclude_votes_from_totals IS
  'When true, new votes still increase contestant vote_count but are excluded from contest total_votes and revenue.';

ALTER TABLE public.votes
  ADD COLUMN IF NOT EXISTS exclude_from_totals boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.votes.exclude_from_totals IS
  'When true, this vote counts for the contestant only (not contest total_votes or revenue).';

-- Stamp each new vote from contest setting (admin votes always excluded).
CREATE OR REPLACE FUNCTION public.set_vote_exclude_from_totals()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(NEW.payment_method, '') = 'admin' THEN
    NEW.exclude_from_totals := true;
  ELSE
    SELECT COALESCE(c.exclude_votes_from_totals, false)
    INTO NEW.exclude_from_totals
    FROM public.contests c
    WHERE c.id = NEW.contest_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_set_vote_exclude_from_totals ON public.votes;
CREATE TRIGGER trg_set_vote_exclude_from_totals
  BEFORE INSERT ON public.votes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_vote_exclude_from_totals();

-- Contestant always gets the vote; contest total skips admin + exclude_from_totals.
CREATE OR REPLACE FUNCTION public.update_vote_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.contestants
  SET vote_count = vote_count + NEW.quantity,
      updated_at = NOW()
  WHERE id = NEW.contestant_id;

  IF COALESCE(NEW.payment_method, '') <> 'admin'
     AND COALESCE(NEW.exclude_from_totals, false) = false THEN
    UPDATE public.contests
    SET total_votes = total_votes + NEW.quantity,
        updated_at = NOW()
    WHERE id = NEW.contest_id;
  END IF;

  RETURN NEW;
END;
$$;

-- Keep existing admin exclusion; also exclude stamped exclude_from_totals rows.
UPDATE public.contests c
SET total_votes = COALESCE((
  SELECT SUM(v.quantity)
  FROM public.votes v
  WHERE v.contest_id = c.id
    AND COALESCE(v.payment_method, '') <> 'admin'
    AND COALESCE(v.exclude_from_totals, false) = false
), 0);

