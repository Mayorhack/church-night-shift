import type { Balance } from "./planner";
import { cableLead, POSITIONS, SESSIONS } from "./duties";
import { isShiftOff } from "./planner";
import { fmt, SHIFT_LABEL, SHIFT_TASK, serviceDay, shiftDate } from "./format";
import { SHIFTS, type Member, type Service, type Unit } from "./types";

export async function downloadPlanPdf(
  year: number,
  services: Service[],
  units: Unit[],
  members: Map<string, Member>,
) {
  const [{ default: JsPdf }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const pdf = new JsPdf({ orientation: "landscape", unit: "mm", format: "a4" });
  pdf.setFontSize(16);
  pdf.text(`Crew schedule ${year}`, 12, 15);
  pdf.setFontSize(9);
  pdf.text(
    "After-service setdown: led by the morning operation crew. Everyone else helps, except the overnight setup crew.",
    12,
    21,
  );
  pdf.text(
    `Operators move one position along after each session: ${POSITIONS.map((p) => p.label).join(" > ")}. Sessions: ${SESSIONS.join(", ")}.`,
    12,
    25.5,
  );
  const manyUnits = units.filter((u) => u.active).length > 1;
  const cell = (s: Service, shift: (typeof SHIFTS)[number]) =>
    isShiftOff(s, shift)
      ? "Not needed"
      : units
          .map((u) => {
            const crew = s.crew
              .filter((c) => c.unitId === u.id && c.shift === shift)
              .map((c) => {
                const name = members.get(c.memberId)?.name ?? "Former member";
                const notes = [
                  u.hasPositions && c.position !== null && shift === "morning"
                    ? `starts ${POSITIONS[c.position]?.label.toLowerCase() ?? "resting"}`
                    : "",
                  u.hasPositions && cableLead(s, u.id, shift) === c ? "cable lead" : "",
                ].filter(Boolean);
                return notes.length ? `${name} (${notes.join(", ")})` : name;
              });
            return crew.length ? [...(manyUnits ? [u.label.toUpperCase()] : []), ...crew.sort()].join("\n") : "";
          })
          .filter(Boolean)
          .join("\n\n");
  autoTable(pdf, {
    startY: 29,
    margin: 12,
    theme: "grid",
    rowPageBreak: "avoid",
    styles: { fontSize: 9, cellPadding: 2.5 },
    headStyles: { fillColor: [27, 33, 69] },
    columnStyles: { 0: { cellWidth: 34 } },
    head: [["Service", SHIFT_TASK.overnight, `${SHIFT_TASK.morning}`]],
    body: services.map((s) => [
      fmt(serviceDay(s)) + (s.kind === "crossover" ? "\nCrossover" : ""),
      `${fmt(s.date)}\n${cell(s, "overnight")}`,
      `${fmt(shiftDate(s.date, "morning"))}\n${cell(s, "morning")}${s.setdownOff ? "\n\nNo setdown" : ""}`,
    ]),
  });
  pdf.save(`crew-schedule-${year}.pdf`);
}

export function balanceCsv(balances: Balance[]): string {
  const quote = (v: string | number) => {
    const text = String(v);
    // A leading = + - @ would be run as a formula by spreadsheet apps.
    const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return [
    ["Unit", "Shift", "Name", "Served", "Upcoming", "Missed", "Total"],
    ...balances.flatMap((b) =>
      b.entries.map((e) => [
        b.unit.label, SHIFT_LABEL[b.shift], e.member.name, e.served, e.upcoming, e.missed, e.total,
      ]),
    ),
  ]
    .map((row) => row.map(quote).join(","))
    .join("\r\n");
}

export function downloadText(text: string, filename: string) {
  // The mark at the start makes Excel read accented names correctly.
  const url = URL.createObjectURL(new Blob(["\uFEFF", text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
