import { useMemo, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCrew, type Proposal } from "@/contexts/CrewContext";
import { buildBalance, diffPlans, findProblems, type Balance } from "@/lib/crew/planner";
import { fmt, plural, SHIFT_LABEL, serviceDay, VIEW_LABEL } from "@/lib/crew/format";
import type { Slot } from "@/lib/crew/types";
import { cn } from "@/lib/utils";
import { Panel, ShiftTag } from "./bits";

const FIRST = 8;

/** Shows who would move, and saves only when the admin agrees. */
export function PreviewPanel({
  proposal,
  onClose,
}: Readonly<{ proposal: Proposal | null; onClose: () => void }>) {
  return proposal ? <Preview proposal={proposal} onClose={onClose} /> : null;
}

function Preview({
  proposal,
  onClose,
}: Readonly<{ proposal: Proposal; onClose: () => void }>) {
  const { services, today, saveServices } = useCrew();
  const [showAll, setShowAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const { units, members } = proposal;

  const { changes, balances, problems } = useMemo(
    () => ({
      changes: diffPlans(services, proposal.services),
      balances: buildBalance(proposal.services, units, members, today).filter(
        (b) => b.entries.length > 0,
      ),
      problems: findProblems(proposal.services, units, members, today),
    }),
    [services, proposal, units, members, today],
  );

  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "Former member";
  const unitName = (id: string) => units.find((u) => u.id === id)?.label ?? "";
  const people = (slots: Slot[]) =>
    slots.map((s) => (
      <span key={s.memberId} className="block">
        {name(s.memberId)}
        <span className="text-muted-foreground"> · {unitName(s.unitId)}</span>
      </span>
    ));
  const moves = changes.reduce((n, c) => n + Math.max(c.added.length, c.removed.length), 0);
  const oneUnit = units.filter((u) => u.active).length === 1;
  const label = (b: Balance) =>
    oneUnit ? VIEW_LABEL[b.view] : `${b.unit.label} ${VIEW_LABEL[b.view].toLowerCase()}`;
  const uneven = balances.filter((b) => b.spread > 1);

  const save = async () => {
    setSaving(true);
    await saveServices(proposal.services, "Plan saved");
    onClose();
  };

  return (
    <Panel
      open
      onClose={onClose}
      title={proposal.title}
      subtitle={
        changes.length === 0
          ? "Nobody has to move."
          : `${plural(moves, "crew change")} across ${plural(changes.length, "service")}. Nothing is saved yet.`
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save plan"}
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        {proposal.cancelNote && (
          <p className="rounded-xl bg-secondary px-4 py-3 text-sm">{proposal.cancelNote}</p>
        )}

        {problems.length > 0 && (
          <div className="rounded-xl bg-dawn-soft px-4 py-3 text-sm text-dawn-strong">
            <p className="flex items-center gap-2 font-bold">
              <TriangleAlert className="h-4 w-4 shrink-0" />
              {plural(problems.length, "gap")} left to sort out
            </p>
            <ul className="mt-1.5 space-y-0.5">
              {problems.slice(0, 4).map((p, i) => (
                <li key={i}>
                  {fmt(serviceDay(p.service))}, {p.unit.label} {SHIFT_LABEL[p.shift].toLowerCase()}:{" "}
                  {p.type === "short"
                    ? "not enough people available"
                    : `${name(p.memberId!)} can't serve, but the service is locked`}
                </li>
              ))}
              {problems.length > 4 && <li>and {problems.length - 4} more</li>}
            </ul>
          </div>
        )}

        <section>
          <h3 className="mb-2 text-sm font-bold">Shifts per person this year</h3>
          <ul className="divide-y rounded-xl border bg-card">
            {balances.map((b) => {
              const totals = b.entries.map((e) => e.total);
              const low = Math.min(...totals);
              const high = Math.max(...totals);
              return (
                <li key={b.unit.id + b.view} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <span className={cn("flex-1", b.view === "total" && "font-bold")}>{label(b)}</span>
                  <span className="font-bold tabular-nums">
                    {low === high ? low : `${low} to ${high}`}
                  </span>
                </li>
              );
            })}
          </ul>
          {uneven.length > 0 && (
            <p className="mt-2 text-sm text-muted-foreground">
              Not fully level:{" "}
              {uneven
                .map(label)
                .join(", ")}
              . Time away, locked services or the mix of people can prevent an equal share.
            </p>
          )}
        </section>

        {changes.length > 0 && (
          <section>
            <h3 className="mb-2 text-sm font-bold">What changes</h3>
            <ul className="space-y-2">
              {(showAll ? changes : changes.slice(0, FIRST)).map((c) => (
                <li key={c.service.id} className="rounded-xl border bg-card px-4 py-3 text-sm">
                  <p className="font-bold">{fmt(serviceDay(c.service))}</p>
                  {(["overnight", "morning"] as const).map((shift) => {
                    const added = c.added.filter((s) => s.shift === shift);
                    const removed = c.removed.filter((s) => s.shift === shift);
                    if (!added.length && !removed.length) return null;
                    return (
                      <div key={shift} className="mt-2 flex gap-3">
                        <span className="w-20 shrink-0"><ShiftTag shift={shift} /></span>
                        <div className="min-w-0 space-y-2 pt-0.5">
                          {added.length > 0 && (
                            <p>
                              <span className="block font-bold text-success">In</span>
                              {people(added)}
                            </p>
                          )}
                          {removed.length > 0 && (
                            <p>
                              <span className="block font-bold text-destructive">Out</span>
                              {people(removed)}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </li>
              ))}
            </ul>
            {!showAll && changes.length > FIRST && (
              <Button variant="outline" className="mt-3 h-11 w-full" onClick={() => setShowAll(true)}>
                Show {changes.length - FIRST} more
              </Button>
            )}
          </section>
        )}
      </div>
    </Panel>
  );
}
