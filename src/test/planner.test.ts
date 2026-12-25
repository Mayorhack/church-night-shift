import { describe, expect, it } from "vitest";
import { buildBalance, buildYear, diffPlans, findProblems, planYear } from "@/lib/crew/planner";
import { TODAY, expectValid, id, longestRun, people, size, sound, spread, unit, year } from "./planner-helpers";

describe("buildYear", () => {
  it("covers the year and ends with crossover on Dec 31", () => {
    const s = year();
    expect(s[0].date).toBe("2027-01-01");
    expect(s).toHaveLength(53);
    expect(s.at(-1)).toMatchObject({ date: "2027-12-31", kind: "crossover" });
    expect(s.filter((x) => x.kind === "crossover")).toHaveLength(1);
  });
  it("adds crossover when Dec 31 is not a normal service day", () => {
    const s = buildYear("2027-01-03", id);
    expect(s.at(-2)!.date).toBe("2027-12-26");
    expect(s.at(-1)!.date).toBe("2027-12-31");
  });
});

describe("fresh plan", () => {
  it.each([7, 10, 12, 13, 18, 25])("shares a year equally among %i people", (count) => {
    const m = people(count);
    const s = planYear(year(), [sound], m, TODAY, "fresh");
    expectValid(s, m);
    expect(spread(s, [sound], m, "overnight")).toBeLessThanOrEqual(1);
    expect(spread(s, [sound], m, "total")).toBeLessThanOrEqual(1);
    expect(findProblems(s, [sound], m, TODAY)).toEqual([]);
  });
  it("gives everyone a week off between overnights when there are enough people", () => {
    const m = people(14);
    const s = planYear(year(), [sound], m, TODAY, "fresh");
    for (const p of m) expect(longestRun(s, p, "overnight")).toBe(1);
  });
  it("does not let gender skew overnight totals", () => {
    const m = people(14, (i) => ({ gender: i < 7 ? "male" : "female" }));
    const s = planYear(year(), [sound], m, TODAY, "fresh");
    expect(spread(s, [sound], m, "overnight")).toBeLessThanOrEqual(1);
  });
  it("respects each person's chosen shift", () => {
    const m = people(20, (i) => ({
      shifts: i < 8 ? ["overnight"] : i < 12 ? ["morning"] : ["overnight", "morning"],
    }));
    const s = planYear(year(), [sound], m, TODAY, "fresh");
    expectValid(s, m);
    expect(spread(s, [sound], m, "overnight")).toBeLessThanOrEqual(1);
    expect(spread(s, [sound], m, "total")).toBeLessThanOrEqual(1);
  });
  describe("18 people who do both and 10 who only do mornings", () => {
    const team = people(28, (i) => (i < 18 ? {} : { shifts: ["morning"] }));
    const u = unit("sound", size(5, 6, 4, 4));
    const s = planYear(year(), [u], team, TODAY, "fresh");
    const levelled = (plan: typeof s, m = team) => {
      expectValid(plan, m);
      expect(findProblems(plan, [u], m, TODAY)).toEqual([]);
      expect(spread(plan, [u], m, "overnight")).toBeLessThanOrEqual(1);
      expect(spread(plan, [u], m, "total")).toBeLessThanOrEqual(1);
    };
    it("gives everyone the same total", () => {
      levelled(s);
      const total = buildBalance(s, [u], team, TODAY).find((b) => b.view === "total")!;
      for (const e of total.entries) expect([18, 19]).toContain(e.total);
      for (const p of team) expect(longestRun(s, p, "morning")).toBe(1);
    });
    it("seldom puts a morning in the week right after an overnight", () => {
      const tired = s.slice(1).flatMap((x, i) =>
        x.crew.filter(
          (c) =>
            c.shift === "morning" &&
            s[i].crew.some((d) => d.memberId === c.memberId && d.shift === "overnight"),
        ),
      );
      expect(tired.length).toBeLessThanOrEqual(4);
    });
    it("is level among people who do both when two people only do mornings", () => {
      const small = people(14, (i) => (i < 12 ? {} : { shifts: ["morning"] }));
      const plan = planYear(year(), [u], small, TODAY, "fresh");
      expectValid(plan, small);
      expect(findProblems(plan, [u], small, TODAY)).toEqual([]);
      const totals = buildBalance(plan, [u], small, TODAY)
        .find((b) => b.view === "total")!
        .entries.filter((e) => e.member.shifts.length === 2)
        .map((e) => e.total);
      expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(2);
    });
    it("spreads the overnight crew's mornings over the year", () => {
      const both = (from: number, to: number) =>
        s.slice(from, to).flatMap((x) =>
          x.crew.filter((c) => c.shift === "morning" && Number(c.memberId.slice(1)) < 18),
        ).length;
      expect(Math.abs(both(0, 26) - both(27, 53))).toBeLessThanOrEqual(8);
    });
    it("stays level after cancellations and time away", () => {
      const edited = structuredClone(s);
      edited[10].overnightOff = true;
      edited[22].morningOff = true;
      const away = team.map((p) =>
        p.id === "p20" ? { ...p, timeOff: [{ from: "2027-06-01", to: "2027-07-31" }] } : p,
      );
      levelled(planYear(edited, [u], away, TODAY, "reroute"), away);
    });
    it("levels a plan that was saved under the old rule", () => {
      const old = structuredClone(s);
      for (const [i, x] of old.entries()) {
        const nights = new Set(x.crew.filter((c) => c.shift === "overnight").map((c) => c.memberId));
        const free = team.filter((p) => !nights.has(p.id));
        x.crew
          .filter((c) => c.shift === "morning")
          .forEach((c, k) => (c.memberId = free[(i * 4 + k) % free.length].id));
      }
      expect(spread(old, [u], team, "total")).toBeGreaterThan(5);
      levelled(planYear(old, [u], team, TODAY, "reroute"));
    });
  });
  it("uses the crossover crew size on Dec 31", () => {
    const u = unit("sound", size(5, 6, 2, 2), size(8, 8, 3, 3));
    const s = planYear(year(), [u], people(20), TODAY, "fresh").at(-1)!;
    expect(s.crew.filter((c) => c.shift === "overnight")).toHaveLength(8);
    expect(s.crew.filter((c) => c.shift === "morning")).toHaveLength(3);
  });
  it("makes up a long absence elsewhere in the year", () => {
    const m = people(16, (i) =>
      i === 0 ? { timeOff: [{ from: "2027-09-01", to: "2027-12-31" }] } : {},
    );
    const s = planYear(year(), [sound], m, TODAY, "fresh");
    expectValid(s, m);
    expect(spread(s, [sound], m, "overnight")).toBeLessThanOrEqual(1);
    expect(longestRun(s, m[0], "overnight")).toBeLessThanOrEqual(2);
  });
  it("gives a mid-year joiner a proportional share", () => {
    const m = people(14, (i) => (i === 0 ? { joinedOn: "2027-07-02" } : {}));
    const s = planYear(year(), [sound], m, TODAY, "fresh");
    const b = buildBalance(s, [sound], m, TODAY).find((x) => x.view === "overnight")!;
    const joiner = b.entries.find((e) => e.member.id === "p0")!.total;
    const other = b.entries.find((e) => e.member.id === "p1")!.total;
    expect(Math.abs(joiner - other / 2)).toBeLessThanOrEqual(1.5);
  });
});

