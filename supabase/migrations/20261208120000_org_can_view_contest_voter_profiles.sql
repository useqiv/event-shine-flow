-- Allow organization owners to view profiles of users who voted on their contests.
-- Needed so contest Transaction History can show voter names (profiles RLS otherwise
-- only allows own profile / teammates / admins).

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL THEN
    RAISE EXCEPTION 'public.profiles does not exist in this database. Run this on the Vote-app project (ref: tirqmqzgksclsjxfiham).';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'profiles'
      AND policyname = 'Org owners can view contest voter profiles'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY "Org owners can view contest voter profiles"
      ON public.profiles
      FOR SELECT
      USING (
        EXISTS (
          SELECT 1
          FROM public.votes v
          JOIN public.contests c ON c.id = v.contest_id
          WHERE v.user_id = profiles.id
            AND c.organization_id = auth.uid()
        )
      )
    $policy$;
  END IF;
END $$;
