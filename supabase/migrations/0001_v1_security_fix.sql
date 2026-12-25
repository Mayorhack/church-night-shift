-- Run this now, on the live v1 database. It is safe to re-run and changes no data.
--
-- Before: anyone holding the public key could edit or delete volunteers and
-- units, and only one of the two owners could save a schedule.
-- After: everyone can still read; only the two owners can write.
BEGIN;

DO $$
DECLARE
  t TEXT;
  p RECORD;
  owners CONSTANT TEXT :=
    $q$LOWER(auth.jwt() ->> 'email') IN ('sodipomayowa7@gmail.com', 'okusanyatemilade1@gmail.com')$q$;
BEGIN
  FOREACH t IN ARRAY ARRAY['units', 'volunteers', 'schedules', 'service_history'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    -- Policies add up, so one leftover permissive policy would undo this fix.
    FOR p IN SELECT policyname FROM pg_policies
             WHERE schemaname = 'public' AND tablename = t LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
    EXECUTE format('CREATE POLICY "everyone_reads" ON public.%I FOR SELECT TO anon, authenticated USING (true)', t);
    EXECUTE format('CREATE POLICY "owners_write" ON public.%I FOR ALL TO authenticated USING (%s) WITH CHECK (%s)', t, owners, owners);
  END LOOP;
END $$;

COMMIT;
