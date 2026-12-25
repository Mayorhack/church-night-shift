import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Empty, Field, PageTitle, Panel, ShiftIcon, ShiftTag, Stepper } from "@/components/crew/bits";
import { useAuth } from "@/contexts/AuthContext";
import { describeError, useCrew } from "@/contexts/CrewContext";
import { api } from "@/lib/crew/api";
import { plural, SHIFT_LABEL } from "@/lib/crew/format";
import { KINDS, SHIFTS, type CrewSize, type ServiceKind, type Shift, type Unit } from "@/lib/crew/types";

const KIND_LABEL = { regular: "Regular services", crossover: "Crossover, Dec 31" };
const range = (s: CrewSize) => (s.min === s.max ? `${s.max}` : `${s.min} to ${s.max}`);

export default function UnitsPage() {
  const { units, members } = useCrew();
  const { isAdmin } = useAuth();
  const [editing, setEditing] = useState<{ unit: Unit; isNew: boolean } | null>(null);
  const size = () => ({ overnight: { min: 2, max: 2 }, morning: { min: 1, max: 1 } });

  return (
    <div className="space-y-4">
      <PageTitle
        title="Units"
        action={
          isAdmin && (
            <Button
              className="h-11"
              onClick={() =>
                setEditing({
                  isNew: true,
                  unit: {
                    id: crypto.randomUUID(),
                    label: "",
                    active: true,
                    hasPositions: false,
                    crew: { regular: size(), crossover: size() },
                  },
                })
              }
            >
              <Plus className="h-4 w-4" />
              Add
            </Button>
          )
        }
      />
      {units.length === 0 && <Empty title="No units yet" />}
      <div className="grid gap-3 sm:grid-cols-2">
        {units.map((u) => (
          <button
            key={u.id}
            type="button"
            onClick={() => setEditing({ unit: u, isNew: false })}
            className="rounded-2xl border bg-card p-4 text-left transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-lg font-extrabold">{u.label}</span>
              <span className="text-sm text-muted-foreground">
                {u.active
                  ? plural(members.filter((m) => m.active && m.unitIds.includes(u.id)).length, "person", "people")
                  : "Not in use"}
              </span>
            </span>
            {KINDS.map((kind) => (
              <span key={kind} className="mt-3 block text-sm">
                <span className="mb-1.5 block text-muted-foreground">{KIND_LABEL[kind]}</span>
                <span className="flex flex-wrap gap-2">
                  {SHIFTS.map((shift) => (
                    <ShiftTag key={shift} shift={shift}>
                      {SHIFT_LABEL[shift]}: {range(u.crew[kind][shift])}
                    </ShiftTag>
                  ))}
                </span>
              </span>
            ))}
          </button>
        ))}
      </div>
      {editing && (
        <UnitPanel key={editing.unit.id} {...editing} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}

function UnitPanel({
  unit,
  isNew,
  onClose,
}: Readonly<{ unit: Unit; isNew: boolean; onClose: () => void }>) {
  const { units, propose, refresh } = useCrew();
  const { isAdmin } = useAuth();
  const [form, setForm] = useState(unit);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const resize = (kind: ServiceKind, shift: Shift, change: Partial<CrewSize>) =>
    setForm((f) => {
      const next = { ...f.crew[kind][shift], ...change };
      // Moving one end past the other brings the other along.
      if (change.min !== undefined) next.max = Math.max(next.max, next.min);
      if (change.max !== undefined) next.min = Math.min(next.min, next.max);
      return { ...f, crew: { ...f.crew, [kind]: { ...f.crew[kind], [shift]: next } } };
    });

  const save = async () => {
    const label = form.label.trim();
    if (!label) return setError("Enter a name.");
    if (units.some((u) => u.id !== form.id && u.label.toLowerCase() === label.toLowerCase()))
      return setError(`There is already a unit called ${label}.`);
    setSaving(true);
    const next = { ...form, label };
    try {
      await api.saveUnit(next);
      await refresh();
      toast.success(`${label} saved`);
      onClose();
      if (!isNew && JSON.stringify([next.crew, next.active]) !== JSON.stringify([unit.crew, unit.active])) {
        propose({
          title: `Reroute for ${label}`,
          cancelNote: `${label} is already saved. This updates the schedule to match.`,
          unchangedMessage: "The schedule already fits. Nobody needs to move.",
          units: units.map((u) => (u.id === next.id ? next : u)),
        });
      }
    } catch (e) {
      console.error(e);
      setError(describeError(e));
      setSaving(false);
    }
  };

  return (
    <Panel
      open
      onClose={onClose}
      title={isNew ? "Add a unit" : unit.label}
      subtitle="Crews fill to the most, and only drop towards the least so people get a week off."
      footer={isAdmin && <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>}
    >
      <fieldset disabled={!isAdmin || saving} className="min-w-0 space-y-6">
        {error && (
          <p role="alert" className="rounded-xl bg-destructive px-4 py-3 text-sm font-semibold text-destructive-foreground">
            {error}
          </p>
        )}
        <Field label="Name">
          <Input
            aria-label="Name"
            className="h-12 rounded-xl bg-card"
            value={form.label}
            onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
          />
        </Field>
        {KINDS.map((kind) => (
          <Field key={kind} label={KIND_LABEL[kind]}>
            <div className="divide-y rounded-2xl border bg-card">
              {SHIFTS.map((shift) => (
                <div key={shift} className="space-y-2 px-4 py-3">
                  <p className="flex items-center gap-2 font-bold">
                    <ShiftIcon shift={shift} />
                    {SHIFT_LABEL[shift]}
                  </p>
                  {(["min", "max"] as const).map((end) => (
                    <div key={end} className="flex items-center justify-between">
                      <span className="text-sm">{end === "min" ? "Least" : "Most"}</span>
                      <Stepper
                        label={`${end === "min" ? "least" : "most"} ${shift}, ${KIND_LABEL[kind]}`}
                        value={form.crew[kind][shift][end]}
                        onChange={(v) => resize(kind, shift, { [end]: v })}
                      />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </Field>
        ))}
        <label className="flex min-h-14 items-center gap-3 rounded-2xl border bg-card px-4 py-3">
          <span className="flex-1 text-sm">
            <span className="block font-bold">Runs positions and cables</span>
            <span className="text-muted-foreground">
              The morning crew rotates through left wing, right wing, house and console, and someone
              leads cables at setup and setdown.
            </span>
          </span>
          <Switch
            checked={form.hasPositions}
            onCheckedChange={(hasPositions) => setForm((f) => ({ ...f, hasPositions }))}
          />
        </label>
        {!isNew && (
          <label className="flex min-h-14 items-center gap-3 rounded-2xl border bg-card px-4 py-3">
            <span className="flex-1 text-sm">
              <span className="block font-bold">In use</span>
              <span className="text-muted-foreground">
                Turn off to stop scheduling this unit. Past shifts are kept.
              </span>
            </span>
            <Switch
              checked={form.active}
              onCheckedChange={(active) => setForm((f) => ({ ...f, active }))}
            />
          </label>
        )}
      </fieldset>
    </Panel>
  );
}
