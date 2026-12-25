import { addDays, addWeeks, format, parseISO } from "date-fns";
import type { Gender, Member, Service, Shift, Slot, Unit } from "./types";
import { SHIFTS } from "./types";
import { assignDuties } from "./duties";

const iso = (d: Date) => format(d, "yyyy-MM-dd");
const EPS = 1e-9;
/** How far behind, in shifts, someone must be to serve the week after, or before, their other shift. */
const NEAR_COST = { after: 0.5, before: 0.2 };

/** Only separates people who are otherwise level. */
const TIE_BREAK_GENDER: Record<Shift, Gender> = {
  overnight: "male",
  morning: "female",
};

export const isShiftOff = (s: Service, shift: Shift) =>
  shift === "overnight" ? s.overnightOff : s.morningOff;

export const hasStarted = (s: Pick<Service, "date">, today: string) =>
  s.date <= today;

/** Frozen services are never changed automatically. */
export const isFrozen = (s: Service, today: string) =>
  s.locked || hasStarted(s, today);

/** A service runs from its date into the following morning. */
export function isAway(m: Member, date: string): boolean {
  if (m.timeOff.length === 0) return false;
  const next = iso(addDays(parseISO(date), 1));
  return m.timeOff.some((t) => t.from <= next && t.to >= date);
}

export function canServe(
  m: Member,
  unitId: string,
  shift: Shift,
  date: string,
): boolean {
  return (
    m.active &&
    m.unitIds.includes(unitId) &&
    m.shifts.includes(shift) &&
    m.joinedOn <= date &&
    !isAway(m, date)
  );
}

/** Weekly services from the first date to year end, plus crossover on Dec 31. */
export function buildYear(
  firstDate: string,
  newId: () => string = () => crypto.randomUUID(),
): Service[] {
  const crossover = `${firstDate.slice(0, 4)}-12-31`;
  const dates: string[] = [];
  for (let w = 0; ; w++) {
    const date = iso(addWeeks(parseISO(firstDate), w));
    if (date >= crossover) break;
    dates.push(date);
  }
  return [...dates, crossover].map((date) => ({
    id: newId(),
    date,
    kind: date === crossover ? "crossover" : "regular",
    overnightOff: false,
    morningOff: false,
    setdownOff: false,
    locked: false,
    attendanceConfirmed: false,
    crew: [],
  }));
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  }
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}

/**
 * How much of the year each person was on the team for. Joining in July earns
 * half a share rather than half a year of catching up. Time off does not
 * reduce the share: it is made up in the weeks the person is around.
 */
function yearShare(m: Member, services: Service[]): number {
  if (services.length === 0) return 1;
  return services.filter((s) => s.date >= m.joinedOn).length / services.length;
}

/**
 * Plans every service that is not frozen.
 *
 * "reroute" keeps the current plan and moves only what it must: it takes out
 * anyone who can no longer serve, fills the gaps, then evens out the year.
 * Overnights are shared equally first. Mornings then even out everyone's total,
 * so people who only do mornings take more of them than people who also do
 * overnights.
 *
 * People move to dates after the change; earlier dates are only touched when
 * the year cannot be levelled without them.
 * "fresh" throws away the unfrozen services first.
 */
