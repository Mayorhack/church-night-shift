import { expect } from "vitest";
import { buildBalance, buildYear, canServe, isShiftOff, type BalanceView } from "@/lib/crew/planner";
import type { Member, Service, Shift, Unit } from "@/lib/crew/types";

export const TODAY = "2026-12-25";
let n = 0;
export const id = () => `s${n++}`;

export const size = (oMin: number, oMax: number, mMin: number, mMax: number) => ({
  overnight: { min: oMin, max: oMax },
  morning: { min: mMin, max: mMax },
});
export const unit = (uid: string, regular: ReturnType<typeof size>, crossover = regular): Unit => ({
  id: uid,
  label: uid,
  active: true,
  hasPositions: uid === "sound",
  crew: { regular, crossover },
});
export const member = (mid: string, over: Partial<Member> = {}): Member => ({
  id: mid,
  name: mid,
  gender: null,
  shifts: ["overnight", "morning"],
  unitIds: ["sound"],
  joinedOn: "2026-01-01",
  active: true,
  timeOff: [],
  ...over,
});
export const people = (count: number, over: (i: number) => Partial<Member> = () => ({})) =>
  Array.from({ length: count }, (_, i) => member(`p${i}`, over(i)));

export const sound = unit("sound", size(5, 6, 2, 2));
export const year = () => buildYear("2027-01-01", id);

export function spread(s: Service[], units: Unit[], m: Member[], view: BalanceView, today = TODAY) {
  return Math.max(
    ...buildBalance(s, units, m, today).filter((b) => b.view === view).map((b) => b.spread),
  );
}
export function longestRun(services: Service[], m: Member, shift: Shift) {
  let run = 0;
  let max = 0;
  for (const s of services) {
    run = s.crew.some((c) => c.memberId === m.id && c.shift === shift) ? run + 1 : 0;
    max = Math.max(max, run);
  }
  return max;
}
export function expectValid(services: Service[], members: Member[]) {
  for (const s of services) {
    const ids = s.crew.map((c) => c.memberId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of s.crew) {
      expect(isShiftOff(s, c.shift)).toBe(false);
      expect(canServe(members.find((m) => m.id === c.memberId)!, c.unitId, c.shift, s.date)).toBe(true);
    }
  }
}
