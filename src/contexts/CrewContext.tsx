import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/crew/api";
import { assignDuties } from "@/lib/crew/duties";
import { defaultYear, todayIso } from "@/lib/crew/format";
import { diffPlans, planYear } from "@/lib/crew/planner";
import type { Member, Plan, Service, Unit } from "@/lib/crew/types";
import { PreviewPanel } from "@/components/crew/PreviewPanel";

export interface Proposal {
  title: string;
  /** What happens if the admin closes the preview without saving. */
  cancelNote?: string;
  services: Service[];
  units: Unit[];
  members: Member[];
}

interface ProposeInput {
  title: string;
  cancelNote?: string;
  mode?: "fresh" | "reroute";
  services?: Service[];
  units?: Unit[];
  members?: Member[];
  /** Shown instead of a preview when nobody has to move. */
  unchangedMessage?: string;
}

interface CrewValue {
  units: Unit[];
  members: Member[];
  memberById: Map<string, Member>;
  plan: Plan | null;
  services: Service[];
  year: number;
  years: number[];
  setYear: (year: number) => void;
  today: string;
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
  /** Saves services directly. Resolves to false if it failed. */
  saveServices: (next: Service[], message: string) => Promise<boolean>;
  /** Replans the year and asks the admin to approve the result. */
  propose: (input: ProposeInput) => void;
}

const CrewContext = createContext<CrewValue | null>(null);
const NONE: never[] = [];

export function describeError(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  if (message.includes("plan_changed"))
    return "Someone else changed the plan. It has been reloaded, so please try again.";
  if (message.includes("not_admin")) return "Only admins can make changes.";
  return "Could not save. Check your connection and try again.";
}

export function CrewProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const client = useQueryClient();
  const [pickedYear, setYear] = useState<number | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const today = todayIso();

  const team = useQuery({ queryKey: ["crew", "team"], queryFn: api.loadTeam });
  const yearsQuery = useQuery({ queryKey: ["crew", "years"], queryFn: api.loadYears });
  const planned = yearsQuery.data ?? NONE;
  const year = pickedYear ?? defaultYear(planned);
  const planQuery = useQuery({
    queryKey: ["crew", "plan", year],
    queryFn: () => api.loadPlan(year),
    enabled: yearsQuery.isSuccess,
  });

  const units = team.data?.units ?? NONE;
  const members = team.data?.members ?? NONE;
  const plan = planQuery.data ?? null;
  const saved = plan?.services ?? NONE;
  // Fills in any duties a saved plan does not have yet.
  const services = useMemo(() => assignDuties(saved, units, today), [saved, units, today]);

  const refresh = useCallback(
    () => client.invalidateQueries({ queryKey: ["crew"] }),
    [client],
  );

  const saveServices = useCallback(
    async (input: Service[], message: string) => {
      const next = assignDuties(input, units, today);
      const old = new Map(saved.map((s) => [s.id, JSON.stringify(s)]));
      const nextIds = new Set(next.map((s) => s.id));
      const changed = next.filter((s) => old.get(s.id) !== JSON.stringify(s));
      const removed = saved.filter((s) => !nextIds.has(s.id)).map((s) => s.id);
      try {
        await api.savePlan(year, plan?.version ?? 0, changed, removed);
        toast.success(message);
        return true;
      } catch (e) {
        console.error(e);
        toast.error(describeError(e));
        return false;
      } finally {
        await refresh();
      }
    },
    [saved, units, today, year, plan, refresh],
  );

  const propose = useCallback(
    (input: ProposeInput) => {
      const base = input.services ?? services;
      if (base.length === 0) return;
      const nextUnits = input.units ?? units;
      const nextMembers = input.members ?? members;
      const next = planYear(base, nextUnits, nextMembers, today, input.mode ?? "reroute");
      if (
        input.unchangedMessage &&
        base === services &&
        diffPlans(services, next).length === 0
      ) {
        toast.success(input.unchangedMessage);
        return;
      }
      setProposal({
        title: input.title,
        cancelNote: input.cancelNote,
        services: next,
        units: nextUnits,
        members: nextMembers,
      });
    },
    [services, units, members, today],
  );

  const value = useMemo<CrewValue>(() => {
    const thisYear = Number(today.slice(0, 4));
    return {
      units,
      members,
      memberById: new Map(members.map((m) => [m.id, m])),
      plan,
      services,
      year,
      years: [...new Set([...planned, thisYear, thisYear + 1])].sort(),
      setYear,
      today,
      loading: team.isPending || yearsQuery.isPending || planQuery.isPending,
      error: team.error ?? yearsQuery.error ?? planQuery.error,
      refresh,
      saveServices,
      propose,
    };
  }, [units, members, plan, services, year, planned, today, refresh, saveServices, propose,
      team.isPending, team.error, yearsQuery.isPending, yearsQuery.error,
      planQuery.isPending, planQuery.error]);

  return (
    <CrewContext.Provider value={value}>
      {children}
      <PreviewPanel proposal={proposal} onClose={() => setProposal(null)} />
    </CrewContext.Provider>
  );
}

export function useCrew(): CrewValue {
  const value = useContext(CrewContext);
  if (!value) throw new Error("useCrew must be used inside CrewProvider");
  return value;
}
