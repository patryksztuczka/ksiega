import type { IsoDate } from "@ksiega/domain/accounting/money";
import type { RevenueEntry } from "@ksiega/domain/accounting/revenue-entry";
import type { ExpectedZusMonth, TaxYearSummary } from "@ksiega/domain/accounting/tax-summary";

import { monthNamePl } from "./accounting-format.ts";

export type ZusMonthStatus = "outside" | "paid" | "due" | "overdue";

export const zusMonthStatus = (month: ExpectedZusMonth, today: IsoDate): ZusMonthStatus => {
  if (month.regimes.length === 0 && month.totalDueGrosze === 0) return "outside";

  if (month.isPaid) return "paid";

  return month.dueDate < today ? "overdue" : "due";
};

export const zusMonthOutstandingGrosze = (month: ExpectedZusMonth): number => {
  const shortfall =
    Math.min(month.socialBalanceGrosze, 0) +
    Math.min(month.healthBalanceGrosze, 0) +
    Math.min(month.laborFundBalanceGrosze, 0);

  return shortfall < 0 ? -shortfall : month.totalDueGrosze;
};

export interface Obligation {
  readonly key: string;
  readonly kind: "tax" | "zus";
  readonly label: string;
  readonly dueDate: IsoDate;
  readonly amountGrosze: number;
  readonly overdue: boolean;
}

export const openObligations = (
  summary: TaxYearSummary,
  today: IsoDate,
): ReadonlyArray<Obligation> => {
  const zus = summary.zusMonths.flatMap((month): ReadonlyArray<Obligation> => {
    const status = zusMonthStatus(month, today);

    return status === "due" || status === "overdue"
      ? [
          {
            key: `zus-${String(month.month)}`,
            kind: "zus",
            label: `ZUS za ${monthNamePl(month.month).toLowerCase()}`,
            dueDate: month.dueDate,
            amountGrosze: zusMonthOutstandingGrosze(month),
            overdue: status === "overdue",
          },
        ]
      : [];
  });

  const tax = summary.periods.flatMap((period): ReadonlyArray<Obligation> =>
    period.totalTaxDuePln > 0 && period.dueDate >= today
      ? [
          {
            key: `tax-${String(period.periodNumber)}`,
            kind: "tax",
            label: `Ryczałt za ${period.label}`,
            dueDate: period.dueDate,
            amountGrosze: period.totalTaxDuePln * 100,
            overdue: false,
          },
        ]
      : [],
  );

  return [...zus, ...tax].toSorted((left, right) => left.dueDate.localeCompare(right.dueDate));
};

export const monthlyRevenueGrosze = (
  entries: ReadonlyArray<RevenueEntry>,
): ReadonlyArray<number> => {
  const months = Array.from({ length: 12 }, () => 0);

  for (const entry of entries) {
    const index = Number(entry.revenueDate.slice(5, 7)) - 1;

    months[index] = (months[index] ?? 0) + entry.amountGrosze;
  }

  return months;
};
