import { Schema } from "effect";

import { IsoDate, NonNegativeGrosze } from "./money.ts";

export const ZusRegime = Schema.Literals([
  "ulga_na_start",
  "preferential",
  "maly_zus_plus",
  "full",
]);

export type ZusRegime = typeof ZusRegime.Type;

export const ZusPeriodFields = {
  regime: ZusRegime,
  startDate: IsoDate,
  endDate: Schema.NullOr(IsoDate),
  voluntarySickness: Schema.Boolean,
  customSocialBaseGrosze: Schema.NullOr(NonNegativeGrosze),
} as const;

const endsOnOrAfterStart = Schema.makeFilter(
  (period: { readonly startDate: IsoDate; readonly endDate: IsoDate | null }) =>
    period.endDate === null || period.endDate >= period.startDate,
  { message: "A ZUS Period cannot end before it starts" },
);

export const ZusPeriodInput = Schema.Struct(ZusPeriodFields).check(endsOnOrAfterStart);

export type ZusPeriodInput = typeof ZusPeriodInput.Type;

export class ZusPeriod extends Schema.Class<ZusPeriod, { readonly brand: unique symbol }>(
  "ZusPeriod",
)(ZusPeriodFields) {}

export const ReplaceZusPeriodsInput = Schema.Struct({ periods: Schema.Array(ZusPeriodInput) });

export type ReplaceZusPeriodsInput = typeof ReplaceZusPeriodsInput.Type;

export interface ZusPeriodSuggestionOptions {
  readonly ulgaNaStart: boolean;
  readonly preferential: boolean;
}

const pad2 = (value: number): string => String(value).padStart(2, "0");

const isLeapYear = (year: number): boolean =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const THIRTY_DAY_MONTHS: ReadonlySet<number> = new Set([4, 6, 9, 11]);

export const daysInMonth = (year: number, month: number): number => {
  if (month === 2) return isLeapYear(year) ? 29 : 28;

  return THIRTY_DAY_MONTHS.has(month) ? 30 : 31;
};

const formatIsoDate = (year: number, month: number, day: number): IsoDate =>
  IsoDate.make(`${String(year)}-${pad2(month)}-${pad2(day)}`);

const parseIsoDate = (date: IsoDate) => ({
  year: Number(date.slice(0, 4)),
  month: Number(date.slice(5, 7)),
  day: Number(date.slice(8, 10)),
});

const lastDayAfterFullMonths = (start: IsoDate, fullMonths: number): IsoDate => {
  const { year, month, day } = parseIsoDate(start);
  const monthsAhead = day === 1 ? fullMonths - 1 : fullMonths;
  const monthIndex = year * 12 + (month - 1) + monthsAhead;
  const endYear = Math.floor(monthIndex / 12);
  const endMonth = (monthIndex % 12) + 1;

  return formatIsoDate(endYear, endMonth, daysInMonth(endYear, endMonth));
};

const nextDay = (date: IsoDate): IsoDate => {
  const { year, month, day } = parseIsoDate(date);

  if (day < daysInMonth(year, month)) return formatIsoDate(year, month, day + 1);

  return month < 12 ? formatIsoDate(year, month + 1, 1) : formatIsoDate(year + 1, 1, 1);
};

export const suggestZusPeriods = (
  businessStartDate: IsoDate,
  options: ZusPeriodSuggestionOptions,
): ReadonlyArray<ZusPeriodInput> => {
  const periods: Array<ZusPeriodInput> = [];
  let start = businessStartDate;

  if (options.ulgaNaStart) {
    const endDate = lastDayAfterFullMonths(start, 6);

    periods.push({
      regime: "ulga_na_start",
      startDate: start,
      endDate,
      voluntarySickness: false,
      customSocialBaseGrosze: null,
    });

    start = nextDay(endDate);
  }

  if (options.preferential) {
    const endDate = lastDayAfterFullMonths(start, 24);

    periods.push({
      regime: "preferential",
      startDate: start,
      endDate,
      voluntarySickness: false,
      customSocialBaseGrosze: null,
    });

    start = nextDay(endDate);
  }

  periods.push({
    regime: "full",
    startDate: start,
    endDate: null,
    voluntarySickness: false,
    customSocialBaseGrosze: null,
  });

  return periods;
};
