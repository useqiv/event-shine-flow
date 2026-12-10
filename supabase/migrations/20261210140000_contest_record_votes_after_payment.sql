-- Per-contest control: when false, successful payments do not insert votes
ALTER TABLE public.contests
  ADD COLUMN IF NOT EXISTS record_votes_after_payment boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.contests.record_votes_after_payment IS
  'When false, paid checkout still succeeds but votes are not auto-recorded; admin can add votes manually.';

-- Allow admin/manual vote rows
ALTER TABLE public.votes DROP CONSTRAINT IF EXISTS votes_payment_method_check;
ALTER TABLE public.votes ADD CONSTRAINT votes_payment_method_check
  CHECK (payment_method = ANY (ARRAY[
    'wallet'::text,
    'card'::text,
    'bank_transfer'::text,
    'usdt'::text,
    'free'::text,
    'crypto'::text,
    'admin'::text
  ]));
