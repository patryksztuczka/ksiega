import { ZusPeriodsOverlapError } from "@ksiega/domain/accounting/accounting.errors";
import { daysInMonth } from "@ksiega/domain/accounting/zus-period";
import type { ZusPeriodInput, ZusRegime } from "@ksiega/domain/accounting/zus-period";
import { Result } from "effect";

import type { ZusMonthSegment } from "./zus-tables.ts";

const pad2 = (value: number): string => String(value).padStart(2, "0");

const dayOfIsoDate = (isoDate: string): number => Number(isoDate.slice(8, 10));

export const orderZusPeriods = <Period extends ZusPeriodInput>(
  periods: ReadonlyArray<Period>,
): Result.Result<ReadonlyArray<Period>, ZusPeriodsOverlapError> => {
  const ordered = periods.toSorted((left, right) => left.startDate.localeCompare(right.startDate));

  for (let index = 1; index < ordered.length; index += 1) {
    const first = ordered[index - 1];
    const second = ordered[index];

    if (first === undefined || second === undefined) continue;

    if (first.endDate === null || first.endDate >= second.startDate) {
      return Result.fail(
        new ZusPeriodsOverlapError({
          firstStartDate: first.startDate,
          secondStartDate: second.startDate,
        }),
      );
    }
  }

  return Result.succeed(ordered);
};

export interface ZusMonthCoverage {
  readonly regimes: ReadonlyArray<ZusRegime>;
  readonly segments: ReadonlyArray<ZusMonthSegment>;
}

export const zusCoverageOfMonth = (
  periods: ReadonlyArray<ZusPeriodInput>,
  year: number,
  month: number,
): ZusMonthCoverage => {
  const monthDays = daysInMonth(year, month);
  const monthStart = `${String(year)}-${pad2(month)}-01`;
  const monthEnd = `${String(year)}-${pad2(month)}-${pad2(monthDays)}`;

  const segments = periods
    .toSorted((left, right) => left.startDate.localeCompare(right.startDate))
    .flatMap((period) => {
      const from = period.startDate > monthStart ? period.startDate : monthStart;
      const to = period.endDate !== null && period.endDate < monthEnd ? period.endDate : monthEnd;

      if (from > to) return [];

      return [
        {
          scheme: period,
          coverage: {
            daysCovered: dayOfIsoDate(to) - dayOfIsoDate(from) + 1,
            daysInMonth: monthDays,
          },
        },
      ];
    });

  const regimes = [...new Set(segments.map((segment) => segment.scheme.regime))];

  return { regimes, segments };
};
