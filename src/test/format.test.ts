import { describe, expect, it } from "vitest";
import { serviceDay, shiftDate } from "@/lib/crew/format";

describe("service dates", () => {
  it("puts setup on Saturday night for a Sunday service", () => {
    const service = { date: "2027-01-02", kind: "regular" as const };
    expect(serviceDay(service)).toBe("2027-01-03");
    expect(shiftDate(service.date, "overnight")).toBe("2027-01-02");
    expect(shiftDate(service.date, "morning")).toBe("2027-01-03");
  });
  it("keeps crossover on Dec 31", () => {
    expect(serviceDay({ date: "2027-12-31", kind: "crossover" })).toBe("2027-12-31");
  });
});
