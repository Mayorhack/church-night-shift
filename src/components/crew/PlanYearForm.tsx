import { useState } from "react";
import { addDays, format, parseISO, subDays } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCrew } from "@/contexts/CrewContext";
import { fmt, serviceDay, shiftDate } from "@/lib/crew/format";
import { buildYear, isFrozen } from "@/lib/crew/planner";
import { Field, Panel } from "./bits";

const iso = (d: Date) => format(d, "yyyy-MM-dd");
const nightBefore = (day: string) => iso(subDays(parseISO(day), 1));

/** Asks for the service day; setup is always the night before. */
export function PlanYearForm({ onDone }: Readonly<{ onDone?: () => void }>) {
  const { year, services, today, propose, members, units } = useCrew();
  const kept = services.filter((s) => isFrozen(s, today));
  const replaced = services.filter((s) => !isFrozen(s, today));
  const tomorrow = iso(addDays(parseISO(today), 1));
  const firstNight = tomorrow > `${year}-01-01` ? tomorrow : `${year}-01-01`;
  const min = shiftDate(firstNight, "morning");
  const max = `${year}-12-31`;
  const [date, setDate] = useState(() => {
    const first = replaced.find((s) => s.kind === "regular");
    return first ? serviceDay(first) : "";
  });

  if (max < tomorrow) {
    return <p className="text-sm text-muted-foreground">{year} is over, so there is nothing left to plan.</p>;
  }
  const valid = date >= min && date <= max;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const keptDates = new Set(kept.map((s) => s.date));
    const oldByDate = new Map(replaced.map((s) => [s.date, s]));
    // A date that stays keeps its "not needed" marks.
    const fresh = buildYear(nightBefore(date))
      .filter((s) => !keptDates.has(s.date))
      .map((s) => oldByDate.get(s.date) ?? s);
    propose({
      title: `Your ${year} plan`,
      mode: "fresh",
      services: [...kept, ...fresh].sort((a, b) => a.date.localeCompare(b.date)),
    });
    onDone?.();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field
        label={services.length ? "First service to replan" : `First service of ${year}`}
        hint={
          valid
            ? `Service every ${fmt(date, "EEEE")}, with setup on ${fmt(nightBefore(date), "EEEE")} night. Crossover is on Dec 31.`
            : "The day the service itself happens. Setup is the night before."
        }
      >
        <Input
          type="date"
          aria-label="First service date"
          className="h-12 rounded-xl bg-card"
          value={date}
          min={min}
          max={max}
          onChange={(e) => setDate(e.target.value)}
          required
        />
      </Field>
      <Button
        type="submit"
        className="h-12 w-full"
        disabled={!valid || members.length === 0 || units.length === 0}
      >
        Plan {services.length ? "again" : year}
      </Button>
    </form>
  );
}

export function StartOverPanel({
  open,
  onClose,
}: Readonly<{ open: boolean; onClose: () => void }>) {
  return (
    <Panel
      open={open}
      onClose={onClose}
      title="Plan again from scratch"
      subtitle="Rebuilds every upcoming service. Past and locked services stay as they are. You'll see the result before it's saved."
    >
      <PlanYearForm onDone={onClose} />
    </Panel>
  );
}

