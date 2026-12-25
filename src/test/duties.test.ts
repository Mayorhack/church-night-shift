import { describe, expect, it } from "vitest";
import {
  assignDuties, cableLead, crewOf, holder, operators, POSITIONS, positionsFor, SESSIONS,
} from "@/lib/crew/duties";
import { buildBalance, findProblems, planYear } from "@/lib/crew/planner";
import type { Service } from "@/lib/crew/types";
import { TODAY, expectValid, longestRun, people, size, spread, unit, year } from "./planner-helpers";

const sound = unit("sound", size(5, 6, 4, 4));
const team = people(14, (i) => (i === 0 ? { shifts: ["morning"] } : {}));
const plan = planYear(year(), [sound], team, TODAY, "fresh");
const spreadOf = (ids: string[], all: string[]) => {
  const n = all.map((id) => ids.filter((x) => x === id).length);
  return Math.max(...n) - Math.min(...n);
};

describe("a Sound team of 14 with four operators", () => {
  // p0 only does mornings and would need about 38 to match the rest. The limit
  // is about every other week, so p0 is compared with that instead.
  it("fills every crew and is as equal as rest allows", () => {
    expectValid(plan, team);
    expect(findProblems(plan, [sound], team, TODAY)).toEqual([]);
    expect(spread(plan, [sound], team, "overnight")).toBeLessThanOrEqual(1);
    const { entries } = buildBalance(plan, [sound], team, TODAY).find((b) => b.view === "total")!;
    const totals = entries.filter((e) => e.member.id !== "p0").map((e) => e.total);
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(1);
    expect(entries.find((e) => e.member.id === "p0")!.total).toBeGreaterThanOrEqual(26);
    expect(longestRun(plan, team[0], "morning")).toBeLessThanOrEqual(2);
  });

  it("always has one cable lead at setup and one at setdown, shared around", () => {
    for (const shift of ["overnight", "morning"] as const) {
      for (const s of plan)
        expect(crewOf(s, "sound", shift).filter((c) => c.cableLead)).toHaveLength(1);
      const leads = plan.map((s) => cableLead(s, "sound", shift)!.memberId);
      const pool = team.filter((m) => m.shifts.includes(shift)).map((m) => m.id);
      expect(spreadOf(leads, pool)).toBeLessThanOrEqual(2);
    }
  });

  it("takes every operator through every position once", () => {
    for (const s of plan) {
      const ops = operators(s, "sound");
      expect(ops).toHaveLength(4);
      for (const c of ops) {
        const seen = positionsFor(ops, c.memberId);
        expect(seen.every((x) => x.length === 1)).toBe(true);
        expect(new Set(seen.flat()).size).toBe(4);
      }
    }
  });
});

describe("holder", () => {
  it.each([1, 2, 3, 5])("covers every position in every session with %i operators", (n) => {
    const ops = Array.from({ length: n }, (_, i) => ({
      memberId: `p${i}`, unitId: "sound", shift: "morning" as const,
      attended: true, cableLead: false, position: i,
    }));
    SESSIONS.forEach((_, s) => POSITIONS.forEach((_, p) => expect(holder(ops, s, p)).toBeDefined()));
  });
});

describe("assignDuties", () => {
  const edit = (change: (s: Service) => void) => {
    const next = structuredClone(plan);
    change(next[5]);
    return assignDuties(next, [sound], TODAY);
  };

  it("changes nothing when everything is set", () => {
    expect(assignDuties(plan, [sound], TODAY)).toEqual(plan);
  });
  it("replaces a lead who was taken off, and closes the gap in positions", () => {
    const next = edit((s) => {
      s.crew = s.crew.filter((c) => !(c.shift === "morning" && (c.cableLead || c.position === 0)));
    });
    expect(cableLead(next[5], "sound", "morning")).toBeDefined();
    const ops = operators(next[5], "sound");
    expect(ops.map((c) => c.position)).toEqual(ops.map((_, i) => i));
  });
  it("keeps a lead chosen by hand", () => {
    const pick = crewOf(plan[5], "sound", "overnight").find((c) => !c.cableLead)!.memberId;
    const next = edit((s) =>
      crewOf(s, "sound", "overnight").forEach((c) => (c.cableLead = c.memberId === pick)),
    );
    expect(cableLead(next[5], "sound", "overnight")!.memberId).toBe(pick);
  });
  it("needs no setdown cable lead when setdown is off", () => {
    expect(cableLead(edit((s) => (s.setdownOff = true))[5], "sound", "morning")).toBeUndefined();
  });
  it("leaves past services alone", () => {
    const bare = plan.map((s) => ({
      ...s, crew: s.crew.map((c) => ({ ...c, cableLead: false, position: null })),
    }));
    const next = assignDuties(bare, [sound], "2027-03-01");
    expect(next.filter((s) => s.date < "2027-03-01")).toEqual(
      bare.filter((s) => s.date < "2027-03-01"),
    );
    expect(cableLead(next[20], "sound", "overnight")).toBeDefined();
  });
});
