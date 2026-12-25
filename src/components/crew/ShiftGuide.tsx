import { ShiftTag } from "./bits";

/** Explains the parts of a service to someone seeing the schedule for the first time. */
export function ShiftGuide() {
  return (
    <dl className="space-y-3 rounded-2xl border bg-card p-4 text-sm">
      <div className="flex items-start gap-3">
        <dt className="w-24 shrink-0"><ShiftTag shift="overnight" /></dt>
        <dd className="pt-0.5">Set up the night before the service.</dd>
      </div>
      <div className="flex items-start gap-3">
        <dt className="w-24 shrink-0"><ShiftTag shift="morning" /></dt>
        <dd className="pt-0.5">Operate during the service, changing position after each session, then lead setdown.</dd>
      </div>
      <div className="flex items-start gap-3">
        <dt className="w-24 shrink-0">
          <span className="inline-flex rounded-full bg-secondary px-2.5 py-1 text-xs font-bold">
            Setdown
          </span>
        </dt>
        <dd className="pt-0.5">
          After the service. Everyone helps, except those who did the overnight setup.
        </dd>
      </div>
      <div className="flex items-start gap-3">
        <dt className="w-24 shrink-0">
          <span className="inline-flex rounded-full bg-secondary px-2.5 py-1 text-xs font-bold">
            Cable lead
          </span>
        </dt>
        <dd className="pt-0.5">In charge of cable management, at setup and again at setdown.</dd>
      </div>
    </dl>
  );
}
