export type Shift = "overnight" | "morning";
export type ServiceKind = "regular" | "crossover";
export type Gender = "male" | "female";

export const SHIFTS: readonly Shift[] = ["overnight", "morning"];
export const KINDS: readonly ServiceKind[] = ["regular", "crossover"];

export interface CrewSize {
  min: number;
  max: number;
}

export interface Unit {
  id: string;
  label: string;
  active: boolean;
  /** Runs the wings, house and console, and looks after cables. */
  hasPositions: boolean;
  crew: Record<ServiceKind, Record<Shift, CrewSize>>;
}

export interface TimeOff {
  from: string; // yyyy-MM-dd
  to: string;
}

export interface Member {
  id: string;
  name: string;
  gender: Gender | null;
  /** The shifts this person has chosen to do. */
  shifts: Shift[];
  unitIds: string[];
  joinedOn: string;
  active: boolean;
  timeOff: TimeOff[];
}

export interface Slot {
  memberId: string;
  unitId: string;
  shift: Shift;
  /** False is a no-show, which earns no credit. */
  attended: boolean;
  /** Leads cables: at setup for an overnight slot, at setdown for a morning one. */
  cableLead: boolean;
  /** Where an operator starts, as an index into POSITIONS. */
  position: number | null;
}

export interface Service {
  id: string;
  /** The date the overnight begins; morning operation and setdown are the day after. */
  date: string;
  kind: ServiceKind;
  overnightOff: boolean;
  morningOff: boolean;
  /** Setdown has no crew of its own, so this never moves anyone. */
  setdownOff: boolean;
  locked: boolean;
  attendanceConfirmed: boolean;
  crew: Slot[];
}

export interface Plan {
  year: number;
  version: number;
  services: Service[];
}
