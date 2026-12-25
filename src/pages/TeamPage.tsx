import { useMemo, useState } from "react";
import { Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Chips, Empty, PageTitle, ShiftTag } from "@/components/crew/bits";
import { MemberPanel } from "@/components/crew/MemberPanel";
import { useAuth } from "@/contexts/AuthContext";
import { useCrew } from "@/contexts/CrewContext";
import { fmt, plural } from "@/lib/crew/format";
import { SHIFTS, type Member } from "@/lib/crew/types";

export default function TeamPage() {
  const { members, units, services, today } = useCrew();
  const { isAdmin } = useAuth();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [editing, setEditing] = useState<{ member: Member; isNew: boolean } | null>(null);

  const totals = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of services)
      for (const c of s.crew)
        if (c.attended) map.set(c.memberId, (map.get(c.memberId) ?? 0) + 1);
    return map;
  }, [services]);

  const activeUnits = units.filter((u) => u.active);
  const shown = members.filter(
    (m) =>
      m.name.toLowerCase().includes(query.trim().toLowerCase()) &&
      (filter === "former" ? !m.active : m.active && (filter === "all" || m.unitIds.includes(filter))),
  );

  const add = () =>
    setEditing({
      isNew: true,
      member: {
        id: crypto.randomUUID(),
        name: "",
        gender: null,
        shifts: [...SHIFTS],
        unitIds: activeUnits.some((u) => u.id === filter)
          ? [filter]
          : activeUnits.length === 1 ? [activeUnits[0].id] : [],
        joinedOn: today,
        active: true,
        timeOff: [],
      },
    });

  return (
    <div className="space-y-4">
      <PageTitle
        title="Team"
        action={
          isAdmin && (
            <Button className="h-11" onClick={add}>
              <UserPlus className="h-4 w-4" />
              Add
            </Button>
          )
        }
      />
      <div className="relative">
        <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          aria-label="Search by name"
          placeholder="Search by name"
          className="h-12 rounded-xl bg-card pl-11"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <Chips
        label="Show"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: "Everyone" },
          ...activeUnits.map((u) => ({ value: u.id, label: u.label })),
          ...(members.some((m) => !m.active) ? [{ value: "former", label: "Former" }] : []),
        ]}
      />
      {shown.length === 0 ? (
        <Empty title={query ? `No one called “${query}”` : "No one here yet"} />
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          {shown.map((m) => {
            const away = m.timeOff.find((t) => t.to >= today);
            return (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => setEditing({ member: m, isNew: false })}
                  className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-secondary focus-visible:bg-secondary focus-visible:outline-none"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{m.name}</span>
                    <span className="block text-sm text-muted-foreground">
                      {m.unitIds.map((id) => units.find((u) => u.id === id)?.label).filter(Boolean).join(", ")}
                      {services.length > 0 && ` · ${plural(totals.get(m.id) ?? 0, "shift")}`}
                    </span>
                    {away && (
                      <span className="block text-sm font-semibold text-dawn-strong">
                        Away {fmt(away.from, "MMM d")} to {fmt(away.to, "MMM d")}
                      </span>
                    )}
                  </span>
                  <span className="flex flex-col items-end gap-1 sm:flex-row">
                  {SHIFTS.filter((s) => m.shifts.includes(s)).map((s) => (
                    <ShiftTag key={s} shift={s} />
                  ))}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {editing && (
        <MemberPanel
          key={editing.member.id}
          member={editing.member}
          isNew={editing.isNew}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
