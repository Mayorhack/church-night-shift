import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chips, Empty, PageTitle } from "@/components/crew/bits";
import { useCrew } from "@/contexts/CrewContext";
import { balanceCsv, downloadText } from "@/lib/crew/export";
import { VIEW_LABEL } from "@/lib/crew/format";
import { buildBalance, type BalanceView } from "@/lib/crew/planner";
import { cn } from "@/lib/utils";

export default function BalancePage() {
  const { services, units, members, today, year } = useCrew();
  const [view, setView] = useState<BalanceView>("total");
  const balances = useMemo(
    () => buildBalance(services, units, members, today),
    [services, units, members, today],
  );
  const shown = balances.filter((b) => b.view === view && b.entries.length > 0);
  const night = view !== "morning";

  if (services.length === 0) {
    return (
      <div className="space-y-5">
        <PageTitle title={`Balance ${year}`} />
        <Empty title={`${year} has not been planned yet`} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageTitle
        title={`Balance ${year}`}
        action={
          <Button
            variant="outline"
            className="h-11"
            onClick={() => downloadText(balanceCsv(balances), `crew-balance-${year}.csv`)}
          >
            <Download className="h-4 w-4" />
            CSV
          </Button>
        }
      />
      <Chips<BalanceView>
        label="Shift"
        value={view}
        onChange={setView}
        options={(["total", "overnight", "morning"] as const).map((v) => ({
          value: v,
          label: VIEW_LABEL[v],
        }))}
      />
      <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <span className="flex items-center gap-2">
          <span className={cn("h-3 w-3 rounded-full", night ? "bg-primary" : "bg-dawn-strong")} />
          Served
        </span>
        <span className="flex items-center gap-2">
          <span className={cn("h-3 w-3 rounded-full", night ? "bg-primary/35" : "bg-dawn")} />
          Upcoming
        </span>
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        {shown.map((b) => {
          const most = Math.max(1, ...b.entries.map((e) => e.total));
          return (
            <section key={b.unit.id} className="rounded-2xl border bg-card p-4">
              <h2 className="flex items-baseline justify-between gap-3 font-extrabold">
                {b.unit.label}
                {view !== "morning" && (
                  <span
                    className={cn(
                      "text-sm font-semibold",
                      b.spread <= 1 ? "text-success" : "text-dawn-strong",
                    )}
                  >
                    {b.spread <= 1 ? "Equal" : `${b.spread} shifts apart`}
                  </span>
                )}
              </h2>
              <ul className="mt-3 space-y-3">
                {b.entries.map((e) => (
                  <li key={e.member.id} className="text-sm">
                    <div className="flex justify-between gap-3">
                      <span className="min-w-0 truncate font-semibold">{e.member.name}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {e.missed > 0 && (
                          <span className="mr-2 font-semibold text-destructive">{e.missed} missed</span>
                        )}
                        {e.served} served, <span className="font-bold text-foreground">{e.total} total</span>
                      </span>
                    </div>
                    {view === "total" && (
                      <p className="text-muted-foreground">
                        {e.overnight} overnight, {e.total - e.overnight} morning
                      </p>
                    )}
                    <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                      <div
                        className={night ? "bg-primary" : "bg-dawn-strong"}
                        style={{ width: `${(e.served / most) * 100}%` }}
                      />
                      <div
                        className={night ? "bg-primary/35" : "bg-dawn"}
                        style={{ width: `${(e.upcoming / most) * 100}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      <p className="text-sm text-muted-foreground">
        {view === "morning"
          ? "Mornings are uneven on purpose: people with fewer overnights do more of them, so totals come out equal. "
          : view === "total"
            ? "People who only do overnights are left out of “Equal”, because they can't take mornings. If someone who only does mornings is still behind, they are already serving about every other week, or there aren't enough mornings to go round. "
            : ""}
        Missed shifts don't count. “Equal” compares people who are on the team all year and serve in
        one unit only.
      </p>
    </div>
  );
}
