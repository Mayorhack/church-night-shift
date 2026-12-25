-- Run this in your Supabase SQL Editor to set up the database schema
-- Supabase Dashboard → SQL Editor → New query → paste and run

-- ============================================================
-- Units table
-- ============================================================
CREATE TABLE IF NOT EXISTS units (
  id            UUID  PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT  NOT NULL UNIQUE,
  label         TEXT  NOT NULL,
  overnight_min INT   NOT NULL DEFAULT 2,
  overnight_max INT   NOT NULL DEFAULT 2,
  morning_min   INT   NOT NULL DEFAULT 1,
  morning_max   INT   NOT NULL DEFAULT 1,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- Volunteers table
-- (unit is a free-text reference to units.name)
-- ============================================================
CREATE TABLE IF NOT EXISTS volunteers (
  id           UUID        PRIMARY KEY,
  name         TEXT        NOT NULL,
  unit         TEXT        NOT NULL,
  gender       TEXT        CHECK (gender IN ('male', 'female')),
  availability TEXT[]      NOT NULL,
  inactive_periods JSONB   NOT NULL DEFAULT '[]',
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- Schedules table
-- ============================================================
CREATE TABLE IF NOT EXISTS schedules (
  id          UUID  PRIMARY KEY,
  start_date  TEXT  NOT NULL,
  weeks       JSONB NOT NULL,
  created_at  TEXT  NOT NULL
);

-- ============================================================
-- Service history
-- The durable record of who actually served, one row per person per week per
-- shift. This is what keeps the fairness balance honest across the whole year:
-- the schedules table only ever holds a rolling 8-week window, so once a week
-- rolls off, this table is the only memory that it happened.
--
-- volunteer_id is deliberately NOT a foreign key — removing someone from the
-- roster must not erase the record of the shifts they served. volunteer_name is
-- denormalised for the same reason.
-- ============================================================
CREATE TABLE IF NOT EXISTS service_history (
  id              UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
  volunteer_id    UUID    NOT NULL,
  volunteer_name  TEXT    NOT NULL,
  week_start_date TEXT    NOT NULL,
  unit            TEXT    NOT NULL,
  shift           TEXT    NOT NULL CHECK (shift IN ('overnight', 'morning')),
  -- Everyone is presumed to have shown up; the owner flips this to FALSE for
  -- the people who did not. Only attended rows count toward the balance.
  attended        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (volunteer_id, week_start_date, shift)
);

CREATE INDEX IF NOT EXISTS service_history_week_idx
  ON service_history (week_start_date);
CREATE INDEX IF NOT EXISTS service_history_volunteer_idx
  ON service_history (volunteer_id);

-- ============================================================
-- Row Level Security (RLS)
-- Enable RLS and allow full access via the anon key.
-- Tighten these policies once you add authentication.
-- ============================================================
ALTER TABLE units       ENABLE ROW LEVEL SECURITY;
ALTER TABLE volunteers  ENABLE ROW LEVEL SECURITY;
ALTER TABLE schedules   ENABLE ROW LEVEL SECURITY;

CREATE POLICY "allow_all_units"      ON units      FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "allow_all_volunteers" ON volunteers FOR ALL TO anon USING (true) WITH CHECK (true);

CREATE POLICY "allow_auth_units"      ON units      FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "allow_auth_volunteers" ON volunteers FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Schedules: everyone may read (the public schedule page uses the anon key),
-- but only the owner account may create, update or delete one.
CREATE POLICY "read_schedules_anon" ON schedules FOR SELECT TO anon          USING (true);
CREATE POLICY "read_schedules_auth" ON schedules FOR SELECT TO authenticated USING (true);
CREATE POLICY "owner_writes_schedules" ON schedules FOR ALL TO authenticated
  USING      (LOWER(auth.jwt() ->> 'email') = 'sodipomayowa7@gmail.com')
  WITH CHECK (LOWER(auth.jwt() ->> 'email') = 'sodipomayowa7@gmail.com');

-- ============================================================
-- Migrations (run once on existing databases)
-- ============================================================

-- Service history: readable by everyone (the public pages show shift counts),
-- writable only by the owner. Safe to re-run.
ALTER TABLE service_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "read_history_anon"    ON service_history;
DROP POLICY IF EXISTS "read_history_auth"    ON service_history;
DROP POLICY IF EXISTS "owner_writes_history" ON service_history;

CREATE POLICY "read_history_anon" ON service_history FOR SELECT TO anon          USING (true);
CREATE POLICY "read_history_auth" ON service_history FOR SELECT TO authenticated USING (true);
CREATE POLICY "owner_writes_history" ON service_history FOR ALL TO authenticated
  USING      (LOWER(auth.jwt() ->> 'email') = 'sodipomayowa7@gmail.com')
  WITH CHECK (LOWER(auth.jwt() ->> 'email') = 'sodipomayowa7@gmail.com');

ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS inactive_periods JSONB NOT NULL DEFAULT '[]';

-- Gender is nullable so existing members stay valid until one is set on the
-- Roster page. The scheduler treats a missing gender as "no preference".
ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS gender TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'volunteers_gender_check'
  ) THEN
    ALTER TABLE volunteers
      ADD CONSTRAINT volunteers_gender_check
      CHECK (gender IN ('male', 'female'));
  END IF;
END $$;

-- Lock schedule writes to the owner account. Safe to re-run.
-- Without this, any signed-in user can write schedules straight through the
-- API — the UI check alone is not a security boundary.
DROP POLICY IF EXISTS "allow_all_schedules"     ON schedules;
DROP POLICY IF EXISTS "allow_auth_schedules"    ON schedules;
DROP POLICY IF EXISTS "read_schedules_anon"     ON schedules;
DROP POLICY IF EXISTS "read_schedules_auth"     ON schedules;
DROP POLICY IF EXISTS "owner_writes_schedules"  ON schedules;

CREATE POLICY "read_schedules_anon" ON schedules FOR SELECT TO anon          USING (true);
CREATE POLICY "read_schedules_auth" ON schedules FOR SELECT TO authenticated USING (true);
CREATE POLICY "owner_writes_schedules" ON schedules FOR ALL TO authenticated
  USING      (LOWER(auth.jwt() ->> 'email') = 'sodipomayowa7@gmail.com')
  WITH CHECK (LOWER(auth.jwt() ->> 'email') = 'sodipomayowa7@gmail.com');
