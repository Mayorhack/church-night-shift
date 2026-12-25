import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ClipboardCheck, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, PageTitle } from "@/components/crew/bits";
import { PlanYearForm } from "@/components/crew/PlanYearForm";
import { ServiceCard } from "@/components/crew/ServiceCard";
import { ServicePanel } from "@/components/crew/ServicePanel";
import { useAuth } from "@/contexts/AuthContext";
import { useCrew } from "@/contexts/CrewContext";
import { buildBalance, findProblems, hasStarted } from "@/lib/crew/planner";
import { fmt, plural, serviceDay } from "@/lib/crew/format";

export default function HomePage() {
  const { services, units, members, memberById, today, year, propose } = useCrew();
  const { isAdmin } = useAuth();
  const [openId, setOpenId] = useState<string | null>(null);

  const problems = useMemo(
    () => findProblems(services, units, members, today),
    [services, units, members, today],
  );
  const level = useMemo(
    () => buildBalance(services, units, members, today).every((b) => b.spread <= 1),
    [services, units, members, today],
  );
  const upcoming = services.filter((s) => serviceDay(s) >= today);
  const unconfirmed = services.filter((s) => hasStarted(s, today) && !s.attendanceConfirmed);

  if (services.length === 0) {
    return (
      <div className="mx-auto max-w-md space-y-5">
        <PageTitle title={`Plan ${year}`} />
        {isAdmin ? (
          <>
            <p className="text-muted-foreground">
              Everyone starts from zero. The whole year is shared out equally, and you'll see it
              before it's saved.
            </p>
            <div className="rounded-2xl border bg-card p-5">
              <PlanYearForm />
            </div>
            <p className="text-sm text-muted-foreground">
              Planning for {plural(members.filter((m) => m.active).length, "person", "people")} in{" "}
              {plural(units.filter((u) => u.active).length, "unit")}. Check the{" "}
              <Link to="/team" className="font-semibold text-primary underline">team</Link> and{" "}
              <Link to="/units" className="font-semibold text-primary underline">crew sizes</Link>{" "}
              first.
            </p>
          </>
        ) : (
          <Empty title={`${year} has not been planned yet`} />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageTitle title={`${year} at a glance`} />

      {isAdmin && problems.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl bg-dawn-soft p-4 text-dawn-strong sm:flex-row sm:items-center">
          <div className="flex flex-1 gap-3">
            <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-bold">{plural(problems.length, "gap")} in upcoming services</p>
              <p className="text-sm">
                First one is on {fmt(serviceDay(problems[0].service))}. Someone is away, or a crew is short.
              </p>
            </div>
          </div>
          <Button
            className="h-11"
            onClick={() => propose({ title: "Reroute the year" })}
          >
            Reroute
          </Button>
        </div>
      )}

      {isAdmin && unconfirmed.length > 0 && (
        <button
          type="button"
          onClick={() => setOpenId(unconfirmed[0].id)}
          className="flex w-full items-center gap-3 rounded-2xl border bg-card p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ClipboardCheck className="h-5 w-5 shrink-0 text-primary" />
          <span className="flex-1">
            <span className="block font-bold">
              Confirm attendance for {fmt(serviceDay(unconfirmed[0]))}
            </span>
            {unconfirmed.length > 1 && (
              <span className="text-sm text-muted-foreground">
                {unconfirmed.length - 1} more after this
              </span>
            )}
          </span>
          <ArrowRight className="h-5 w-5" />
        </button>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-extrabold">Coming up</h2>
        {upcoming.length === 0 && <Empty title={`No services left in ${year}`} />}
        {upcoming.slice(0, 3).map((s, i) => (
          <ServiceCard
            key={s.id}
            service={s}
            units={units}
            names={memberById}
            isNext={i === 0}
            problem={problems.some((p) => p.service.id === s.id)}
            onOpen={() => setOpenId(s.id)}
          />
        ))}
        <Button asChild variant="outline" className="h-12 w-full">
          <Link to="/schedule">See the whole year</Link>
        </Button>
      </section>

      <Link
        to="/balance"
        className="flex items-center gap-3 rounded-2xl border bg-card p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex-1">
          <span className="block font-bold">
            {level ? "The year is shared equally" : "Some people serve more than others"}
          </span>
          <span className="text-sm text-muted-foreground">
            {level
              ? "Within each unit, full-year totals are at most one shift apart."
              : "See who is ahead and who is behind."}
          </span>
        </span>
        <ArrowRight className="h-5 w-5" />
      </Link>

      <ServicePanel serviceId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