export function planYear(
  current: Service[],
  units: Unit[],
  members: Member[],
  today: string,
  mode: "fresh" | "reroute",
): Service[] {
  const services = structuredClone(current).sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const activeUnits = units.filter((u) => u.active);
  const memberById = new Map(members.map((m) => [m.id, m]));
  const share = new Map(members.map((m) => [m.id, yearShare(m, services)]));

  /** The first service that lost someone; nothing before it should move. */
  let firstChange = -1;
  for (const [i, s] of services.entries()) {
    if (isFrozen(s, today)) continue;
    const before = s.crew.length;
    if (mode === "fresh") {
      s.crew = [];
      continue;
    }
    const taken = new Map<string, number>();
    s.crew = s.crew.filter((slot) => {
      const m = memberById.get(slot.memberId);
      const unit = activeUnits.find((u) => u.id === slot.unitId);
      if (!m || !unit || isShiftOff(s, slot.shift)) return false;
      if (!canServe(m, slot.unitId, slot.shift, s.date)) return false;
      const key = `${slot.unitId}:${slot.shift}`;
      const n = taken.get(key) ?? 0;
      if (n >= unit.crew[s.kind][slot.shift].max) return false;
      taken.set(key, n + 1);
      return true;
    });
    if (firstChange < 0 && s.crew.length < before) firstChange = i;
  }

  for (const shift of SHIFTS) {
    const worked = new Map<string, Set<number>>(
      members.map((m) => [m.id, new Set<number>()]),
    );
    const counts = new Map<string, number>(members.map((m) => [m.id, 0]));
    services.forEach((s, i) => {
      for (const slot of s.crew) {
        if (slot.shift !== shift || !worked.has(slot.memberId)) continue;
        worked.get(slot.memberId)!.add(i);
        if (slot.attended)
          counts.set(slot.memberId, counts.get(slot.memberId)! + 1);
      }
    });

    /** Overnights each person already has when the mornings are shared out. */
    const before = new Map<string, number>(members.map((m) => [m.id, 0]));
    if (shift === "morning") {
      for (const s of services) {
        for (const c of s.crew) {
          if (c.shift !== "overnight" || !c.attended || !before.has(c.memberId))
            continue;
          before.set(c.memberId, before.get(c.memberId)! + 1);
          counts.set(c.memberId, counts.get(c.memberId)! + 1);
        }
      }
    }

    /** Totals in the plan as it was, to tell new gaps from ones already there. */
    const original = new Map<string, number>(members.map((m) => [m.id, 0]));
    for (const s of current) {
      for (const c of s.crew) {
        if (!c.attended || !original.has(c.memberId)) continue;
        if (c.shift === shift || shift === "morning")
          original.set(c.memberId, original.get(c.memberId)! + 1);
      }
    }

    const add = (i: number, unitId: string, id: string) => {
      services[i].crew.push({
        memberId: id,
        unitId,
        shift,
        attended: true,
        cableLead: false,
        position: null,
      });
      worked.get(id)!.add(i);
      counts.set(id, counts.get(id)! + 1);
    };
    const drop = (i: number, id: string) => {
      services[i].crew = services[i].crew.filter((c) => c.memberId !== id);
      worked.get(id)!.delete(i);
      counts.set(id, counts.get(id)! - 1);
    };
    /** Services either side of this one that the person also works. */
    const neighbours = (id: string, i: number) => {
      const w = worked.get(id)!;
      return Number(w.has(i - 1)) + Number(w.has(i + 1));
    };
    /** Consecutive services the person would work if given service i. */
    const runLength = (id: string, i: number) => {
      const w = worked.get(id)!;
      let n = 1;
      for (let k = i - 1; w.has(k); k--) n++;
      for (let k = i + 1; w.has(k); k++) n++;
      return n;
    };

    const poolOf = (unit: Unit) =>
      members.filter(
        (m) =>
          m.active && m.shifts.includes(shift) && m.unitIds.includes(unit.id),
      );
    /**
     * The total a full-year person should reach. Someone whose overnights
     * already pass it gets no mornings, and the others share what is left.
     */
    const levelFor = (pool: Member[], slots: number) => {
      const ratio = (m: Member) => before.get(m.id)! / share.get(m.id)!;
      let level = 0;
      let shares = 0;
      let done = 0;
      for (const m of pool
        .filter((p) => share.get(p.id)! > 0)
        .sort((a, b) => ratio(a) - ratio(b))) {
        if (shares > 0 && ratio(m) >= level) break;
        shares += share.get(m.id)!;
        done += before.get(m.id)!;
        level = (slots + done) / shares;
      }
      return level;
    };
    const deviation = (pool: Member[], slots: number) => {
      const level = levelFor(pool, slots);
      return (id: string) => counts.get(id)! - level * share.get(id)!;
    };
    /** Like deviation, but compares with where the person should be by service i. */
    const pace = (pool: Member[], slots: number) => {
      const level = levelFor(pool, slots);
      const joined = new Map(
        pool.map((m) => [
          m.id,
          services.filter((s) => s.date < m.joinedOn).length,
        ]),
      );
      return (id: string, i: number) => {
        const target = Math.max(0, level * share.get(id)! - before.get(id)!);
        const skipped = joined.get(id)!;
        const progress = (i + 1 - skipped) / (services.length - skipped);
        return counts.get(id)! - before.get(id)! - target * progress;
      };
    };

    // ── Fill ────────────────────────────────────────────────────────────────
    const deviationFor = new Map<string, (id: string, i: number) => number>(
      activeUnits.map((unit) => {
        const slots = services.reduce((n, s) => {
          if (isShiftOff(s, shift)) return n;
          return n + unit.crew[s.kind][shift].max;
        }, 0);
        const pool = poolOf(unit);
        // A new plan fills the year in order; a reroute fills gaps in a full year.
        return [
          unit.id,
          mode === "fresh" ? pace(pool, slots) : deviation(pool, slots),
        ];
      }),
    );

    services.forEach((s, i) => {
      if (isFrozen(s, today) || isShiftOff(s, shift)) return;
      for (const unit of activeUnits) {
        const size = unit.crew[s.kind][shift];
        const dev = deviationFor.get(unit.id)!;
        const filled = () =>
          s.crew.filter((c) => c.unitId === unit.id && c.shift === shift)
            .length;
        const other = (id: string) => s.crew.find((c) => c.memberId === id);
        /** The other shift in the week before or after also costs rest. */
        const otherShiftIn = (k: number, id: string) =>
          Number(
            services[k]?.crew.some(
              (c) => c.memberId === id && c.shift !== shift,
            ) ?? false,
          );
        const near = new Map(
          members.map((m) => [
            m.id,
            otherShiftIn(i - 1, m.id) * NEAR_COST.after +
              otherShiftIn(i + 1, m.id) * NEAR_COST.before,
          ]),
        );
        const rank = (a: Member, b: Member) => {
          const gap =
            dev(a.id, i) + near.get(a.id)! - dev(b.id, i) - near.get(b.id)!;
          if (Math.abs(gap) > EPS) return gap;
          const preferred = TIE_BREAK_GENDER[shift];
          return (
            Number(b.gender === preferred) - Number(a.gender === preferred) ||
            hash(s.date + a.id) - hash(s.date + b.id)
          );
        };
        const eligible = poolOf(unit).filter((m) =>
          canServe(m, unit.id, shift, s.date),
        );

        /** True while an extra overnight person still leaves a full morning crew. */
        const morningCanSpare = (id: string) =>
          isShiftOff(s, "morning") ||
          activeUnits.every((u) => {
            const need = u.crew[s.kind].morning.min;
            const have = members.filter(
              (m) =>
                m.id !== id &&
                other(m.id)?.shift !== "overnight" &&
                canServe(m, u.id, "morning", s.date),
            ).length;
            return have >= need;
          });

        // Rested people can fill the crew to its maximum.
        for (const m of eligible
          .filter((m) => !other(m.id) && neighbours(m.id, i) === 0)
          .sort(rank)) {
          if (filled() >= size.max) break;
          if (
            shift === "overnight" &&
            filled() >= size.min &&
            !morningCanSpare(m.id)
          )
            continue;
          add(i, unit.id, m.id);
        }
        // Back-to-back weeks are only used to reach the minimum.
        for (const m of eligible
          .filter((m) => !other(m.id))
          .sort(
            (a, b) =>
              runLength(a.id, i) - runLength(b.id, i) || rank(a, b),
          )) {
          if (filled() >= size.min) break;
          add(i, unit.id, m.id);
        }
        // Still short overnight: borrow from the morning crew, which is
        // refilled when the morning shift is planned next.
        if (shift === "overnight") {
          for (const m of eligible
            .filter((m) => other(m.id)?.shift === "morning")
            .sort(rank)) {
            if (filled() >= size.min) break;
            s.crew = s.crew.filter((c) => c.memberId !== m.id);
            add(i, unit.id, m.id);
          }
        }
      }
    });

    // ── Even out ────────────────────────────────────────────────────────────
    for (const unit of activeUnits) {
      const pool = poolOf(unit);
      const slots = pool.reduce(
        (n, m) => n + counts.get(m.id)! - before.get(m.id)!,
        0,
      );
      const dev = deviation(pool, slots);
      /** Which services each person could work, looked up many times below. */
      const able = new Map(
        pool.map((m) => [
          m.id,
          services.map((s) => canServe(m, unit.id, shift, s.date)),
        ]),
      );
      const usualGap = Math.max(
        2,
        Math.floor((services.length * pool.length) / Math.max(1, slots)),
      );

      /** Best service for `to` to take over from `from`, or -1. */
      const findHandover = (
        from: Member,
        to: Member,
        allowBackToBack: boolean,
        earliest: number,
      ): number => {
        let best = -1;
        let bestGap = -1;
        // When an earlier date has to change, stay close to what caused it.
        const backwards = earliest < firstChange;
        for (const i of [...worked.get(from.id)!].sort((a, b) =>
          backwards ? b - a : a - b,
        )) {
          const s = services[i];
          if (i < earliest || isFrozen(s, today)) continue;
          if (backwards && i >= firstChange) continue;
          if (
            !s.crew.some(
              (c) => c.memberId === from.id && c.unitId === unit.id,
            ) ||
            s.crew.some((c) => c.memberId === to.id) ||
            !able.get(to.id)![i]
          )
            continue;
          const extra = neighbours(to.id, i) - neighbours(from.id, i);
          if (extra > 0 && !(allowBackToBack && runLength(to.id, i) <= 2))
            continue;
          // First service that still leaves the person a normal break.
          let gap = usualGap;
          for (const k of worked.get(to.id)!)
            gap = Math.min(gap, Math.abs(k - i));
          if (gap > bestGap) {
            best = i;
            bestGap = gap;
          }
        }
        return best;
      };
      const handOver = (i: number, from: Member, to: Member) => {
        drop(i, from.id);
        add(i, unit.id, to.id);
      };

      /** Who can be reached from each person, kept until the plan changes. */
      const routes = new Map<string, Map<Member, Member>>();
      const routesFrom = (from: Member, earliest: number) => {
        const key = `${from.id}:${earliest}`;
        const known = routes.get(key);
        if (known) return known;
        const cameFrom = new Map<Member, Member>();
        const queue = [from];
        while (queue.length > 0) {
          const person = queue.shift()!;
          for (const next of pool) {
            if (next === from || cameFrom.has(next)) continue;
            if (findHandover(person, next, false, earliest) < 0) continue;
            cameFrom.set(next, person);
            queue.push(next);
          }
        }
        routes.set(key, cameFrom);
        return cameFrom;
      };

      /**
       * Moves one shift from `from` to `to`, through as few people in between
       * as possible. Everyone in between ends with the same number of shifts.
       */
      const passAlong = (from: Member, to: Member, earliest: number) => {
        const cameFrom = routesFrom(from, earliest);
        if (!cameFrom.has(to)) return false;
        const path = [to];
        while (path[0] !== from) path.unshift(cameFrom.get(path[0])!);

        // Each step can affect the next one's rest weeks, so check again.
        const done: [number, Member, Member][] = [];
        for (let k = 1; k < path.length; k++) {
          const i = findHandover(path[k - 1], path[k], false, earliest);
          if (i < 0) {
            for (const [at, x, y] of done.reverse()) handOver(at, y, x);
            return false;
          }
          handOver(i, path[k - 1], path[k]);
          done.push([i, path[k - 1], path[k]]);
        }
        return true;
      };

      /**
       * For when everyone who could help is already serving every other week:
       * someone in between gives a service to `to` first, which frees them to
       * take one from `from`.
       */
      const exchange = (
        from: Member,
        to: Member,
        allowBackToBack: boolean,
        earliest: number,
      ) => {
        for (const via of pool) {
          if (via === from || via === to) continue;
          for (const i of [...worked.get(via.id)!]) {
            const s = services[i];
            if (
              i < earliest ||
              isFrozen(s, today) ||
              !able.get(to.id)![i] ||
              s.crew.some((c) => c.memberId === to.id) ||
              !s.crew.some(
                (c) => c.memberId === via.id && c.unitId === unit.id,
              )
            )
              continue;
            const run = runLength(to.id, i);
            if (run > (allowBackToBack ? 2 : 1)) continue;
            handOver(i, via, to);
            const k = findHandover(from, via, allowBackToBack, earliest);
            if (k >= 0) {
              handOver(k, from, via);
              return true;
            }
            handOver(i, to, via);
          }
        }
        return false;
      };

      const level = levelFor(pool, slots);
      const gapBefore = (a: Member, b: Member) =>
        original.get(a.id)! -
        original.get(b.id)! -
        level * (share.get(a.id)! - share.get(b.id)!);

      const improve = (): boolean => {
        const pairs = pool
          .flatMap((a) =>
            pool.map((b) => ({ a, b, gap: dev(a.id) - dev(b.id) })),
          )
          .filter((p) => p.gap > 1 + EPS)
          .sort((x, y) => y.gap - x.gap);
        if (pairs.length === 0) return false;
        routes.clear();
        // Dates before the change only move to fix a gap the change made.
        const steps: [number, typeof pairs][] =
          firstChange > 0
            ? [
                [firstChange, pairs],
                [0, pairs.filter((p) => p.gap > gapBefore(p.a, p.b) + EPS)],
              ]
            : [[0, pairs]];

        for (const [earliest, uneven] of steps) {
          for (const { a, b } of uneven) {
            if (passAlong(a, b, earliest)) return true;
          }
        }
        // Equal serving comes first, so accept two weeks running (never three).
        for (const [earliest, uneven] of steps) {
          for (const { a, b } of uneven) {
            const i = findHandover(a, b, true, earliest);
            if (i >= 0) {
              handOver(i, a, b);
              return true;
            }
          }
        }
        for (const allowBackToBack of [false, true]) {
          for (const [earliest, uneven] of steps) {
            for (const { a, b } of uneven) {
              if (exchange(a, b, allowBackToBack, earliest)) return true;
            }
          }
        }
        return false;
      };
      // Every step narrows the gap between two people, so this always ends.
      while (improve());
    }
  }

  // Same people in a different order is not a change.
  const changed = new Set(diffPlans(current, services).map((c) => c.service.id));
  const byId = new Map(current.map((s) => [s.id, s]));
  return assignDuties(
    services.map((s) => (changed.has(s.id) ? s : (byId.get(s.id) ?? s))),
    units,
    today,
  );
}

