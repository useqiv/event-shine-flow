-- Expose exclude_from_totals on votes_public (analytics / payment history).
DROP VIEW IF EXISTS public.votes_public;

CREATE VIEW public.votes_public WITH (security_invoker = true) AS
SELECT
  id,
  contest_id,
  contestant_id,
  user_id,
  quantity,
  amount_paid,
  payment_method,
  created_at,
  transaction_id,
  currency,
  platform_commission,
  net_amount,
  payment_reference_id,
  exclude_from_totals,
  CASE
    WHEN (EXISTS (
      SELECT 1 FROM contests c
      WHERE c.id = v.contest_id AND c.organization_id = auth.uid()
    )) OR has_role(auth.uid(), 'admin'::app_role)
    THEN guest_email
    ELSE NULL::text
  END AS guest_email,
  CASE
    WHEN (EXISTS (
      SELECT 1 FROM contests c
      WHERE c.id = v.contest_id AND c.organization_id = auth.uid()
    )) OR has_role(auth.uid(), 'admin'::app_role)
    THEN guest_name
    ELSE NULL::text
  END AS guest_name
FROM votes v;

GRANT SELECT ON public.votes_public TO authenticated;
