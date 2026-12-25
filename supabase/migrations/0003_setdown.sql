-- Setdown after the service. Run after 0002. Safe to re-run.
--
-- Nobody is assigned to setdown: the morning operation crew leads it and
-- everyone else helps, except that service's overnight setup crew. So all it
-- needs is a way to say a service has none.
BEGIN;

ALTER TABLE crew_services
  ADD COLUMN IF NOT EXISTS setdown_off BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE FUNCTION crew_save_plan(
  p_year INT, p_expected_version INT, p_services JSONB, p_removed UUID[] DEFAULT '{}')
RETURNS INT LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  current_version INT;
  s JSONB;
BEGIN
  IF NOT crew_is_admin() THEN RAISE EXCEPTION 'not_admin'; END IF;

  INSERT INTO crew_plans (year) VALUES (p_year) ON CONFLICT DO NOTHING;
  SELECT version INTO current_version FROM crew_plans WHERE year = p_year FOR UPDATE;
  IF current_version <> p_expected_version THEN RAISE EXCEPTION 'plan_changed'; END IF;

  DELETE FROM crew_services
  WHERE id = ANY (p_removed) AND plan_year = p_year
    AND NOT locked AND service_date > CURRENT_DATE;

  FOR s IN SELECT * FROM jsonb_array_elements(p_services) LOOP
    INSERT INTO crew_services (id, plan_year, service_date, kind, overnight_off, morning_off, setdown_off, locked)
    VALUES ((s->>'id')::UUID, p_year, (s->>'date')::DATE, s->>'kind',
            (s->>'overnightOff')::BOOLEAN, (s->>'morningOff')::BOOLEAN,
            COALESCE((s->>'setdownOff')::BOOLEAN, FALSE), (s->>'locked')::BOOLEAN)
    ON CONFLICT (id) DO UPDATE SET
      overnight_off = EXCLUDED.overnight_off,
      morning_off   = EXCLUDED.morning_off,
      setdown_off   = EXCLUDED.setdown_off,
      locked        = EXCLUDED.locked;

    DELETE FROM crew_assignments a
    WHERE a.service_id = (s->>'id')::UUID
      AND a.member_id NOT IN (
        SELECT (c->>'memberId')::UUID FROM jsonb_array_elements(s->'crew') c);

    INSERT INTO crew_assignments (service_id, member_id, unit_id, shift, attended)
    SELECT (s->>'id')::UUID, (c->>'memberId')::UUID, (c->>'unitId')::UUID,
           c->>'shift', (c->>'attended')::BOOLEAN
    FROM jsonb_array_elements(s->'crew') c
    ON CONFLICT (service_id, member_id) DO UPDATE SET
      unit_id = EXCLUDED.unit_id, shift = EXCLUDED.shift, attended = EXCLUDED.attended;
  END LOOP;

  UPDATE crew_plans SET version = version + 1 WHERE year = p_year
  RETURNING version INTO current_version;
  RETURN current_version;
END $$;

COMMIT;
