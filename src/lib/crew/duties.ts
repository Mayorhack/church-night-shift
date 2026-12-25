import { isShiftOff } from "./planner";
import type { Service, Shift, Slot, Unit } from "./types";

/** Where the morning operators work. Order matters: it is the way they rotate. */
export const POSITIONS = [
  { label: "Left wing", detail: "Drummers, bass guitar" },
  { label: "Right wing", detail: "Piano, lead guitar, sax" },
  { label: "House", detail: "" },
  { label: "Console", detail: "" },
] as const;

export const SESSIONS = ["Opening", "Praise and worship", "Sermon", "Offering praise"] as const;

export const CABLES_LABEL: Record<Shift, string> = {
  overnight: "Setup cable lead",
  morning: "Setdown cable lead",
};

export const crewOf = (s: Service, unitId: string, shift: Shift) =>
  s.crew.filter((c) => c.unitId === unitId && c.shift === shift);

export const cableLead = (s: Service, unitId: string, shift: Shift): Slot | undefined =>
  shift === "morning" && s.setdownOff
    ? undefined
    : crewOf(s, unitId, shift).find((c) => c.cableLead);

/** The operators in starting order: the first starts on the first position. */
export const operators = (s: Service, unitId: string): Slot[] =>
  crewOf(s, unitId, "morning")
    .filter((c) => c.position !== null)
    .sort((a, b) => a.position! - b.position!);

/**
 * Who holds a position in a session. Everyone moves one position along after
 * each session. With fewer than four operators someone covers two positions;
 * with more, someone sits a session out.
 */
export function holder(ops: Slot[], session: number, position: number): Slot | undefined {
  if (ops.length === 0) return undefined;
  const size = Math.max(ops.length, POSITIONS.length);
  return ops[((position - session + size) % size) % ops.length];
}

/** One person's positions, session by session. */
export function positionsFor(ops: Slot[], memberId: string): string[][] {
  return SESSIONS.map((_, session) =>
    POSITIONS.filter((_, p) => holder(ops, session, p)?.memberId === memberId).map((p) => p.label),
  );
}

const tieBreak = (text: string) => {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 33) ^ text.charCodeAt(i)) >>> 0;
  return h;
};

/**
 * Makes sure every service from today on has its cable leads and starting
 * positions. Choices already made are kept; gaps go to whoever has had that
 * job least this year. Services in the past are left as they were.
 */
export function assignDuties(input: Service[], units: Pick<Unit, "id" | "active" | "hasPositions">[], today: string): Service[] {
  const services = structuredClone(input).sort((a, b) => a.date.localeCompare(b.date));
  for (const unit of units.filter((u) => u.active && u.hasPositions)) {
    const led = new Map<string, number>();
    const started = new Map<string, number>();
    const count = (map: Map<string, number>, key: string) =>
      map.set(key, (map.get(key) ?? 0) + 1);

    // Count the whole year first, so a gap in March knows about June.
    for (const s of services) {
      for (const shift of ["overnight", "morning"] as const) {
        const lead = cableLead(s, unit.id, shift);
        if (lead) count(led, shift + lead.memberId);
      }
      for (const c of operators(s, unit.id)) count(started, `${c.position}${c.memberId}`);
    }

    for (const s of services) {
      if (s.date < today) continue;
      for (const shift of ["overnight", "morning"] as const) {
        if (isShiftOff(s, shift) || (shift === "morning" && s.setdownOff)) continue;
        const crew = crewOf(s, unit.id, shift);
        const [first, ...extra] = crew.filter((c) => c.cableLead);
        for (const c of extra) c.cableLead = false;
        if (first || crew.length === 0) continue;
        const total = (id: string) =>
          (led.get(`overnight${id}`) ?? 0) + (led.get(`morning${id}`) ?? 0);
        const [next] = [...crew].sort(
          (a, b) =>
            (led.get(shift + a.memberId) ?? 0) - (led.get(shift + b.memberId) ?? 0) ||
            total(a.memberId) - total(b.memberId) ||
            tieBreak(s.date + a.memberId) - tieBreak(s.date + b.memberId),
        );
        next.cableLead = true;
        count(led, shift + next.memberId);
      }

      const crew = crewOf(s, unit.id, "morning");
      const free = new Set(crew.map((_, i) => i));
      for (const c of crew) {
        if (c.position !== null && !free.delete(c.position)) c.position = null;
      }
      for (const position of free) {
        const [next] = crew
          .filter((c) => c.position === null)
          .sort(
            (a, b) =>
              (started.get(position + a.memberId) ?? 0) -
                (started.get(position + b.memberId) ?? 0) ||
              tieBreak(s.date + position + a.memberId) - tieBreak(s.date + position + b.memberId),
          );
        next.position = position;
        count(started, position + next.memberId);
      }
    }
  }
  return services;
}
