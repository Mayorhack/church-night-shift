import { Button } from "@/components/ui/button";
import { CableTag, Empty, Loading, nativeSelect, PageTitle, ShiftTag } from "@/components/crew/bits";
import { foldSummary, MyPositions } from "@/components/crew/Duties";
import { ShiftGuide } from "@/components/crew/ShiftGuide";
import { usePublicCrew } from "@/hooks/use-public-crew";
import { fmt, plural, SHIFT_TASK, shiftDate } from "@/lib/crew/format";

export default function PublicMyShifts() {
  const { data, isPending, isError, refetch, names, today, myId, setMyId } = usePublicCrew();
  if (isPending) return <Loading />;
  if (isError)
    return (
      <Empty title="The schedule could not be loaded">
        <Button className="mt-2 h-11" onClick={() => refetch()}>Try again</Button>
      </Empty>
    );

  const shifts = data.services.flatMap((s) => {
    const slot = s.crew.find((c) => c.memberId === myId);
    if (!slot) return [];
    // The day this person turns up, which for a morning is the day after.
    const date = shiftDate(s.date, slot.shift);
    return date >= today
      ? [{ ...slot, date, crossover: s.kind === "crossover", service: s }]
      : [];
  });
  const [next, ...later] = shifts;
  const manyUnits = data.units.filter((u) => u.active).length > 1;
  const leadsCables = (s: (typeof shifts)[number]) =>
    s.cableLead && !(s.shift === "morning" && s.service.setdownOff);
  const together = next
    ? next.service.crew.filter(
        (c) => c.shift === next.shift && c.unitId === next.unitId && c.memberId !== myId,
      )
    : [];
  const unit = (id: string) => data.units.find((u) => u.id === id)?.label ?? "";

  return (
    <div className="mx-auto max-w-lg space-y-5">
      <PageTitle title="My shifts" />
      <ShiftGuide />
      <label className="block space-y-2 text-sm font-bold">
        Your name
        <select className={nativeSelect} value={myId} onChange={(e) => setMyId(e.target.value)}>
          <option value="">Choose your name</option>
          {data.members
            .filter((m) => m.active)
            .map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
        </select>
      </label>

      {data.services.length === 0 ? (
        <Empty title="No schedule yet">Check back soon.</Empty>
      ) : !myId ? (
        <Empty title="Choose your name to see when you serve">
          This phone will remember it for next time.
        </Empty>
      ) : !next ? (
        <Empty title="You have no upcoming shifts" />
      ) : (
        <>
          <section
            className={
              next.shift === "overnight"
                ? "rounded-3xl bg-night p-6 text-white"
                : "rounded-3xl bg-dawn p-6 text-night"
            }
          >
            <p className="font-bold">You're next on</p>
            <p className="mt-1 text-3xl font-black leading-tight">{fmt(next.date, "EEEE, MMMM d")}</p>
            <p className="mt-2 font-bold">
              {SHIFT_TASK[next.shift]}
              {manyUnits && `, ${unit(next.unitId)}`}
              {next.crossover && " · Crossover service"}
            </p>
            {next.shift === "morning" && !next.service.setdownOff && (
              <p className="mt-1 font-bold">You also lead setdown after the service</p>
            )}
            {leadsCables(next) && (
              <p className="mt-1 font-bold">
                You lead cable management at {next.shift === "overnight" ? "setup" : "setdown"}
              </p>
            )}
            {next.shift === "morning" && next.position !== null && (
              <div className="mt-4">
                <p className="mb-2 text-lg font-extrabold">Your positions</p>
                <MyPositions service={next.service} unitId={next.unitId} memberId={myId} />
              </div>
            )}
            {together.length > 0 && (
              <div className="mt-4">
                <p className="text-sm">Serving with</p>
                <ul className="mt-1 space-y-0.5 font-bold">
                  {together.map((c) => (
                    <li key={c.memberId}>
                      {names.get(c.memberId)?.name ?? "Former member"}
                      {leadsCables({ ...next, ...c }) && <CableTag />}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
          {later.length > 0 && (
            <section>
              <h2 className="mb-3 text-lg font-extrabold">
                Then {plural(later.length, "more shift")}
              </h2>
              <ul className="divide-y rounded-2xl border bg-card">
                {later.map((s) => (
                  <li key={s.service.id} className="px-4 py-2">
                    <div className="flex min-h-10 items-center gap-3">
                    <span className="flex-1 font-bold">
                      {fmt(s.date)}
                      {s.crossover && (
                        <span className="block text-sm font-semibold text-primary">Crossover service</span>
                      )}
                      {leadsCables(s) && (
                        <CableTag />
                      )}
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <ShiftTag shift={s.shift}>{SHIFT_TASK[s.shift]}</ShiftTag>
                      {manyUnits && (
                        <span className="text-sm text-muted-foreground">{unit(s.unitId)}</span>
                      )}
                    </span>
                    </div>
                    {s.shift === "morning" && s.position !== null && (
                      <details className="group">
                        <summary className={foldSummary}>Your positions</summary>
                        <div className="pb-2">
                          <MyPositions service={s.service} unitId={s.unitId} memberId={myId} />
                        </div>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm text-muted-foreground">
                Dates can change, so check again before you serve.
              </p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
