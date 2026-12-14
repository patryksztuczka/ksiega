import type { AccountingClientError } from "@ksiega/client-runtime/accounting";
import type {
  JpkDateRangeInvalidError,
  JpkExportEmptyError,
  KsefApiError,
  KsefAuthenticationError,
  KsefNotConfiguredError,
  NbpRateUnavailableError,
  RevenueEntryNotFoundError,
  TaxpayerProfileRequiredError,
  ZusPaymentNotFoundError,
  ZusPeriodsOverlapError,
} from "@ksiega/domain/accounting/accounting.errors";
import {
  formatExchangeRateScaled,
  formatGroszeDecimal,
  IsoDate,
  LUMP_SUM_RATES,
} from "@ksiega/domain/accounting/money";
import type { LumpSumRate } from "@ksiega/domain/accounting/money";
import type { ExpectedZusMonth, HealthBracket } from "@ksiega/domain/accounting/tax-summary";
import type {
  HealthCalcMethod,
  SettlementPeriod,
} from "@ksiega/domain/accounting/taxpayer-profile";
import { TaxYear } from "@ksiega/domain/accounting/zus-payment";
import type { ZusRegime } from "@ksiega/domain/accounting/zus-period";
import { DateTime, Match } from "effect";
import { AsyncResult } from "effect/reactivity";

import { m } from "../../../paraglide/messages.js";

export type AnyAccountingError =
  | AccountingClientError
  | RevenueEntryNotFoundError
  | ZusPaymentNotFoundError
  | ZusPeriodsOverlapError
  | TaxpayerProfileRequiredError
  | JpkExportEmptyError
  | JpkDateRangeInvalidError
  | NbpRateUnavailableError
  | KsefNotConfiguredError
  | KsefAuthenticationError
  | KsefApiError;

export const SELECTABLE_YEARS: ReadonlyArray<TaxYear> = [
  TaxYear.make(2025),
  TaxYear.make(2026),
  TaxYear.make(2027),
];

export const DEFAULT_TAX_YEAR: TaxYear = TaxYear.make(2026);

export const todayIsoDate = (): IsoDate =>
  IsoDate.make(DateTime.formatIsoDateUtc(DateTime.nowUnsafe()));

export const formatPlnGrosze = (grosze: number): string => {
  const decimal = formatGroszeDecimal(grosze);
  const [integerRaw, fraction = "00"] = decimal.split(".");
  const negative = integerRaw?.startsWith("-") ?? false;
  const digits = (integerRaw ?? "0").replace("-", "");
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/gu, "\u00a0");

  return `${negative ? "-" : ""}${grouped},${fraction}\u00a0zł`;
};

export const formatSignedPlnGrosze = (grosze: number): string =>
  `${grosze > 0 ? "+" : ""}${formatPlnGrosze(grosze)}`;

export const monthBalanceGrosze = (month: ExpectedZusMonth): number =>
  month.socialBalanceGrosze + month.healthBalanceGrosze + month.laborFundBalanceGrosze;

export const balanceTone = (grosze: number): string =>
  grosze < 0 ? "text-destructive" : grosze > 0 ? "text-success" : "text-muted-foreground";

export const formatWholePln = (pln: number): string => {
  const negative = pln < 0;
  const digits = String(Math.abs(Math.trunc(pln)));
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/gu, "\u00a0");

  return `${negative ? "-" : ""}${grouped}\u00a0zł`;
};

export const formatCompactPln = (grosze: number): string => {
  const pln = grosze / 100;
  const magnitude = Math.abs(pln);

  if (magnitude >= 1_000_000) {
    return `${(pln / 1_000_000)
      .toFixed(2)
      .replace(/\.?0+$/u, "")
      .replace(".", ",")}\u00a0mln`;
  }

  if (magnitude >= 1000) {
    return `${(pln / 1000).toFixed(1).replace(/\.0$/u, "").replace(".", ",")}\u00a0tys.`;
  }

  return `${String(Math.round(pln))}\u00a0zł`;
};

export const formatDatePl = (date: string): string => {
  const [year = "", month = "", day = ""] = date.split("-");

  return `${day}.${month}.${year}`;
};

export const daysBetween = (from: IsoDate, to: IsoDate): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export const formatForeignMinor = (minor: number, currency: string): string => {
  const decimal = formatGroszeDecimal(minor).replace(".", ",");

  return `${decimal}\u00a0${currency}`;
};

export const formatRateScaled = (scaled: number): string =>
  formatExchangeRateScaled(scaled).replace(".", ",");