export interface ServiceChange {
  service: Service;
  added: Slot[];
  removed: Slot[];
}

export function diffPlans(before: Service[], after: Service[]): ServiceChange[] {
  const old = new Map(before.map((s) => [s.id, s]));
  const key = (c: Slot) => `${c.memberId}:${c.unitId}:${c.shift}`;
  return after.flatMap((service) => {
    const was = old.get(service.id)?.crew ?? [];
    const wasKeys = new Set(was.map(key));
    const nowKeys = new Set(service.crew.map(key));
    const added = service.crew.filter((c) => !wasKeys.has(key(c)));
    const removed = was.filter((c) => !nowKeys.has(key(c)));
    return added.length || removed.length ? [{ service, added, removed }] : [];
  });
}

export interface BalanceEntry {
  member: Member;
  /** The part of the total that was, or will be, overnight. */
  overnight: number;
  /** Shifts already worked. No-shows are not included. */
  served: number;
  upcoming: number;
  missed: number;
  total: number;
}

export type BalanceView = "total" | Shift;

export interface Balance {
  unit: Unit;
  view: BalanceView;
  entries: BalanceEntry[];
  /**
   * Busiest minus quietest, among people on the team all year. People who also
   * serve in another unit are left out: they cannot match two averages at once.
   * Overnight-only people are left out of the total, because only extra
   * overnights could raise theirs. Always 0 for mornings, which are uneven on
   * purpose: they are what levels the total.
   */
  spread: number;
}

