import { useEffect, useMemo, useRef } from "react";
import { fmt, serviceDay } from "@/lib/crew/format";
import type { Service } from "@/lib/crew/types";
import { cn } from "@/lib/utils";
import { ServiceCard } from "./ServiceCard";

/** The year grouped by month, with a sticky strip to jump between months. */
export function ServiceList({
  services,
  today,
  problemIds,
  onOpen,
  ...card
}: Readonly<{
  services: Service[];
  today: string;
  units: { id: string; label: string; hasPositions: boolean }[];
  names: Map<string, { name: string }>;
  unitFilter?: string;
  highlightId?: string;
  problemIds?: Set<string>;
  onOpen?: (id: string) => void;
}>) {
  const months = useMemo(() => {
    const groups = new Map<string, Service[]>();
    for (const s of services) {
      const key = serviceDay(s).slice(0, 7);
      groups.set(key, [...(groups.get(key) ?? []), s]);
    }
    return [...groups];
  }, [services]);
  const next = services.find((s) => serviceDay(s) >= today);
  const nextId = next?.id;
  const currentMonth = next && serviceDay(next).slice(0, 7);

  const sections = useRef(new Map<string, HTMLElement>());
  const jump = (key: string) =>
    sections.current.get(key)?.scrollIntoView({ behavior: "smooth", block: "start" });

  // Open on the current month, unless that is already at the top.
  const firstMonth = months[0]?.[0];
  useEffect(() => {
    if (currentMonth && currentMonth !== firstMonth)
      sections.current.get(currentMonth)?.scrollIntoView({ block: "start" });
  }, [currentMonth, firstMonth]);

  return (
    <div>
      <nav
        aria-label="Months"
        className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 -mx-4 flex gap-1 overflow-x-auto border-b bg-background px-4 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {months.map(([key]) => (
          <button
            key={key}
            type="button"
            onClick={() => jump(key)}
            className={cn(
              "h-11 min-w-12 shrink-0 rounded-full px-3 text-sm font-bold hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              key === currentMonth && "bg-night-soft text-primary",
            )}
          >
            {fmt(`${key}-01`, "MMM")}
          </button>
        ))}
      </nav>
      {months.map(([key, list]) => (
        <section
          key={key}
          ref={(el) => {
            if (el) sections.current.set(key, el);
            else sections.current.delete(key);
          }}
          className="scroll-mt-28 pt-5"
        >
          <h2 className="mb-3 text-lg font-extrabold">{fmt(`${key}-01`, "MMMM")}</h2>
          <div className="grid gap-3 lg:grid-cols-2">
            {list.map((s) => (
              <ServiceCard
                key={s.id}
                service={s}
                isNext={s.id === nextId}
                past={serviceDay(s) < today}
                problem={problemIds?.has(s.id)}
                onOpen={onOpen && (() => onOpen(s.id))}
                {...card}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
