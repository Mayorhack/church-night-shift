import { CircleCheck, Lock, TriangleAlert } from "lucide-react";
import { cableLead } from "@/lib/crew/duties";
import { isShiftOff } from "@/lib/crew/planner";
import { fmt, SETDOWN_LABEL, setdownCrew, SHIFT_TASK, shiftDate, serviceDay } from "@/lib/crew/format";
import { SHIFTS, type Service, type Shift } from "@/lib/crew/types";
import { cn } from "@/lib/utils";
import { CableTag } from "./bits";
import { Rotation } from "./Duties";

/** One service at a glance: the date, then who is on each shift. */
export function ServiceCard({
  service,
  units,
  names,
  unitFilter = "all",
  highlightId,
  isNext,
  past,
  problem,
  onOpen,
}: Readonly<{
  service: Service;
  units: { id: string; label: string; hasPositions: boolean }[];
  names: Map<string, { name: string }>;
  unitFilter?: string;
  highlightId?: string;
  isNext?: boolean;
  past?: boolean;
  problem?: boolean;
  onOpen?: () => void;
}>) {
  const shown = units.filter((u) => unitFilter === "all" || u.id === unitFilter);
  // With a single unit its name would only repeat on every card.
  const showUnits =
    shown.filter((u) => service.crew.some((c) => c.unitId === u.id)).length > 1;
  const crewOf = (unitId: string, shift: Shift) =>
    service.crew
      .filter((c) => c.unitId === unitId && c.shift === shift)
      .map((c) => ({ id: c.memberId, name: names.get(c.memberId)?.name ?? "Former member" }))
      .sort((x, y) => x.name.localeCompare(y.name));

  const body = (
    <>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {(isNext || service.kind === "crossover") && (
            <p className="text-sm font-extrabold text-primary">
              {[isNext && "Next service", service.kind === "crossover" && "Crossover service"]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          <p className="text-lg font-extrabold leading-tight">{fmt(serviceDay(service), "EEEE, MMMM d")}</p>
        </div>
        {/* Only admins can open a card, and only they need its status. */}
        {onOpen && (
          <div className="flex shrink-0 flex-col items-end gap-1 text-xs font-bold">
            {service.locked && (
              <span className="flex items-center gap-1"><Lock className="h-3.5 w-3.5" />Locked</span>
            )}
            {service.attendanceConfirmed && (
              <span className="flex items-center gap-1 text-success">
                <CircleCheck className="h-3.5 w-3.5" />Attendance done
              </span>
            )}
            {problem && (
              <span className="flex items-center gap-1 text-destructive">
                <TriangleAlert className="h-3.5 w-3.5" />Has a gap
              </span>
            )}
          </div>
        )}
      </div>
      {SHIFTS.map((shift) => (
        <div key={shift} className="overflow-hidden rounded-xl border">
          <p
            className={cn(
              "flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 text-sm font-extrabold",
              shift === "overnight" ? "bg-night text-white" : "bg-dawn text-night",
            )}
          >
            {SHIFT_TASK[shift]}
            <span className="font-semibold">
              {fmt(shiftDate(service.date, shift), "EEE, MMM d")}
              {shift === "overnight" ? ", night" : ", morning"}
            </span>
          </p>
          <div className="space-y-2 bg-card px-3 py-2.5 text-sm">
            {isShiftOff(service, shift) ? (
              <p className="text-muted-foreground">
                Not needed this time. {shift === "overnight" ? "No setup." : "No operation."}
              </p>
            ) : (
              shown.map((u) => {
                const crew = crewOf(u.id, shift);
                if (crew.length === 0) return null;
                const cables = u.hasPositions && cableLead(service, u.id, shift);
                return (
                  <div key={u.id} className="flex gap-3 border-t pt-2 first:border-t-0 first:pt-0">
                    {showUnits && (
                      <span className="w-20 shrink-0 text-muted-foreground">{u.label}</span>
                    )}
                    <span className="min-w-0 flex-1 space-y-1 font-semibold">
                      {crew.map((c) => (
                        <span key={c.id} className="block break-words">
                          <span
                            className={cn(
                              c.id === highlightId && "rounded bg-primary px-1.5 font-bold text-white",
                            )}
                          >
                            {c.name}
                          </span>
                          {cables && cables.memberId === c.id && <CableTag />}
                        </span>
                      ))}
                      {!onOpen && u.hasPositions && shift === "morning" && (
                        <Rotation
                          service={service}
                          unitId={u.id}
                          names={names}
                          highlightId={highlightId}
                        />
                      )}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ))}
      <div className="rounded-xl border bg-secondary px-3 py-2.5 text-sm">
        <p className="font-extrabold">{SETDOWN_LABEL}</p>
        <p className="mt-0.5">{setdownCrew(service)}</p>
      </div>
    </>
  );
  const box = cn(
    "flex w-full flex-col gap-3 rounded-2xl border bg-card p-4 text-left",
    isNext && "border-primary ring-1 ring-primary",
    past && "bg-transparent",
  );
  return onOpen ? (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        box,
        "transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      )}
    >
      {body}
    </button>
  ) : (
    <div className={box}>{body}</div>
  );
}
