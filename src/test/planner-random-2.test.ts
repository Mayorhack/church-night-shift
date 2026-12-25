import { describe, expect, it } from "vitest";
import { findProblems, planYear } from "@/lib/crew/planner";
import { TODAY, expectValid, people, size, sound, spread, unit, year } from "./planner-helpers";

const SEEDS = [21];

describe("a year of random changes", () => {
  it.each(SEEDS)("stays valid and equal through random changes (seed %i)", (start) => {
    let seed = start;
    const rnd = (k: number) => (seed = (seed * 48271) % 2147483647) % k;
    const light = unit("light", size(2, 2, 1, 1));
    let team = people(26, (i) => ({
      unitIds: i < 16 ? ["sound"] : i < 24 ? ["light"] : ["sound", "light"],
    }));
    let s = planYear(year(), [sound, light], team, TODAY, "fresh");
    for (let step = 0; step < 25; step++) {
      s = structuredClone(s);
      const i = 1 + rnd(51);
      if (step % 3 === 0) s[i].overnightOff = !s[i].overnightOff;
      else if (step % 3 === 1) s[i].morningOff = !s[i].morningOff;
      else {
        const from = s[i].date;
        const to = s[Math.min(52, i + rnd(6))].date;
        const who = `p${rnd(26)}`;
        team = team.map((p) => (p.id === who ? { ...p, timeOff: [...p.timeOff, { from, to }] } : p));
      }
      s = planYear(s, [sound, light], team, TODAY, "reroute");
      expectValid(s, team);
      expect(findProblems(s, [sound, light], team, TODAY)).toEqual([]);
      expect(spread(s, [sound, light], team, "overnight")).toBeLessThanOrEqual(1);
      expect(spread(s, [sound, light], team, "morning")).toBeLessThanOrEqual(1);
    }
  });
});
