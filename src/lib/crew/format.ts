import type { BalanceView } from "./planner";
import { addDays, format, parseISO } from "date-fns";
import type { Service, Shift } from "./types";

export const todayIso = () => format(new Date(), "yyyy-MM-dd");
export const fmt = (date: string, pattern = "EEE, MMM d") =>
  format(parseISO(date), pattern);
export const VIEW_LABEL: Record<BalanceView, string> = {
  total: "Total",
  overnight: "Overnight",
  morning: "Morning",
};

export const SHIFT_LABEL: Record<Shift, string> = {
  overnight: "Overnight",
  morning: "Morning",
};
/** Says what the shift is for, wherever someone may not know the app. */
export const SHIFT_TASK: Record<Shift, string> = {
  overnight: "Overnight setup",
  morning: "Morning service operation",
};
export const SETDOWN_LABEL = "After-service setdown";
/** Who does setdown. It follows from the other two crews, so it is not planned. */
export function setdownCrew(s: Pick<Service, "overnightOff" | "morningOff" | "setdownOff">) {
  if (s.setdownOff) return "No setdown this time.";
  const lead = s.morningOff ? "" : "Led by the morning operation crew. ";
  if (s.overnightOff) return `${lead}Everyone helps.`;
  return `${lead}Everyone${lead ? " else" : ""} helps, except the overnight setup crew.`;
}
/** The day to turn up: the morning shift is the day after the overnight. */
export const shiftDate = (serviceDate: string, shift: Shift) =>
  shift === "overnight"
    ? serviceDate
    : format(addDays(parseISO(serviceDate), 1), "yyyy-MM-dd");
/**
 * The day people would call this service: the morning after the overnight.
 * Crossover goes by Dec 31, because it starts that night.
 */
export const serviceDay = (s: Pick<Service, "date" | "kind">) =>
  s.kind === "crossover" ? s.date : shiftDate(s.date, "morning");
export const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;
/** The current year if it has a plan, otherwise the nearest one worth showing. */
export function defaultYear(years: number[]): number {
  const now = new Date();
  const year = now.getFullYear();
  if (years.includes(year)) return year;
  if (years.includes(year + 1) || now.getMonth() === 11) return year + 1;
  return year;
}