export function buildBalance(
  services: Service[],
  units: Unit[],
  members: Member[],
  today: string,
): Balance[] {
  return units
    .filter((u) => u.active)
    .flatMap((unit) =>
      (["total", ...SHIFTS] as const).map((view) => {
        const entries = members
          .filter(
            (m) =>
              m.active &&
              m.unitIds.includes(unit.id) &&
              (view === "total" || m.shifts.includes(view)),
          )
          .map((member) => {
            const e = { member, overnight: 0, served: 0, upcoming: 0, missed: 0, total: 0 };
            for (const s of services) {
              const slot = s.crew.find(
                (c) =>
                  c.memberId === member.id &&
                  (view === "total" || c.shift === view),
              );
              if (!slot) continue;
              if (!slot.attended) e.missed++;
              else if (hasStarted(s, today)) e.served++;
              else e.upcoming++;
              if (slot.attended && slot.shift === "overnight") e.overnight++;
            }
            e.total = e.served + e.upcoming;
            return e;
          })
          .sort(
            (a, b) =>
              b.total - a.total || a.member.name.localeCompare(b.member.name),
          );
        const activeIds = new Set(
          units.filter((u) => u.active).map((u) => u.id),
        );
        const fullYear = entries
          .filter(
            (e) =>
              yearShare(e.member, services) === 1 &&
              (view !== "total" || e.member.shifts.includes("morning")) &&
              e.member.unitIds.filter((id) => activeIds.has(id)).length === 1,
          )
          .map((e) => e.total);
        return {
          unit,
          view,
          entries,
          spread: fullYear.length && view !== "morning"
            ? Math.max(...fullYear) - Math.min(...fullYear)
            : 0,
        };
      }),
    );
}

export interface Problem {
  service: Service;
  unit: Unit;
  shift: Shift;
  type: "short" | "unavailable";
  memberId?: string;
}

/** Upcoming crews below minimum, or containing someone who cannot serve. */
export function findProblems(
  services: Service[],
  units: Unit[],
  members: Member[],
  today: string,
): Problem[] {
  const byId = new Map(members.map((m) => [m.id, m]));
  const problems: Problem[] = [];
  for (const service of services) {
    if (hasStarted(service, today)) continue;
    for (const unit of units.filter((u) => u.active)) {
      for (const shift of SHIFTS) {
        if (isShiftOff(service, shift)) continue;
        const crew = service.crew.filter(
          (c) => c.unitId === unit.id && c.shift === shift,
        );
        if (crew.length < unit.crew[service.kind][shift].min)
          problems.push({ service, unit, shift, type: "short" });
        for (const c of crew) {
          const m = byId.get(c.memberId);
          if (!m || !canServe(m, unit.id, shift, service.date))
            problems.push({
              service,
              unit,
              shift,
              type: "unavailable",
              memberId: c.memberId,
            });
        }
      }
    }
  }
  return problems;
}
