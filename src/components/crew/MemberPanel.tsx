import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/AuthContext";
import { describeError, useCrew } from "@/contexts/CrewContext";
import { api } from "@/lib/crew/api";
import { fmt, SHIFT_LABEL, shiftDate } from "@/lib/crew/format";
import { SHIFTS, type Gender, type Member } from "@/lib/crew/types";
import { Choice, Field, nativeSelect, Panel, ShiftIcon } from "./bits";

export function MemberPanel({
  member,
  isNew,
  onClose,
}: Readonly<{ member: Member; isNew: boolean; onClose: () => void }>) {
  const { units, members, services, today, propose, refresh } = useCrew();
  const { isAdmin } = useAuth();
  const [form, setForm] = useState(member);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (change: Partial<Member>) => setForm((f) => ({ ...f, ...change }));
  const toggle = <T,>(list: T[], item: T, on: boolean) =>
    on ? [...list, item] : list.filter((x) => x !== item);

  const upcoming = services.flatMap((s) => {
    const slot = s.crew.find((c) => c.memberId === member.id);
    return slot && shiftDate(s.date, slot.shift) >= today ? [{ service: s, slot }] : [];
  });

  const save = async () => {
    const name = form.name.trim();
    if (!name) return setError("Enter a name.");
    if (members.some((m) => m.id !== form.id && m.active && m.name.toLowerCase() === name.toLowerCase()))
      return setError(`There is already a ${name} on the team. Add a last name or initial.`);
    if (form.unitIds.length === 0) return setError("Choose at least one unit.");
    if (form.shifts.length === 0) return setError("Choose at least one shift.");
    if (form.timeOff.some((t) => !t.from || !t.to)) return setError("Fill in both dates for time away.");
    if (form.timeOff.some((t) => t.to < t.from)) return setError("Time away must end after it starts.");
    setError("");
    setSaving(true);
    const next = { ...form, name };
    try {
      await api.saveMember(next);
      await refresh();
      toast.success(`${name} saved`);
      const affectsPlan =
        isNew ||
        JSON.stringify([next.unitIds, next.shifts, next.timeOff, next.active, next.joinedOn]) !==
          JSON.stringify([member.unitIds, member.shifts, member.timeOff, member.active, member.joinedOn]);
      onClose();
      if (affectsPlan) {
        propose({
          title: next.active ? `Reroute for ${name}` : `Reroute without ${name}`,
          cancelNote: `${name}'s details are already saved. This updates the schedule to match.`,
          unchangedMessage: "The schedule already fits. Nobody needs to move.",
          members: isNew ? [...members, next] : members.map((m) => (m.id === next.id ? next : m)),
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
      title={isNew ? "Add someone" : member.name}
      footer={
        isAdmin && (
          <Button onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        )
      }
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
            value={form.name}
            autoComplete="off"
            onChange={(e) => set({ name: e.target.value })}
          />
        </Field>
        <Field label="Units">
          <div className="flex flex-wrap gap-2">
            {units
              .filter((u) => u.active || form.unitIds.includes(u.id))
              .map((u) => (
                <Choice
                  key={u.id}
                  checked={form.unitIds.includes(u.id)}
                  onChange={(on) => set({ unitIds: toggle(form.unitIds, u.id, on) })}
                >
                  {u.label}
                </Choice>
              ))}
          </div>
        </Field>
        <Field label="Preferred shifts" hint="Overnights are shared equally among everyone who picks them. Mornings then even out everyone's total.">
          <div className="grid grid-cols-2 gap-2">
            {SHIFTS.map((shift) => (
              <Choice
                key={shift}
                checked={form.shifts.includes(shift)}
                onChange={(on) => set({ shifts: toggle(form.shifts, shift, on) })}
              >
                {SHIFT_LABEL[shift]}
              </Choice>
            ))}
          </div>
        </Field>
        <Field label="Time away" hint="Shifts in these dates move to other people, and are made up during the rest of the year.">
          {form.timeOff.map((t, i) => {
            const change = (c: Partial<typeof t>) =>
              set({ timeOff: form.timeOff.map((x, k) => (k === i ? { ...x, ...c } : x)) });
            return (
              <div key={i} className="flex items-end gap-2">
                <label className="min-w-0 flex-1 text-sm">
                  From
                  <Input
                    type="date"
                    className="h-12 rounded-xl bg-card px-2"
                    value={t.from}
                    onChange={(e) =>
                      change({ from: e.target.value, to: t.to || e.target.value })
                    }
                  />
                </label>
                <label className="min-w-0 flex-1 text-sm">
                  To
                  <Input
                    type="date"
                    className="h-12 rounded-xl bg-card px-2"
                    value={t.to}
                    min={t.from}
                    onChange={(e) => change({ to: e.target.value })}
                  />
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-12 w-11 shrink-0"
                  aria-label="Remove these dates"
                  onClick={() => set({ timeOff: form.timeOff.filter((_, k) => k !== i) })}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            );
          })}
          <Button
            type="button"
            variant="outline"
            className="h-12 w-full border-dashed"
            onClick={() => set({ timeOff: [...form.timeOff, { from: "", to: "" }] })}
          >
            <Plus className="h-4 w-4" />
            Add dates
          </Button>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Gender" hint="Only used to break ties.">
            <select
              aria-label="Gender"
              className={nativeSelect}
              value={form.gender ?? ""}
              onChange={(e) => set({ gender: (e.target.value || null) as Gender | null })}
            >
              <option value="">Not set</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </Field>
          <Field label="Joined" hint="Joining mid-year means a smaller share.">
            <Input
              type="date"
              aria-label="Joined"
              className="h-12 rounded-xl bg-card"
              value={form.joinedOn}
              onChange={(e) => e.target.value && set({ joinedOn: e.target.value })}
            />
          </Field>
        </div>
        {!isNew && (
          <label className="flex min-h-14 items-center gap-3 rounded-2xl border bg-card px-4 py-3">
            <span className="flex-1 text-sm">
              <span className="block font-bold">On the team</span>
              <span className="text-muted-foreground">
                Turn off when someone leaves. Their past shifts are kept.
              </span>
            </span>
            <Switch checked={form.active} onCheckedChange={(active) => set({ active })} />
          </label>
        )}
      </fieldset>

      {upcoming.length > 0 && (
        <section className="mt-8">
          <h3 className="mb-2 text-sm font-bold">Upcoming shifts ({upcoming.length})</h3>
          <ul className="divide-y rounded-2xl border bg-card">
            {upcoming.map(({ service, slot }) => (
              <li key={service.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <ShiftIcon shift={slot.shift} />
                <span className="flex-1 font-semibold">{fmt(shiftDate(service.date, slot.shift))}</span>
                <span className="text-muted-foreground">{SHIFT_LABEL[slot.shift]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Panel>
  );
}
