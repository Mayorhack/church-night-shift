import * as Dialog from "@radix-ui/react-dialog";
import { Minus, Moon, Plus, Sunrise, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SHIFT_LABEL } from "@/lib/crew/format";
import type { Shift } from "@/lib/crew/types";

/** Bottom sheet on phones, side panel on larger screens. */
export function Panel({
  open,
  onClose,
  title,
  subtitle,
  footer,
  children,
}: Readonly<{
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}>) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-night/50 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-3xl bg-background shadow-2xl outline-none duration-200 data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[460px] sm:rounded-none sm:rounded-l-3xl sm:data-[state=open]:slide-in-from-right"
        >
          <div className="flex items-start gap-3 border-b px-5 pb-4 pt-5">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-xl font-extrabold leading-tight">
                {title}
              </Dialog.Title>
              {subtitle && (
                <div className="mt-1 text-sm text-muted-foreground">{subtitle}</div>
              )}
            </div>
            <Dialog.Close
              aria-label="Close"
              className="-mr-2 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-5 w-5" />
            </Dialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-5">
            {children}
          </div>
          {footer && (
            <div className="flex gap-3 border-t bg-card px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 sm:rounded-bl-3xl [&>*]:h-12 [&>*]:flex-1">
              {footer}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ShiftIcon({
  shift,
  className,
}: Readonly<{ shift: Shift; className?: string }>) {
  const Icon = shift === "overnight" ? Moon : Sunrise;
  return (
    <span
      className={cn(
        "grid h-7 w-7 shrink-0 place-items-center rounded-full",
        shift === "overnight" ? "bg-night text-white" : "bg-dawn text-night",
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
    </span>
  );
}

/** The shift in words, with its colour. */
export function ShiftTag({
  shift,
  children,
}: Readonly<{ shift: Shift; children?: React.ReactNode }>) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-bold",
        shift === "overnight" ? "bg-night text-white" : "bg-dawn text-night",
      )}
    >
      {children ?? SHIFT_LABEL[shift]}
    </span>
  );
}

/** Sits right after the name of whoever leads cables on that shift. */
export function CableTag() {
  return (
    <span className="mx-1 inline-block whitespace-nowrap rounded-full bg-success px-2 py-0.5 align-middle text-xs font-bold text-white">
      Cable lead
    </span>
  );
}

/** A row of choices that scrolls sideways when it does not fit. */
export function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
}: Readonly<{
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}>) {
  return (
    <div
      role="group"
      aria-label={label}
      className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-11 shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            o.value === value
              ? "border-primary bg-primary text-primary-foreground"
              : "bg-card text-foreground hover:bg-secondary",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A large tappable on/off choice. */
export function Choice({
  checked,
  onChange,
  children,
}: Readonly<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
}>) {
  return (
    <label
      className={cn(
        "flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border px-4 text-sm font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
        checked ? "border-primary bg-night-soft text-primary" : "bg-card",
      )}
    >
      <input
        type="checkbox"
        className="h-4 w-4 accent-[hsl(var(--primary))]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {children}
    </label>
  );
}

export function Stepper({
  label,
  value,
  min = 0,
  onChange,
}: Readonly<{
  label: string;
  value: number;
  min?: number;
  onChange: (value: number) => void;
}>) {
  const button =
    "grid h-11 w-11 place-items-center rounded-full border bg-card disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <div role="group" aria-label={label} className="flex items-center gap-1">
      <button
        type="button"
        className={button}
        aria-label={`Fewer: ${label}`}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Minus className="h-4 w-4" />
      </button>
      <span className="w-7 text-center font-bold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        className={button}
        aria-label={`More: ${label}`}
        onClick={() => onChange(value + 1)}
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
}: Readonly<{ label: string; hint?: string; children: React.ReactNode }>) {
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-bold">{label}</legend>
      {children}
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </fieldset>
  );
}

export const nativeSelect =
  "h-12 w-full rounded-xl border border-input bg-card px-3 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function Loading() {
  return (
    <div className="grid place-items-center py-24" role="status">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      <span className="sr-only">Loading</span>
    </div>
  );
}

export function Empty({
  title,
  children,
}: Readonly<{ title: string; children?: React.ReactNode }>) {
  return (
    <div className="rounded-2xl border border-dashed bg-card px-6 py-12 text-center">
      <p className="font-bold">{title}</p>
      {children && (
        <div className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
          {children}
        </div>
      )}
    </div>
  );
}

export function PageTitle({
  title,
  action,
}: Readonly<{ title: string; action?: React.ReactNode }>) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <h1 className="text-2xl font-extrabold sm:text-3xl">{title}</h1>
      {action}
    </div>
  );
}
