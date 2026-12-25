import { supabase } from "@/lib/supabase";
import type { Member, Plan, Service, Unit } from "./types";
import { KINDS, SHIFTS } from "./types";

export interface PublicTeam {
  units: Pick<Unit, "id" | "label" | "active" | "hasPositions">[];
  members: Pick<Member, "id" | "name" | "active">[];
}

export interface CrewApi {
  isAdmin(): Promise<boolean>;
  loadTeam(): Promise<{ units: Unit[]; members: Member[] }>;
  /** Only what visitors are allowed to see. */
  loadPublicTeam(): Promise<PublicTeam>;
  loadYears(): Promise<number[]>;
  loadPlan(year: number, isPublic?: boolean): Promise<Plan | null>;
  /** Saves the given services and leaves the rest of the year alone. */
  savePlan(
    year: number,
    version: number,
    services: Service[],
    removedIds: string[],
  ): Promise<void>;
  confirmAttendance(serviceId: string, absentIds: string[]): Promise<void>;
  saveMember(member: Member): Promise<void>;
  saveUnit(unit: Unit): Promise<void>;
}

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

const SERVICE_COLUMNS =
  "id, service_date, kind, overnight_off, morning_off, setdown_off, locked, attendance_confirmed";

const live: CrewApi = {
  async isAdmin() {
    return check(await supabase.rpc("crew_is_admin")) === true;
  },

  async loadTeam() {
    const [units, members] = await Promise.all([
      supabase
        .from("crew_units")
        .select("id, label, active, has_positions, crew_requirements(kind, shift, crew_min, crew_max)")
        .order("created_at"),
      supabase
        .from("crew_members")
        .select(
          "id, name, gender, shifts, joined_on, active, crew_member_units(unit_id), crew_time_off(starts_on, ends_on)",
        )
        .order("name"),
    ]);
    return {
      units: check(units).map((u) => ({
        id: u.id,
        label: u.label,
        active: u.active,
        hasPositions: u.has_positions,
        crew: Object.fromEntries(
          KINDS.map((kind) => [
            kind,
            Object.fromEntries(
              SHIFTS.map((shift) => {
                const r = u.crew_requirements.find(
                  (x) => x.kind === kind && x.shift === shift,
                );
                return [shift, { min: r?.crew_min ?? 0, max: r?.crew_max ?? 0 }];
              }),
            ),
          ]),
        ) as Unit["crew"],
      })),
      members: check(members).map((m) => ({
        id: m.id,
        name: m.name,
        gender: m.gender,
        shifts: m.shifts,
        joinedOn: m.joined_on,
        active: m.active,
        unitIds: m.crew_member_units.map((x) => x.unit_id),
        timeOff: m.crew_time_off
          .map((t) => ({ from: t.starts_on, to: t.ends_on }))
          .sort((a, b) => a.from.localeCompare(b.from)),
      })),
    };
  },

  async loadPublicTeam() {
    const [units, members] = await Promise.all([
      supabase.from("crew_units").select("id, label, active, has_positions").order("created_at"),
      supabase.from("crew_members").select("id, name, active").order("name"),
    ]);
    return {
      units: check(units).map(({ has_positions, ...u }) => ({ ...u, hasPositions: has_positions })),
      members: check(members),
    };
  },

  async loadYears() {
    const rows = check(await supabase.from("crew_plans").select("year").order("year"));
    return rows.map((r) => r.year);
  },

  async loadPlan(year, isPublic = false) {
    const crewColumns = isPublic
      ? "member_id, unit_id, shift, cable_lead, desk_position"
      : "member_id, unit_id, shift, cable_lead, desk_position, attended";
    // Read the version first: if a save lands in between, ours is then too old
    // and the next save is refused instead of overwriting it.
    const plan = check(
      await supabase.from("crew_plans").select("version").eq("year", year).maybeSingle(),
    );
    if (!plan) return null;
    const rows = check(
      await supabase
        .from("crew_services")
        .select(`${SERVICE_COLUMNS}, crew_assignments(${crewColumns})`)
        .eq("plan_year", year)
        .order("service_date"),
    ) as unknown as {
      id: string;
      service_date: string;
      kind: Service["kind"];
      overnight_off: boolean;
      morning_off: boolean;
      setdown_off: boolean;
      locked: boolean;
      attendance_confirmed: boolean;
      crew_assignments: {
        member_id: string;
        unit_id: string;
        shift: "overnight" | "morning";
        attended?: boolean;
        cable_lead: boolean;
        desk_position: number | null;
      }[];
    }[];
    return {
      year,
      version: plan.version,
      services: rows.map((s) => ({
        id: s.id,
        date: s.service_date,
        kind: s.kind,
        overnightOff: s.overnight_off,
        morningOff: s.morning_off,
        setdownOff: s.setdown_off,
        locked: s.locked,
        attendanceConfirmed: s.attendance_confirmed,
        crew: s.crew_assignments.map((c) => ({
          memberId: c.member_id,
          unitId: c.unit_id,
          shift: c.shift,
          attended: c.attended ?? true,
          cableLead: c.cable_lead,
          position: c.desk_position,
        })),
      })),
    };
  },

  async savePlan(year, version, services, removedIds) {
    check(
      await supabase.rpc("crew_save_plan", {
        p_year: year,
        p_expected_version: version,
        p_services: services,
        p_removed: removedIds,
      }),
    );
  },

  async confirmAttendance(serviceId, absentIds) {
    check(
      await supabase.rpc("crew_confirm_attendance", {
        p_service: serviceId,
        p_absent: absentIds,
      }),
    );
  },

  async saveMember(member) {
    check(await supabase.rpc("crew_save_member", { p: member }));
  },

  async saveUnit(unit) {
    check(await supabase.rpc("crew_save_unit", { p: unit }));
  },
};

/** `npm run demo` only. Always false in a production build. */
export const IS_DEMO =
  import.meta.env.DEV && import.meta.env.VITE_DEMO === "1";

/** Loads the demo on first use, so it is never part of a real build. */
const demo = () =>
  new Proxy({} as CrewApi, {
    get:
      (_target, name) =>
      async (...args: unknown[]) => {
        const { demoApi } = await import("./demo");
        return (demoApi[name as keyof CrewApi] as (...a: unknown[]) => unknown)(...args);
      },
  });

export const api: CrewApi = IS_DEMO ? demo() : live;
