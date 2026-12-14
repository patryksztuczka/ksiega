import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";

import {
  epochMillis,
  firstDayOf,
  formatTypedDate,
  localToday,
  monthGrid,
  parseIsoDate,
  parseTypedDate,
  shiftDays,
  shiftMonthsClamped,
  yearMonthOf,
} from "../lib/calendar.ts";
import { cn } from "../lib/utils.ts";
import { controlClass } from "./input.tsx";

const LOCALE = "pl-PL";

const WEEKDAYS = [
  { short: "pn", long: "poniedziałek" },
  { short: "wt", long: "wtorek" },
  { short: "śr", long: "środa" },
  { short: "cz", long: "czwartek" },
  { short: "pt", long: "piątek" },
  { short: "so", long: "sobota" },
  { short: "nd", long: "niedziela" },
] as const;

const MONTH_INDEXES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

const monthYearFormat = new Intl.DateTimeFormat(LOCALE, {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const monthFormat = new Intl.DateTimeFormat(LOCALE, { month: "short", timeZone: "UTC" });

const dayFormat = new Intl.DateTimeFormat(LOCALE, { dateStyle: "full", timeZone: "UTC" });

const DAY_KEYS = new Map<string, (iso: string) => string>([
  ["ArrowLeft", (iso) => shiftDays(iso, -1)],
  ["ArrowRight", (iso) => shiftDays(iso, 1)],
  ["ArrowUp", (iso) => shiftDays(iso, -7)],
  ["ArrowDown", (iso) => shiftDays(iso, 7)],
  ["PageUp", (iso) => shiftMonthsClamped(iso, -1)],
  ["PageDown", (iso) => shiftMonthsClamped(iso, 1)],
]);

const NAV_BUTTON =
  "inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40";

interface CalendarProps {
  readonly value: string | undefined;
  readonly today: string;
  readonly min: string | undefined;
  readonly max: string | undefined;
  readonly footer: ReactNode;
  readonly onPick: (iso: string) => void;
}

const Calendar = ({ value, today, min, max, footer, onPick }: CalendarProps) => {
  const [active, setActive] = useState(value ?? today);
  const [pickingMonth, setPickingMonth] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  const view = yearMonthOf(active);

  const isDisabled = (iso: string): boolean =>
    (min !== undefined && iso < min) || (max !== undefined && iso > max);

  const moveTo = (iso: string) => {
    setActive(iso);
    requestAnimationFrame(() => {
      grid.current?.querySelector<HTMLButtonElement>(`[data-date="${iso}"]`)?.focus();
    });
  };

  const handleDayKey = (event: KeyboardEvent<HTMLButtonElement>, iso: string) => {
    const move = DAY_KEYS.get(event.key);

    if (move === undefined) return;

    event.preventDefault();
    moveTo(move(iso));
  };

  const title = monthYearFormat.format(epochMillis(firstDayOf(view)));

  return (
    <div data-slot="calendar" className="grid w-[17.5rem] gap-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label={pickingMonth ? "Poprzedni rok" : "Poprzedni miesiąc"}
          className={NAV_BUTTON}
          onClick={() => setActive(shiftMonthsClamped(active, pickingMonth ? -12 : -1))}
        >
          <ChevronLeftIcon aria-hidden="true" className="size-4" />
        </button>
        <button
          type="button"
          aria-label={
            pickingMonth ? `Rok ${String(view.year)}, wróć do dni` : `${title}, wybierz miesiąc`
          }
          className="h-8 cursor-pointer rounded-full px-3 text-sm font-semibold capitalize transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40"
          onClick={() => setPickingMonth(!pickingMonth)}
        >
          {pickingMonth ? view.year : title}
        </button>
        <button
          type="button"
          aria-label={pickingMonth ? "Następny rok" : "Następny miesiąc"}
          className={NAV_BUTTON}
          onClick={() => setActive(shiftMonthsClamped(active, pickingMonth ? 12 : 1))}
        >
          <ChevronRightIcon aria-hidden="true" className="size-4" />
        </button>
      </div>

      {pickingMonth ? (
        <div className="grid h-[17rem] grid-cols-3 grid-rows-4 gap-1.5">
          {MONTH_INDEXES.map((month) => (
            <button
              key={month}
              type="button"
              aria-pressed={month === view.month}
              className={cn(
                "cursor-pointer rounded-xl text-sm font-medium capitalize transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40",
                month === view.month && "bg-primary text-primary-foreground hover:bg-primary/85",
              )}
              onClick={() => {
                setActive(shiftMonthsClamped(active, month - view.month));
                setPickingMonth(false);
              }}
            >
              {monthFormat.format(epochMillis(firstDayOf({ year: view.year, month })))}
            </button>
          ))}
        </div>
      ) : (
        <div
          ref={grid}
          role="grid"
          aria-label={title}
          className="grid h-[17rem] content-start gap-1"
        >
          <div role="row" className="grid grid-cols-7">
            {WEEKDAYS.map((weekday) => (
              <span
                key={weekday.short}
                role="columnheader"
                aria-label={weekday.long}
                className="flex h-8 items-center justify-center text-xs font-medium text-muted-foreground"
              >
                {weekday.short}
              </span>
            ))}
          </div>
          {[0, 1, 2, 3, 4, 5].map((week) => (
            <div key={week} role="row" className="grid grid-cols-7">
              {monthGrid(view)
                .slice(week * 7, week * 7 + 7)
                .map((day) => (
                  <span key={day.iso} role="gridcell" className="flex justify-center">
                    <button
                      type="button"
                      data-date={day.iso}
                      tabIndex={day.iso === active ? 0 : -1}
                      disabled={isDisabled(day.iso)}
                      aria-label={dayFormat.format(epochMillis(day.iso))}
                      aria-pressed={day.iso === value}
                      aria-current={day.iso === today ? "date" : undefined}
                      className={cn(
                        "figure relative inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-sm transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-30",
                        !day.inMonth && "text-muted-foreground/60",
                        day.iso === today && "font-bold text-brand",
                        day.iso === value &&
                          "bg-primary font-semibold text-primary-foreground hover:bg-primary/85",
                      )}
                      onClick={() => onPick(day.iso)}
                      onKeyDown={(event) => handleDayKey(event, day.iso)}
                    >
                      {day.day}
                    </button>
                  </span>
                ))}
            </div>
          ))}
        </div>
      )}

      {footer}
    </div>
  );
};

interface DatePickerProps {
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly id?: string | undefined;
  readonly min?: string | undefined;
  readonly max?: string | undefined;
  readonly clearable?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly required?: boolean | undefined;
  readonly placeholder?: string | undefined;
  readonly className?: string | undefined;
  readonly "aria-label"?: string | undefined;
  readonly "aria-invalid"?: boolean | undefined;
}

export const DatePicker = ({
  value,
  onValueChange,
  id,
  min,
  max,
  clearable = false,
  disabled,
  required,
  placeholder = "dd.mm.rrrr",
  className,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
}: DatePickerProps) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const [today, setToday] = useState(localToday);
  const input = useRef<HTMLInputElement>(null);
  const selected = parseIsoDate(value);

  const openCalendar = (next: boolean) => {
    if (next) setToday(localToday());

    setOpen(next);
  };

  const pick = (iso: string) => {
    setDraft(undefined);
    onValueChange(iso);
    setOpen(false);
    input.current?.focus();
  };

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={openCalendar}>
      <PopoverPrimitive.Anchor asChild>
        <div data-slot="date-picker" className={cn("relative", className)}>
          <input
            ref={input}
            id={id}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder={placeholder}
            disabled={disabled}
            required={required}
            aria-label={ariaLabel}
            aria-invalid={ariaInvalid}
            value={draft ?? formatTypedDate(value)}
            className={cn("flex", controlClass, "figure pr-11")}
            onChange={(event) => {
              const text = event.target.value;
              const parsed = parseTypedDate(text);

              setDraft(text);

              if (parsed !== undefined) {
                onValueChange(parsed);
              } else if (text.trim() === "") {
                onValueChange("");
              }
            }}
            onBlur={() => setDraft(undefined)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" && event.altKey) {
                event.preventDefault();
                openCalendar(true);
              }
            }}
          />
          <PopoverPrimitive.Trigger asChild>
            <button
              type="button"
              disabled={disabled}
              aria-label="Otwórz kalendarz"
              className="absolute top-1/2 right-1 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-foreground"
            >
              <CalendarIcon aria-hidden="true" className="size-4" />
            </button>
          </PopoverPrimitive.Trigger>
        </div>
      </PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          data-slot="date-picker-content"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          className="z-50 max-h-(--radix-popper-available-height) overflow-y-auto rounded-3xl bg-popover p-4 text-popover-foreground shadow-pop outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
          onOpenAutoFocus={(event) => {
            event.preventDefault();

            const content = event.currentTarget;

            if (content instanceof HTMLElement) {
              content.querySelector<HTMLButtonElement>('[data-date][tabindex="0"]')?.focus();
            }
          }}
        >
          <Calendar
            value={selected}
            today={today}
            min={min}
            max={max}
            onPick={pick}
            footer={
              <div className="flex items-center justify-between gap-2 border-t pt-3">
                {clearable ? (
                  <button
                    type="button"
                    className="h-8 cursor-pointer rounded-full px-3 text-[13px] font-medium text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40"
                    onClick={() => pick("")}
                  >
                    Wyczyść
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  disabled={
                    (min !== undefined && today < min) || (max !== undefined && today > max)
                  }
                  className="h-8 cursor-pointer rounded-full bg-secondary px-3.5 text-[13px] font-semibold transition-colors outline-none hover:bg-border focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-40"
                  onClick={() => pick(today)}
                >
                  Dzisiaj
                </button>
              </div>
            }
          />
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
};
