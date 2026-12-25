import { ChevronDown } from "lucide-react";
import { holder, operators, POSITIONS, positionsFor, SESSIONS } from "@/lib/crew/duties";
import type { Service } from "@/lib/crew/types";
import { cn } from "@/lib/utils";

const summary =
  "flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden";

/** Every position in every session, folded away until someone asks. */
export function Rotation({
  service,
  unitId,
  names,
  highlightId,
}: Readonly<{
  service: Service;
  unitId: string;
  names: Map<string, { name: string }>;
  highlightId?: string;
}>) {
  const ops = operators(service, unitId);
  if (ops.length === 0) return null;
  return (
    <details className="group">
      <summary className={summary}>
        Positions in each session
        <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <ol className="space-y-3 pb-1 pt-1">
        {SESSIONS.map((session, i) => (
          <li key={session}>
            <p className="font-extrabold">
              {i + 1}. {session}
            </p>
            <dl className="mt-1 space-y-1">
              {POSITIONS.map((p, k) => {
                const id = holder(ops, i, k)?.memberId;
                return (
                  <div key={p.label} className="flex gap-3">
                    <dt className="w-24 shrink-0 text-muted-foreground">{p.label}</dt>
                    <dd className="min-w-0 break-words font-semibold">
                      <span
                        className={cn(id === highlightId && "rounded bg-primary px-1.5 text-white")}
                      >
                        {(id && names.get(id)?.name) ?? "Former member"}
                      </span>
                    </dd>
                  </div>
                );
              })}
            </dl>
          </li>
        ))}
      </ol>
    </details>
  );
}

/** One person's own order through the service. */
export function MyPositions({
  service,
  unitId,
  memberId,
}: Readonly<{ service: Service; unitId: string; memberId: string }>) {
  const ops = operators(service, unitId);
  if (!ops.some((c) => c.memberId === memberId)) return null;
  const mine = positionsFor(ops, memberId);
  return (
    <ol className="space-y-2">
      {SESSIONS.map((session, i) => (
        <li key={session}>
          <p className="text-sm">
            {i + 1}. {session}
          </p>
          {mine[i].length === 0 && <p className="font-bold">Rest</p>}
          {mine[i].map((label) => {
            const detail = POSITIONS.find((p) => p.label === label)?.detail;
            return (
              <p key={label} className="font-bold">
                {label}
                {detail && <span className="block text-sm font-normal">{detail}</span>}
              </p>
            );
          })}
        </li>
      ))}
    </ol>
  );
}

export { summary as foldSummary };
