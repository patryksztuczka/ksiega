import { cn } from "@ksiega/ui/lib/utils";

import {
  formatCompactPln,
  formatPlnGrosze,
  MONTH_SHORT_PL,
  monthNamePl,
} from "./accounting-format.ts";

const TICKS = [1, 0.75, 0.5, 0.25, 0] as const;

const NICE_STEPS = [1, 2, 4, 8, 10] as const;

const niceCeiling = (value: number): number => {
  if (value <= 0) return 100_000;

  const exponent = 10 ** Math.floor(Math.log10(value));
  const fraction = value / exponent;

  return (NICE_STEPS.find((step) => fraction <= step) ?? 10) * exponent;
};

interface MonthlyRevenueChartProps {
  readonly months: ReadonlyArray<number>;
  readonly highlightedMonth: number;
}

export const MonthlyRevenueChart = ({ months, highlightedMonth }: MonthlyRevenueChartProps) => {
  const ceiling = niceCeiling(Math.max(...months, 0));

  return (
    <div className="grid flex-1 grid-cols-[auto_1fr] grid-rows-[minmax(14rem,1fr)_auto] gap-x-3 gap-y-2">
      <div
        aria-hidden="true"
        className="figure flex flex-col justify-between text-right text-xs text-muted-foreground"
      >
        {TICKS.map((tick) => (
          <span key={tick} className="-my-2 leading-4">
            {tick === 0 ? "0" : formatCompactPln(ceiling * tick)}
          </span>
        ))}
      </div>
      <div className="relative">
        <div aria-hidden="true" className="absolute inset-0 flex flex-col justify-between">
          {TICKS.map((tick) => (
            <span key={tick} className="border-t border-dashed border-border" />
          ))}
        </div>
        <ol className="absolute inset-0 grid grid-cols-12 items-end gap-1 sm:gap-2.5">
          {months.map((grosze, index) => {
            const month = index + 1;
            const highlighted = month === highlightedMonth;
            const height = Math.max(0, Math.min(1, grosze / ceiling)) * 100;

            return (
              <li
                key={month}
                tabIndex={0}
                aria-label={`${monthNamePl(month)}: ${formatPlnGrosze(grosze)}`}
                className="group relative flex h-full flex-col justify-end outline-none"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "figure pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap transition-opacity",
                    highlighted
                      ? "text-brand-soft-foreground"
                      : "bg-primary text-primary-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
                  )}
                  style={{ bottom: `calc(${String(height)}% + 6px)` }}
                >
                  {formatCompactPln(grosze)}
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "mx-auto block w-full max-w-14 rounded-t-md border-t-2 transition-colors",
                    highlighted
                      ? "border-brand bg-linear-to-b from-brand/45 to-brand/5"
                      : "border-foreground/20 bg-linear-to-b from-foreground/10 to-foreground/[0.02] group-hover:border-foreground/50 group-hover:from-foreground/20 group-focus-visible:border-foreground/50",
                    grosze > 0 ? undefined : "border-transparent",
                  )}
                  style={{ height: `${String(height)}%` }}
                />
              </li>
            );
          })}
        </ol>
      </div>
      <span />
      <div
        aria-hidden="true"
        className="grid grid-cols-12 gap-1 text-center text-xs text-muted-foreground sm:gap-2.5"
      >
        {MONTH_SHORT_PL.map((label, index) => (
          <span
            key={label}
            className={index + 1 === highlightedMonth ? "font-semibold text-foreground" : undefined}
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  );
};