export const formatLumpSumRate = (rate: LumpSumRate): string => `${rate.replace(".", ",")}%`;

export const LUMP_SUM_RATE_OPTIONS = LUMP_SUM_RATES.map((rate) => ({
  value: rate,
  label: formatLumpSumRate(rate),
}));

export const zusRegimeLabel = (regime: ZusRegime): string =>
  Match.value(regime).pipe(
    Match.when("ulga_na_start", () => "Ulga na start"),
    Match.when("preferential", () => "Preferencyjny ZUS"),
    Match.when("maly_zus_plus", () => "Mały ZUS Plus"),
    Match.when("full", () => "Pełny ZUS"),
    Match.exhaustive,
  );

export const ZUS_REGIMES: ReadonlyArray<ZusRegime> = [
  "ulga_na_start",
  "preferential",
  "maly_zus_plus",
  "full",
];

export const settlementPeriodLabel = (period: SettlementPeriod): string =>
  Match.value(period).pipe(
    Match.when("monthly", () => "Miesięcznie"),
    Match.when("quarterly", () => "Kwartalnie"),
    Match.exhaustive,
  );

export const healthCalcMethodLabel = (method: HealthCalcMethod): string =>
  Match.value(method).pipe(
    Match.when("progressive", () => "Progresywna (przychód narastająco w roku)"),
    Match.when("simplified", () => "Uproszczona (przychód z poprzedniego roku)"),
    Match.exhaustive,
  );

export const healthBracketLabel = (bracket: HealthBracket): string =>
  Match.value(bracket).pipe(
    Match.when("up_to_60k", () => "Próg I (do 60 000 zł)"),
    Match.when("60k_to_300k", () => "Próg II (60 000,01 – 300 000 zł)"),
    Match.when("over_300k", () => "Próg III (powyżej 300 000 zł)"),
    Match.exhaustive,
  );

export const MONTH_NAMES_PL: ReadonlyArray<string> = [
  "Styczeń",
  "Luty",
  "Marzec",
  "Kwiecień",
  "Maj",
  "Czerwiec",
  "Lipiec",
  "Sierpień",
  "Wrzesień",
  "Październik",
  "Listopad",
  "Grudzień",
];

export const MONTH_SHORT_PL: ReadonlyArray<string> = [
  "sty",
  "lut",
  "mar",
  "kwi",
  "maj",
  "cze",
  "lip",
  "sie",
  "wrz",
  "paź",
  "lis",
  "gru",
];

export const monthNamePl = (month: number): string =>
  MONTH_NAMES_PL[month - 1] ?? `Miesiąc ${String(month)}`;

export const MONTH_OPTIONS = MONTH_NAMES_PL.map((name, index) => ({
  value: String(index + 1),
  label: name,
}));

export const describeAccountingError = (error: AnyAccountingError): string | undefined =>
  Match.value(error).pipe(
    Match.tag("UnauthorizedError", () => undefined),
    Match.tag("AccountingUnavailableError", ({ reason }) => m.accounting_api_failed({ reason })),
    Match.tag("RevenueEntryNotFoundError", () => m.accounting_entry_not_found()),
    Match.tag("ZusPaymentNotFoundError", () => m.accounting_zus_not_found()),
    Match.tag("ZusPeriodsOverlapError", ({ firstStartDate, secondStartDate }) =>
      m.accounting_zus_periods_overlap({ firstStartDate, secondStartDate }),
    ),
    Match.tag("TaxpayerProfileRequiredError", ({ reason }) => reason),
    Match.tag("JpkExportEmptyError", ({ dateFrom, dateTo }) =>
      m.accounting_jpk_empty({ dateFrom, dateTo }),
    ),
    Match.tag("JpkDateRangeInvalidError", ({ dateFrom, dateTo }) =>
      m.accounting_jpk_bad_range({ dateFrom, dateTo }),
    ),
    Match.tag("NbpRateUnavailableError", ({ reason }) => reason),
    Match.tag("KsefNotConfiguredError", ({ reason }) => reason),
    Match.tag("KsefAuthenticationError", ({ reason }) => reason),
    Match.tag("KsefApiError", ({ reason }) => reason),
    Match.exhaustive,
  );

export const accountingFailureMessage = <A>(
  result: AsyncResult.AsyncResult<A, AnyAccountingError>,
): string | undefined =>
  AsyncResult.matchWithError(result, {
    onInitial: () => undefined,
    onSuccess: () => undefined,
    onError: describeAccountingError,
    onDefect: (defect) => m.accounting_api_failed({ reason: String(defect) }),
  });