describe("reroute", () => {
  const m = people(14);
  const base = planYear(year(), [sound], m, TODAY, "fresh");

  it("changes nothing when nothing changed", () => {
    expect(diffPlans(base, planYear(base, [sound], m, TODAY, "reroute"))).toEqual([]);
  });

  it.each(["overnight", "morning"] as const)(
    "clears a %s that is not needed and stays equal",
    (shift) => {
      const edited = structuredClone(base);
      if (shift === "overnight") edited[4].overnightOff = true;
      else edited[4].morningOff = true;
      const s = planYear(edited, [sound], m, TODAY, "reroute");
      expectValid(s, m);
      expect(s[4].crew.some((c) => c.shift === shift)).toBe(false);
      expect(spread(s, [sound], m, "overnight")).toBeLessThanOrEqual(1);
      expect(spread(s, [sound], m, "total")).toBeLessThanOrEqual(1);
      expect(findProblems(s, [sound], m, TODAY)).toEqual([]);
    },
  );

  it("moves nobody when only setdown is cancelled", () => {
    const edited = structuredClone(base);
    edited[9].setdownOff = true;
    const s = planYear(edited, [sound], m, TODAY, "reroute");
    expect(diffPlans(base, s)).toEqual([]);
    expect(s[9].setdownOff).toBe(true);
  });

  it("moves people to later dates, not earlier ones", () => {
    const edited = structuredClone(base);
    edited[9].overnightOff = true;
    const s = planYear(edited, [sound], m, TODAY, "reroute");
    expect(s.slice(0, 9)).toEqual(edited.slice(0, 9));
    expect(spread(s, [sound], m, "overnight")).toBeLessThanOrEqual(1);
  });

  it("moves someone who will be away and stays equal all year", () => {
    const away = m.map((p) =>
      p.id === "p3" ? { ...p, timeOff: [{ from: "2027-03-01", to: "2027-05-15" }] } : p,
    );
    const s = planYear(base, [sound], away, TODAY, "reroute");
    expectValid(s, away);
    expect(spread(s, [sound], away, "overnight")).toBeLessThanOrEqual(1);
    expect(spread(s, [sound], away, "total")).toBeLessThanOrEqual(1);
  });

  it("never touches locked or started services", () => {
    const edited = structuredClone(base);
    edited[20].locked = true;
    edited[25].overnightOff = true;
    const s = planYear(edited, [sound], m, "2027-03-05", "reroute");
    expect(s[20]).toEqual(edited[20]);
    expect(s.slice(0, 10)).toEqual(edited.slice(0, 10));
  });

  it("puts a no-show back in to make up the shift", () => {
    const edited = structuredClone(base);
    const slot = edited[0].crew.find((c) => c.shift === "overnight")!;
    slot.attended = false;
    const s = planYear(edited, [sound], m, "2027-01-02", "reroute");
    expect(spread(s, [sound], m, "overnight", "2027-01-02")).toBeLessThanOrEqual(1);
  });

  it("replaces an archived member", () => {
    const left = m.map((p) => (p.id === "p5" ? { ...p, active: false } : p));
    const s = planYear(base, [sound], left, TODAY, "reroute");
    expect(s.some((x) => x.crew.some((c) => c.memberId === "p5"))).toBe(false);
    expect(findProblems(s, [sound], left, TODAY)).toEqual([]);
  });
});
