import { Option, Schema } from "effect";

export const LUMP_SUM_RATES = ["17", "15", "14", "12.5", "12", "10", "8.5", "5.5", "3"] as const;

export const LumpSumRate = Schema.Literals(LUMP_SUM_RATES);

export type LumpSumRate = typeof LumpSumRate.Type;

export const Grosze = Schema.Int.pipe(Schema.brand("Grosze"));

export type Grosze = typeof Grosze.Type;

export const NonNegativeGrosze = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).pipe(
  Schema.brand("NonNegativeGrosze"),
);

export type NonNegativeGrosze = typeof NonNegativeGrosze.Type;

export const IsoDate = Schema.String.check(
  Schema.isPattern(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/),
).pipe(Schema.brand("IsoDate"));

export type IsoDate = typeof IsoDate.Type;

export const CurrencyCode = Schema.String.check(Schema.isPattern(/^[A-Z]{3}$/)).pipe(
  Schema.brand("CurrencyCode"),
);

export type CurrencyCode = typeof CurrencyCode.Type;

export const ExchangeRateScaled = Schema.Int.check(Schema.isGreaterThan(0)).pipe(
  Schema.brand("ExchangeRateScaled"),
);

export type ExchangeRateScaled = typeof ExchangeRateScaled.Type;

export const formatGroszeDecimal = (grosze: number): string => {
  const negative = grosze < 0;
  const absolute = Math.abs(Math.trunc(grosze));
  const whole = Math.floor(absolute / 100);
  const fraction = String(absolute % 100).padStart(2, "0");

  return `${negative ? "-" : ""}${String(whole)}.${fraction}`;
};

export const formatExchangeRateScaled = (scaled: number): string => {
  const absolute = Math.abs(Math.trunc(scaled));
  const whole = Math.floor(absolute / 10_000);
  const fraction = String(absolute % 10_000).padStart(4, "0");

  return `${String(whole)}.${fraction}`;
};

export const parseDecimalToGrosze = (raw: string): Option.Option<number> => {
  const normalized = raw.trim().replace(/\s+/gu, "").replace(",", ".");
  const match = /^(?<sign>-)?(?<whole>\d+)(?:\.(?<fraction>\d{1,2}))?$/u.exec(normalized);

  if (match?.groups === undefined) return Option.none();

  const wholePart = Number(match.groups["whole"] ?? "0");
  const fractionRaw = match.groups["fraction"] ?? "";
  const fractionPart = Number(fractionRaw.padEnd(2, "0"));
  const total = wholePart * 100 + fractionPart;

  if (!Number.isSafeInteger(total)) return Option.none();

  const signed = match.groups["sign"] === "-" ? -total : total;

  return Option.some(Object.is(signed, -0) ? 0 : signed);
};

export const parseDecimalToRateScaled = (raw: string): Option.Option<number> => {
  const normalized = raw.trim().replace(/\s+/gu, "").replace(",", ".");
  const match = /^(?<whole>\d+)(?:\.(?<fraction>\d{1,4}))?$/u.exec(normalized);

  if (match?.groups === undefined) return Option.none();

  const wholePart = Number(match.groups["whole"] ?? "0");
  const fractionRaw = match.groups["fraction"] ?? "";
  const fractionPart = Number(fractionRaw.padEnd(4, "0"));
  const total = wholePart * 10_000 + fractionPart;

  if (!Number.isSafeInteger(total) || total <= 0) return Option.none();

  return Option.some(total);
};
