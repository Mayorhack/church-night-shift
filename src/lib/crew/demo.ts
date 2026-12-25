import type { CrewApi } from "./api";
import type { Member, Plan, Unit } from "./types";

/** Made-up team kept in this browser, for trying the app without a database. */
const KEY = "crew-demo-2";

interface State {
  units: Unit[];
  members: Member[];
  plans: Plan[];
}

function seed(): State {
  const size = (o: [number, number], m: [number, number]) => ({
    overnight: { min: o[0], max: o[1] },
    morning: { min: m[0], max: m[1] },
  });
  const unit = (id: string, label: string, crew: ReturnType<typeof size>): Unit => ({
    id,
    label,
    active: true,
    hasPositions: id === "sound",
    crew: { regular: crew, crossover: structuredClone(crew) },
  });
  const names = {
    sound: "Ada,Ben,Chidi,Dara,Efe,Femi,Grace,Hana,Ife,James,Kemi,Lola,Musa,Nneka,Obi,Peace",
    light: "Quincy,Ruth,Seun,Tola,Uche,Vera",
    projection: "Wale,Xena,Yemi,Zara,Amara,Bola",
  };
  let i = 0;
  const members = Object.entries(names).flatMap(([unitId, list]) =>
    list.split(",").map(
      (name): Member => ({
        id: `m${i++}`,
        name,
        gender: i % 2 ? "male" : "female",
        shifts:
          i % 5 === 0 ? ["overnight"] : i % 7 === 0 ? ["morning"] : ["overnight", "morning"],
        unitIds: [unitId],
        joinedOn: "2026-01-01",
        active: true,
        timeOff: [],
      }),
    ),
  );
  return {
    units: [
      unit("sound", "Sound", size([5, 6], [4, 4])),
      unit("light", "Light", size([2, 2], [1, 1])),
      unit("projection", "Projection", size([1, 1], [1, 1])),
    ],
    members,
    plans: [],
  };
}

const read = (): State => JSON.parse(localStorage.getItem(KEY) ?? "null") ?? seed();
const update = (change: (s: State) => void) => {
  const s = read();
  change(s);
  localStorage.setItem(KEY, JSON.stringify(s));
};
const upsert = <T extends { id: string }>(list: T[], item: T) => {
  const i = list.findIndex((x) => x.id === item.id);
  if (i < 0) list.push(item);
  else list[i] = item;
};

export const demoApi: CrewApi = {
  isAdmin: async () => true,
  loadTeam: async () => {
    const { units, members } = read();
    return { units, members: members.sort((a, b) => a.name.localeCompare(b.name)) };
  },
  loadPublicTeam: async () => read(),
  loadYears: async () => read().plans.map((p) => p.year).sort(),
  loadPlan: async (year) => read().plans.find((p) => p.year === year) ?? null,
  savePlan: async (year, version, services, removedIds) =>
    update((s) => {
      let plan = s.plans.find((p) => p.year === year);
      if (!plan) s.plans.push((plan = { year, version: 0, services: [] }));
      if (plan.version !== version) throw new Error("plan_changed");
      plan.services = plan.services.filter((x) => !removedIds.includes(x.id));
      for (const x of services) upsert(plan.services, x);
      plan.services.sort((a, b) => a.date.localeCompare(b.date));
      plan.version++;
    }),
  confirmAttendance: async (serviceId, absentIds) =>
    update((s) => {
      for (const plan of s.plans) {
        const service = plan.services.find((x) => x.id === serviceId);
        if (!service) continue;
        service.attendanceConfirmed = true;
        for (const c of service.crew) c.attended = !absentIds.includes(c.memberId);
        plan.version++;
      }
    }),
  saveMember: async (m) => update((s) => upsert(s.members, m)),
  saveUnit: async (u) => update((s) => upsert(s.units, u)),
};
