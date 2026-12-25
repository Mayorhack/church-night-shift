import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, Lock, Plus, RefreshCw, UserX, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { describeError, useCrew } from "@/contexts/CrewContext";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/crew/api";
import { cableLead, CABLES_LABEL, operators, POSITIONS } from "@/lib/crew/duties";
import { buildBalance, canServe, hasStarted, isShiftOff } from "@/lib/crew/planner";
import { fmt, SETDOWN_LABEL, setdownCrew, SHIFT_LABEL, SHIFT_TASK, shiftDate, serviceDay } from "@/lib/crew/format";
import { SHIFTS, type Service, type Shift, type Slot, type Unit } from "@/lib/crew/types";
import { cn } from "@/lib/utils";
import { CableTag, nativeSelect, Panel, ShiftIcon } from "./bits";
import { Rotation } from "./Duties";

interface Picking {
  unit: Unit;
  shift: Shift;
  /** The person being swapped out, or null when adding. */
  replacing: string | null;
}

export function ServicePanel({
  serviceId,
  onClose,
}: Readonly<{ serviceId: string | null; onClose: () => void }>) {
  const { services } = useCrew();
  const service = services.find((s) => s.id === serviceId);
  return service ? (
    <ServiceDetail key={service.id} service={service} onClose={onClose} />
  ) : null;
}

