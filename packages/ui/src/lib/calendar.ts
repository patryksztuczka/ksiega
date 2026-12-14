export interface CalendarDay {
  readonly iso: string;
  readonly day: number;
  readonly inMonth: boolean;
}

export interface YearMonth {
  readonly year: number;
  readonly month: number;
}

interface CivilDate extends YearMonth {
  readonly day: number;
}

const MS_PER_DAY = 86_400_000;

const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

const pad = (value: number, length: number): string => String(value).padStart(length, "0");

const toIso = ({ year, month, day }: CivilDate): string =>
  `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;

const isLeapYear = (year: number): boolean =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const monthLength = ({ year, month }: YearMonth): number =>
  month === 2 && isLeapYear(year) ? 29 : (MONTH_LENGTHS[month - 1] ?? 0);

const toEpochDay = ({ year, month, day }: CivilDate): number => {
  const shiftedYear = month <= 2 ? year - 1 : year;
  const era = Math.floor(shiftedYear / 400);
  const yearOfEra = shiftedYear - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;

  const dayOfEra =
    yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;

  return era * 146_097 + dayOfEra - 719_468;
};

const fromEpochDay = (epochDay: number): CivilDate => {
  const shifted = epochDay + 719_468;
  const era = Math.floor(shifted / 146_097);
  const dayOfEra = shifted - era * 146_097;

  const yearOfEra = Math.floor(
    (dayOfEra -
      Math.floor(dayOfEra / 1460) +
      Math.floor(dayOfEra / 36_524) -
      Math.floor(dayOfEra / 146_096)) /
      365,
  );

  const dayOfYear =
    dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));

  const monthIndex = Math.floor((5 * dayOfYear + 2) / 153);
  const month = monthIndex < 10 ? monthIndex + 3 : monthIndex - 9;

  return {
    year: yearOfEra + era * 400 + (month <= 2 ? 1 : 0),
    month,
    day: dayOfYear - Math.floor((153 * monthIndex + 2) / 5) + 1,
  };
};

const civilOf = (iso: string): CivilDate => ({
  year: Number(iso.slice(0, 4)),
  month: Number(iso.slice(5, 7)),
  day: Number(iso.slice(8, 10)),
});

const fromParts = (date: CivilDate): string | undefined =>
  date.year >= 1900 &&
  date.year <= 2200 &&
  date.month >= 1 &&
  date.month <= 12 &&
  date.day >= 1 &&
  date.day <= monthLength(date)
    ? toIso(date)
    : undefined;

const ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const DAY_FIRST_PATTERN = /^(\d{1,2})[./\- ](\d{1,2})[./\- ](\d{4})$/;

const DIGITS_PATTERN = /^(\d{2})(\d{2})(\d{4})$/;

export const parseIsoDate = (iso: string): string | undefined => {
  const match = ISO_PATTERN.exec(iso);

  return match === null
    ? undefined
    : fromParts({ year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) });
};

export const parseTypedDate = (text: string): string | undefined => {
  const trimmed = text.trim();
  const dayFirst = DAY_FIRST_PATTERN.exec(trimmed) ?? DIGITS_PATTERN.exec(trimmed);

  return dayFirst === null
    ? parseIsoDate(trimmed)
    : fromParts({
        year: Number(dayFirst[3]),
        month: Number(dayFirst[2]),
        day: Number(dayFirst[1]),
      });
};

export const formatTypedDate = (iso: string): string => {
  const match = ISO_PATTERN.exec(iso);

  return match === null ? "" : `${String(match[3])}.${String(match[2])}.${String(match[1])}`;
};

export const yearMonthOf = (iso: string): YearMonth => {
  const { year, month } = civilOf(iso);

  return { year, month };
};

export const firstDayOf = ({ year, month }: YearMonth): string => toIso({ year, month, day: 1 });

export const epochMillis = (iso: string): number => toEpochDay(civilOf(iso)) * MS_PER_DAY;

export const shiftMonth = ({ year, month }: YearMonth, delta: number): YearMonth => {
  const index = year * 12 + (month - 1) + delta;

  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
};

export const shiftDays = (iso: string, delta: number): string =>
  toIso(fromEpochDay(toEpochDay(civilOf(iso)) + delta));

export const shiftMonthsClamped = (iso: string, delta: number): string => {
  const target = shiftMonth(yearMonthOf(iso), delta);

  return toIso({ ...target, day: Math.min(civilOf(iso).day, monthLength(target)) });
};

export const monthGrid = (view: YearMonth): ReadonlyArray<CalendarDay> => {
  const first = firstDayOf(view);
  const mondayOffset = (((toEpochDay(civilOf(first)) + 3) % 7) + 7) % 7;
  const start = shiftDays(first, -mondayOffset);

  return Array.from({ length: 42 }, (_, index) => {
    const iso = shiftDays(start, index);
    const date = civilOf(iso);

    return { iso, day: date.day, inMonth: date.month === view.month };
  });
};

const todayFormat = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export const localToday = (): string => {
  const parts = todayFormat.formatToParts();
  const part = (type: string): number => Number(parts.find((item) => item.type === type)?.value);

  return toIso({ year: part("year"), month: part("month"), day: part("day") });
};
