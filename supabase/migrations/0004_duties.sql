-- Cable leads and operator positions. Run after 0003. Safe to re-run.
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'crew_units' AND column_name = 'has_positions'
  ) THEN
    -- The unit that runs the wings, house and console, and looks after cables.
    ALTER TABLE crew_units ADD COLUMN has_positions BOOLEAN NOT NULL DEFAULT FALSE;
    UPDATE crew_units SET has_positions = TRUE WHERE LOWER(TRIM(label)) = 'sound';
    -- Four operators, one per position. Only set the first time this runs, so a
    -- later change on the Units page is never undone.
    UPDATE crew_requirements r SET crew_min = 4, crew_max = 4
    FROM crew_units u
    WHERE u.id = r.unit_id AND u.has_positions AND r.shift = 'morning';
  END IF;
END $$;

ALTER TABLE crew_assignments
  -- Overnight: leads cables at setup. Morning: leads cables at setdown.
  ADD COLUMN IF NOT EXISTS cable_lead BOOLEAN NOT NULL DEFAULT FALSE,
  -- Where an operator starts, counted from 0: left wing, right wing, house, console.
  ADD COLUMN IF NOT EXISTS desk_position SMALLINT CHECK (desk_position >= 0);

GRANT SELECT (cable_lead, desk_position) ON crew_assignments TO anon;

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

    INSERT INTO crew_assignments (service_id, member_id, unit_id, shift, attended, cable_lead, desk_position)
    SELECT (s->>'id')::UUID, (c->>'memberId')::UUID, (c->>'unitId')::UUID,
           c->>'shift', (c->>'attended')::BOOLEAN,
           COALESCE((c->>'cableLead')::BOOLEAN, FALSE), (c->>'position')::SMALLINT
    FROM jsonb_array_elements(s->'crew') c
    ON CONFLICT (service_id, member_id) DO UPDATE SET
      unit_id = EXCLUDED.unit_id, shift = EXCLUDED.shift, attended = EXCLUDED.attended,
      cable_lead = EXCLUDED.cable_lead, desk_position = EXCLUDED.desk_position;
  END LOOP;

  UPDATE crew_plans SET version = version + 1 WHERE year = p_year
  RETURNING version INTO current_version;
  RETURN current_version;
END $$;

CREATE OR REPLACE FUNCTION crew_save_unit(p JSONB)
RETURNS VOID LANGUAGE plpgsql SET search_path = public AS $$
DECLARE u UUID := (p->>'id')::UUID;
BEGIN
  IF NOT crew_is_admin() THEN RAISE EXCEPTION 'not_admin'; END IF;
  INSERT INTO crew_units (id, label, active, has_positions)
  VALUES (u, TRIM(p->>'label'), (p->>'active')::BOOLEAN,
          COALESCE((p->>'hasPositions')::BOOLEAN, FALSE))
  ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, active = EXCLUDED.active,
    has_positions = EXCLUDED.has_positions;

  INSERT INTO crew_requirements (unit_id, kind, shift, crew_min, crew_max)
  SELECT u, k.key, s.key, (s.value->>'min')::INT, (s.value->>'max')::INT
  FROM jsonb_each(p->'crew') k, jsonb_each(k.value) s
  ON CONFLICT (unit_id, kind, shift) DO UPDATE SET
    crew_min = EXCLUDED.crew_min, crew_max = EXCLUDED.crew_max;
END $$;

COMMIT;