function ServiceDetail({
  service,
  onClose,
}: Readonly<{ service: Service; onClose: () => void }>) {
  const { services, units, members, memberById, today, saveServices, propose, refresh } = useCrew();
  const { isAdmin } = useAuth();
  const [picking, setPicking] = useState<Picking | null>(null);
  const [busy, setBusy] = useState(false);
  const recorded = useMemo(
    () => service.crew.filter((c) => !c.attended).map((c) => c.memberId),
    [service],
  );
  const [absent, setAbsent] = useState(recorded);
  useEffect(() => setAbsent(recorded), [recorded]);

  const started = hasStarted(service, today);
  const oneUnit = units.filter((u) => u.active).length === 1;
  const canEdit = isAdmin && !service.locked && !busy;

  const withChange = (change: Partial<Service>) =>
    services.map((s) => (s.id === service.id ? { ...s, ...change } : s));

  const save = async (change: Partial<Service>, message: string) => {
    setBusy(true);
    await saveServices(withChange(change), message);
    setBusy(false);
  };

  const setNeeded = (shift: Shift, needed: boolean) => {
    propose({
      title: needed
        ? `Bring back ${SHIFT_TASK[shift].toLowerCase()} on ${fmt(serviceDay(service), "MMM d")}`
        : `No ${SHIFT_TASK[shift].toLowerCase()} on ${fmt(serviceDay(service), "MMM d")}`,
      services: withChange(
        shift === "overnight" ? { overnightOff: !needed } : { morningOff: !needed },
      ),
    });
    onClose();
  };

  const setCableLead = (unitId: string, shift: Shift, memberId: string) =>
    save(
      {
        crew: service.crew.map((c) =>
          c.unitId === unitId && c.shift === shift
            ? { ...c, cableLead: c.memberId === memberId }
            : c,
        ),
      },
      `${memberById.get(memberId)?.name} leads cables`,
    );

  /** Puts someone on a starting position; the two people trade places. */
  const setPosition = (unitId: string, position: number, memberId: string) => {
    const ops = operators(service, unitId);
    const from = ops.find((c) => c.memberId === memberId)?.position ?? null;
    return save(
      {
        crew: service.crew.map((c) => {
          if (c.unitId !== unitId || c.shift !== "morning") return c;
          if (c.memberId === memberId) return { ...c, position };
          return c.position === position ? { ...c, position: from } : c;
        }),
      },
      "Positions updated",
    );
  };

  const place = async (memberId: string) => {
    if (!picking) return;
    const { unit, shift, replacing } = picking;
    const crew = service.crew.filter((c) => c.memberId !== replacing);
    // Whoever steps in takes over the duties of the person they replace.
    const old = service.crew.find((c) => c.memberId === replacing);
    crew.push({
      memberId,
      unitId: unit.id,
      shift,
      attended: true,
      cableLead: old?.cableLead ?? false,
      position: old?.position ?? null,
    });
    setPicking(null);
    await save({ crew }, `${memberById.get(memberId)?.name} added`);
  };

  const confirmAttendance = async () => {
    setBusy(true);
    try {
      await api.confirmAttendance(service.id, absent);
      toast.success("Attendance saved");
      const next = withChange({
        attendanceConfirmed: true,
        crew: service.crew.map((c) => ({ ...c, attended: !absent.includes(c.memberId) })),
      });
      await refresh();
      const changed =
        absent.length !== recorded.length || absent.some((id) => !recorded.includes(id));
      if (changed) {
        propose({
          title: "Make up missed shifts",
          cancelNote:
            "Attendance is already saved. This evens out the rest of the year to match.",
          services: next,
        });
      }
      onClose();
    } catch (e) {
      console.error(e);
      toast.error(describeError(e));
      setBusy(false);
    }
  };

  if (picking) {
    return (
      <Picker
        service={service}
        picking={picking}
        onBack={() => setPicking(null)}
        onPick={place}
      />
    );
  }

  return (
    <Panel
      open
      onClose={onClose}
      title={fmt(serviceDay(service), "EEEE, MMMM d")}
      subtitle={
        <>
          {service.kind === "crossover" ? "Crossover service" : "Regular service"}
          {started && " · Already started"}
        </>
      }
      footer={
        started && isAdmin ? (
          <Button onClick={confirmAttendance} disabled={busy}>
            <Check className="h-4 w-4" />
            {service.attendanceConfirmed ? "Update attendance" : "Confirm attendance"}
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        {isAdmin && !started && (
          <label className="flex min-h-14 items-center gap-3 rounded-2xl border bg-card px-4 py-3">
            <Lock className="h-4 w-4 shrink-0" />
            <span className="flex-1 text-sm">
              <span className="block font-bold">Lock this crew</span>
              <span className="text-muted-foreground">
                Rerouting won't change a locked service.
              </span>
            </span>
            <Switch
              checked={service.locked}
              disabled={busy}
              onCheckedChange={(locked) => save({ locked }, locked ? "Locked" : "Unlocked")}
            />
          </label>
        )}

        {started && isAdmin && (
          <p className="text-sm text-muted-foreground">
            Everyone counts as present. Tap anyone who didn't come, then confirm.
          </p>
        )}

        {SHIFTS.map((shift) => {
          const off = isShiftOff(service, shift);
          return (
            <section key={shift} className="overflow-hidden rounded-2xl border bg-card">
              <label
                className={cn(
                  "flex min-h-14 items-center gap-3 px-4 py-3",
                  shift === "overnight" ? "bg-night-soft" : "bg-dawn-soft",
                )}
              >
                <ShiftIcon shift={shift} />
                <span className="flex-1 font-extrabold">
                  {SHIFT_TASK[shift]}
                  <span className="block text-sm font-medium">
                    {fmt(shiftDate(service.date, shift))}
                  </span>
                </span>
                {isAdmin && !started && (
                  <>
                    <span className="text-sm font-semibold">{off ? "Not needed" : "Needed"}</span>
                    <Switch
                      aria-label={`${SHIFT_TASK[shift]} needed`}
                      checked={!off}
                      disabled={!canEdit}
                      onCheckedChange={(needed) => setNeeded(shift, needed)}
                    />
                  </>
                )}
              </label>
              {off ? (
                <p className="px-4 py-4 text-sm text-muted-foreground">
                  {shift === "overnight" ? "No setup this time." : "No service operation this time."}
                </p>
              ) : (
                <div className="divide-y">
                  {units
                    .filter((u) => u.active || service.crew.some((c) => c.unitId === u.id))
                    .map((unit) => {
                      const crew = service.crew.filter(
                        (c) => c.unitId === unit.id && c.shift === shift,
                      );
                      const size = unit.crew[service.kind][shift];
                      if (crew.length === 0 && size.max === 0) return null;
                      return (
                        <div key={unit.id} className="px-4 py-3">
                          <p className="flex items-baseline justify-between text-sm">
                            <span className="font-bold">{oneUnit ? "Crew" : unit.label}</span>
                            <span
                              className={cn(
                                "tabular-nums",
                                crew.length < size.min
                                  ? "font-bold text-destructive"
                                  : "text-muted-foreground",
                              )}
                            >
                              {crew.length} of{" "}
                              {size.min === size.max ? size.max : `${size.min}–${size.max}`}
                            </span>
                          </p>
                          <ul className="mt-1">
                            {crew.map((c) => {
                              const m = memberById.get(c.memberId);
                              const name = m?.name ?? "Former member";
                              const isAbsent = absent.includes(c.memberId);
                              const cannot =
                                !started && (!m || !canServe(m, unit.id, shift, service.date));
                              return (
                                <li key={c.memberId} className="flex min-h-12 items-center gap-1">
                                  <span
                                    className={cn(
                                      "min-w-0 flex-1 break-words py-1",
                                      started && isAbsent && "text-muted-foreground line-through",
                                    )}
                                  >
                                    {name}
                                    {unit.hasPositions &&
                                      cableLead(service, unit.id, shift)?.memberId === c.memberId && (
                                        <CableTag />
                                      )}
                                    {cannot && (
                                      <span className="ml-2 text-sm font-semibold text-destructive">
                                        Not available
                                      </span>
                                    )}
                                  </span>
                                  {started && isAdmin && (
                                    <Button
                                      variant="ghost"
                                      aria-pressed={isAbsent}
                                      className={cn(
                                        "h-11",
                                        isAbsent ? "text-destructive" : "text-success",
                                      )}
                                      onClick={() =>
                                        setAbsent((prev) =>
                                          isAbsent
                                            ? prev.filter((id) => id !== c.memberId)
                                            : [...prev, c.memberId],
                                        )
                                      }
                                    >
                                      {isAbsent ? (
                                        <UserX className="h-4 w-4" />
                                      ) : (
                                        <Check className="h-4 w-4" />
                                      )}
                                      {isAbsent ? "Absent" : "Present"}
                                    </Button>
                                  )}
                                  {canEdit && (
                                    <>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-11 w-11"
                                        aria-label={`Swap ${name}`}
                                        onClick={() =>
                                          setPicking({ unit, shift, replacing: c.memberId })
                                        }
                                      >
                                        <RefreshCw className="h-4 w-4" />
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-11 w-11"
                                        aria-label={`Remove ${name}`}
                                        onClick={() =>
                                          save(
                                            {
                                              crew: service.crew.filter(
                                                (x) => x.memberId !== c.memberId,
                                              ),
                                            },
                                            `${name} removed`,
                                          )
                                        }
                                      >
                                        <X className="h-4 w-4" />
                                      </Button>
                                    </>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                          {crew.length === 0 && (
                            <p className="py-2 text-sm text-muted-foreground">No one yet</p>
                          )}
                          {unit.hasPositions && crew.length > 0 && (
                            <div className="space-y-3 border-t py-3">
                              {!(shift === "morning" && service.setdownOff) && (
                                <DutySelect
                                  label={CABLES_LABEL[shift]}
                                  value={cableLead(service, unit.id, shift)?.memberId}
                                  crew={crew}
                                  disabled={!canEdit}
                                  onChange={(id) => setCableLead(unit.id, shift, id)}
                                />
                              )}
                              {shift === "morning" && operators(service, unit.id).length > 0 && (
                                <>
                                  <p className="text-sm font-bold">Where each person starts</p>
                                  {operators(service, unit.id).map((c, i) => (
                                    <DutySelect
                                      key={i}
                                      label={POSITIONS[i]?.label ?? "Starts resting"}
                                      hint={POSITIONS[i]?.detail}
                                      value={c.memberId}
                                      crew={crew}
                                      disabled={!canEdit}
                                      onChange={(id) => setPosition(unit.id, i, id)}
                                    />
                                  ))}
                                  <Rotation service={service} unitId={unit.id} names={memberById} />
                                </>
                              )}
                            </div>
                          )}
                          {canEdit && crew.length < size.max && (
                            <Button
                              variant="outline"
                              className="mt-1 h-11 w-full border-dashed"
                              onClick={() => setPicking({ unit, shift, replacing: null })}
                            >
                              <Plus className="h-4 w-4" />
                              {oneUnit ? "Add someone" : `Add to ${unit.label}`}
                            </Button>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}
            </section>
          );
        })}

        <section className="rounded-2xl border bg-secondary px-4 py-3">
          <label className="flex min-h-11 items-center gap-3">
            <span className="flex-1 font-extrabold">{SETDOWN_LABEL}</span>
            {isAdmin && !started && (
              <>
                <span className="text-sm font-semibold">
                  {service.setdownOff ? "Not needed" : "Needed"}
                </span>
                <Switch
                  aria-label={`${SETDOWN_LABEL} needed`}
                  checked={!service.setdownOff}
                  disabled={!canEdit}
                  onCheckedChange={(needed) =>
                    save(
                      { setdownOff: !needed },
                      needed ? "Setdown is back on" : "No setdown. The crews stay the same.",
                    )
                  }
                />
              </>
            )}
          </label>
          <p className="text-sm">{setdownCrew(service)}</p>
        </section>

        {isAdmin && !started && !service.locked && (
          <p className="text-sm text-muted-foreground">
            Changed the crew by hand? Lock the service so a later reroute keeps your changes.
          </p>
        )}
      </div>
    </Panel>
  );
}

function DutySelect({
  label,
  hint,
  value,
  crew,
  disabled,
  onChange,
}: Readonly<{
  label: string;
  hint?: string;
  value: string | undefined;
  crew: Slot[];
  disabled: boolean;
  onChange: (memberId: string) => void;
}>) {
  const { memberById } = useCrew();
  return (
    <label className="flex items-center gap-3 text-sm">
      <span className="w-32 shrink-0">
        {label}
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
      <select
        className={cn(nativeSelect, "h-11 min-w-0 flex-1 disabled:opacity-70")}
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {!value && <option value="">Not set</option>}
        {crew.map((c) => (
          <option key={c.memberId} value={c.memberId}>
            {memberById.get(c.memberId)?.name ?? "Former member"}
          </option>
        ))}
      </select>
    </label>
  );
}

function Picker({
  service,
  picking,
  onBack,
  onPick,
}: Readonly<{
  service: Service;
  picking: Picking;
  onBack: () => void;
  onPick: (memberId: string) => void;
}>) {
  const { services, units, members, memberById, today } = useCrew();
  const { unit, shift, replacing } = picking;
  const index = services.findIndex((s) => s.id === service.id);
  const worksIn = (i: number, id: string) =>
    services[i]?.crew.some((c) => c.memberId === id && c.shift === shift) ?? false;
  const balance = buildBalance(services, units, members, today).find(
    (b) =>
      b.unit.id === unit.id && b.view === (shift === "overnight" ? "overnight" : "total"),
  );
  const candidates = (balance?.entries ?? [])
    .filter(
      (e) =>
        canServe(e.member, unit.id, shift, service.date) &&
        !service.crew.some((c) => c.memberId === e.member.id),
    )
    .map((e) => ({
      ...e,
      close: worksIn(index - 1, e.member.id) || worksIn(index + 1, e.member.id),
    }))
    .sort((a, b) => Number(a.close) - Number(b.close) || a.total - b.total);

  return (
    <Panel
      open
      onClose={onBack}
      title={
        replacing
          ? `Swap ${memberById.get(replacing)?.name ?? "this person"}`
          : units.filter((u) => u.active).length === 1
            ? "Add someone"
            : `Add to ${unit.label}`
      }
      subtitle={`${SHIFT_LABEL[shift]}, ${fmt(shiftDate(service.date, shift))}. Best choices first.`}
      footer={
        <Button variant="outline" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>
      }
    >
      {candidates.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Everyone who could do this shift is away or already serving.
        </p>
      ) : (
        <ul className="divide-y rounded-2xl border bg-card">
          {candidates.map((c) => (
            <li key={c.member.id}>
              <button
                type="button"
                onClick={() => onPick(c.member.id)}
                className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left hover:bg-secondary focus-visible:bg-secondary focus-visible:outline-none"
              >
                <span className="flex-1 font-semibold">
                  {c.member.name}
                  {c.close && (
                    <span className="block text-sm font-normal text-dawn-strong">
                      Two services in a row
                    </span>
                  )}
                </span>
                <span className="text-sm text-muted-foreground">{c.total} {shift === "overnight" ? "overnights" : "in total"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
