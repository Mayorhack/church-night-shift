-- Version 2: full-year planner. Run once, after 0001.
-- Everything lives in new crew_* tables. The v1 tables are only read from, so
-- v1 keeps working until the new app is deployed. 2026 service counts are not
-- copied: every calendar year starts from zero.
BEGIN;

CREATE TABLE crew_admins (
  email TEXT PRIMARY KEY CHECK (email = LOWER(email))
);
INSERT INTO crew_admins VALUES
  ('sodipomayowa7@gmail.com'), ('okusanyatemilade1@gmail.com');

-- SECURITY DEFINER so policies can consult the list without exposing it.
CREATE FUNCTION crew_is_admin() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.crew_admins
    WHERE email = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
  );
$$;

CREATE TABLE crew_units (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label      TEXT NOT NULL CHECK (LENGTH(TRIM(label)) > 0),
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Crew size per unit, per kind of service, per shift.
CREATE TABLE crew_requirements (
  unit_id  UUID NOT NULL REFERENCES crew_units ON DELETE CASCADE,
  kind     TEXT NOT NULL CHECK (kind IN ('regular', 'crossover')),
  shift    TEXT NOT NULL CHECK (shift IN ('overnight', 'morning')),
  crew_min INT  NOT NULL CHECK (crew_min >= 0),
  crew_max INT  NOT NULL,
  PRIMARY KEY (unit_id, kind, shift),
  CHECK (crew_max >= crew_min)
);

CREATE TABLE crew_members (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL CHECK (LENGTH(TRIM(name)) > 0),
  gender     TEXT CHECK (gender IN ('male', 'female')),
  -- The shifts this person has chosen to do.
  shifts     TEXT[] NOT NULL
             CHECK (CARDINALITY(shifts) > 0 AND shifts <@ ARRAY['overnight', 'morning']),
  -- Someone who joins mid-year gets a proportional share, not a backlog.
  joined_on  DATE NOT NULL DEFAULT CURRENT_DATE,
  -- People who leave are archived, never deleted, so the record keeps their name.
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE crew_member_units (
  member_id UUID NOT NULL REFERENCES crew_members ON DELETE CASCADE,
  unit_id   UUID NOT NULL REFERENCES crew_units ON DELETE CASCADE,
  PRIMARY KEY (member_id, unit_id)
);

CREATE TABLE crew_time_off (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES crew_members ON DELETE CASCADE,
  starts_on DATE NOT NULL,
  ends_on   DATE NOT NULL,
  CHECK (ends_on >= starts_on)
);
CREATE INDEX crew_time_off_member_idx ON crew_time_off (member_id);

-- version goes up on every plan save, so two admins cannot silently overwrite
-- each other.
CREATE TABLE crew_plans (
  year    INT PRIMARY KEY,
  version INT NOT NULL DEFAULT 0
);

CREATE TABLE crew_services (
  id                   UUID PRIMARY KEY,
  plan_year            INT  NOT NULL REFERENCES crew_plans (year),
  service_date         DATE NOT NULL UNIQUE,
  kind                 TEXT NOT NULL DEFAULT 'regular' CHECK (kind IN ('regular', 'crossover')),
  overnight_off        BOOLEAN NOT NULL DEFAULT FALSE,
  morning_off          BOOLEAN NOT NULL DEFAULT FALSE,
  locked               BOOLEAN NOT NULL DEFAULT FALSE,
  attendance_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  CHECK (EXTRACT(YEAR FROM service_date) = plan_year)
);
CREATE INDEX crew_services_year_idx ON crew_services (plan_year);

-- The plan and the service record in one place. The primary key is what stops
-- a person being booked twice for the same service.
CREATE TABLE crew_assignments (
  service_id UUID NOT NULL REFERENCES crew_services ON DELETE CASCADE,
  member_id  UUID NOT NULL REFERENCES crew_members,
  unit_id    UUID NOT NULL REFERENCES crew_units,
  shift      TEXT NOT NULL CHECK (shift IN ('overnight', 'morning')),
  -- FALSE is a no-show and earns no credit.
  attended   BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (service_id, member_id)
);
CREATE INDEX crew_assignments_member_idx ON crew_assignments (member_id);

-- ── Access ──────────────────────────────────────────────────────────────────
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['crew_admins', 'crew_units', 'crew_requirements', 'crew_members',
    'crew_member_units', 'crew_time_off', 'crew_plans', 'crew_services', 'crew_assignments'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM anon, authenticated', t);
    IF t <> 'crew_admins' THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO authenticated', t);
      EXECUTE format('CREATE POLICY "admins_all" ON %I FOR ALL TO authenticated USING (crew_is_admin()) WITH CHECK (crew_is_admin())', t);
    END IF;
    -- Time off is personal, so only admins can read it.
    IF t NOT IN ('crew_admins', 'crew_time_off') THEN
      EXECUTE format('CREATE POLICY "everyone_reads" ON %I FOR SELECT TO anon, authenticated USING (true)', t);
    END IF;
  END LOOP;
END $$;

-- Visitors see who serves when, but not gender or attendance.
GRANT SELECT ON crew_units, crew_plans, crew_services TO anon;
GRANT SELECT (id, name, active) ON crew_members TO anon;
GRANT SELECT (service_id, member_id, unit_id, shift) ON crew_assignments TO anon;

-- ── Saving ──────────────────────────────────────────────────────────────────
-- Each function is a single transaction: it all saves, or none of it does.

-- p_removed is for moving the service day: only future, unlocked services go.
CREATE FUNCTION crew_save_plan(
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
    INSERT INTO crew_services (id, plan_year, service_date, kind, overnight_off, morning_off, locked)
    VALUES ((s->>'id')::UUID, p_year, (s->>'date')::DATE, s->>'kind',
            (s->>'overnightOff')::BOOLEAN, (s->>'morningOff')::BOOLEAN, (s->>'locked')::BOOLEAN)
    ON CONFLICT (id) DO UPDATE SET
      overnight_off = EXCLUDED.overnight_off,
      morning_off   = EXCLUDED.morning_off,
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

CREATE FUNCTION crew_confirm_attendance(p_service UUID, p_absent UUID[])
RETURNS VOID LANGUAGE plpgsql SET search_path = public AS $$
DECLARE y INT;
BEGIN
  IF NOT crew_is_admin() THEN RAISE EXCEPTION 'not_admin'; END IF;
  UPDATE crew_services SET attendance_confirmed = TRUE
  WHERE id = p_service AND service_date <= CURRENT_DATE + 1
  RETURNING plan_year INTO y;
  IF y IS NULL THEN RAISE EXCEPTION 'service_not_started'; END IF;
  UPDATE crew_assignments SET attended = NOT (member_id = ANY (p_absent))
  WHERE service_id = p_service;
  UPDATE crew_plans SET version = version + 1 WHERE year = y;
END $$;

CREATE FUNCTION crew_save_member(p JSONB)
RETURNS VOID LANGUAGE plpgsql SET search_path = public AS $$
DECLARE m UUID := (p->>'id')::UUID;
BEGIN
  IF NOT crew_is_admin() THEN RAISE EXCEPTION 'not_admin'; END IF;
  INSERT INTO crew_members (id, name, gender, shifts, joined_on, active)
  VALUES (m, TRIM(p->>'name'), p->>'gender',
          ARRAY(SELECT jsonb_array_elements_text(p->'shifts')),
          (p->>'joinedOn')::DATE, (p->>'active')::BOOLEAN)
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name, gender = EXCLUDED.gender, shifts = EXCLUDED.shifts,
    joined_on = EXCLUDED.joined_on, active = EXCLUDED.active;

  DELETE FROM crew_member_units WHERE member_id = m;
  INSERT INTO crew_member_units (member_id, unit_id)
  SELECT m, u::UUID FROM jsonb_array_elements_text(p->'unitIds') u;

  DELETE FROM crew_time_off WHERE member_id = m;
  INSERT INTO crew_time_off (member_id, starts_on, ends_on)
  SELECT m, (o->>'from')::DATE, (o->>'to')::DATE FROM jsonb_array_elements(p->'timeOff') o;
END $$;

CREATE FUNCTION crew_save_unit(p JSONB)
RETURNS VOID LANGUAGE plpgsql SET search_path = public AS $$
DECLARE u UUID := (p->>'id')::UUID;
BEGIN
  IF NOT crew_is_admin() THEN RAISE EXCEPTION 'not_admin'; END IF;
  INSERT INTO crew_units (id, label, active)
  VALUES (u, TRIM(p->>'label'), (p->>'active')::BOOLEAN)
  ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, active = EXCLUDED.active;

  INSERT INTO crew_requirements (unit_id, kind, shift, crew_min, crew_max)
  SELECT u, k.key, s.key, (s.value->>'min')::INT, (s.value->>'max')::INT
  FROM jsonb_each(p->'crew') k, jsonb_each(k.value) s
  ON CONFLICT (unit_id, kind, shift) DO UPDATE SET
    crew_min = EXCLUDED.crew_min, crew_max = EXCLUDED.crew_max;
END $$;

REVOKE EXECUTE ON FUNCTION crew_save_plan, crew_confirm_attendance, crew_save_member, crew_save_unit
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION crew_save_plan, crew_confirm_attendance, crew_save_member, crew_save_unit
  TO authenticated;
GRANT EXECUTE ON FUNCTION crew_is_admin TO anon, authenticated;

-- ── Bring the roster across from v1 ─────────────────────────────────────────
INSERT INTO crew_units (id, label, created_at)
SELECT id, label, COALESCE(created_at, NOW()) FROM units;

-- Crossover starts with the normal crew size; change it on the Units page.
INSERT INTO crew_requirements (unit_id, kind, shift, crew_min, crew_max)
SELECT u.id, k.kind, s.shift, s.crew_min, GREATEST(s.crew_min, s.crew_max)
FROM units u
CROSS JOIN (VALUES ('regular'), ('crossover')) k (kind)
CROSS JOIN LATERAL (VALUES
  ('overnight', u.overnight_min, u.overnight_max),
  ('morning',   u.morning_min,   u.morning_max)) s (shift, crew_min, crew_max);

INSERT INTO crew_members (id, name, gender, shifts, joined_on, created_at)
SELECT id, name, gender, availability, COALESCE(created_at::DATE, CURRENT_DATE), COALESCE(created_at, NOW())
FROM volunteers;

INSERT INTO crew_member_units (member_id, unit_id)
SELECT v.id, u.id FROM volunteers v JOIN units u ON u.name = v.unit;

INSERT INTO crew_time_off (member_id, starts_on, ends_on)
SELECT v.id, (o->>'from')::DATE, (o->>'to')::DATE
FROM volunteers v, jsonb_array_elements(v.inactive_periods) o
WHERE (o->>'to')::DATE >= (o->>'from')::DATE;

COMMIT;
