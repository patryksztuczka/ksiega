import { Schema } from "effect";

import { IsoDate, LumpSumRate, NonNegativeGrosze } from "./money.ts";
import { TaxOfficeCode } from "./tax-offices.ts";

const NIP_WEIGHTS = [6, 5, 7, 2, 3, 4, 5, 6, 7] as const;

export const isValidPolishNip = (value: string): boolean => {
  if (!/^[1-9]((\d[1-9])|([1-9]\d))\d{7}$/u.test(value)) return false;

  let sum = 0;

  for (let index = 0; index < NIP_WEIGHTS.length; index += 1) {
    sum += Number(value[index]) * (NIP_WEIGHTS[index] ?? 0);
  }

  return sum % 11 === Number(value[9]);
};

export const Nip = Schema.String.check(
  Schema.isPattern(/^[1-9]((\d[1-9])|([1-9]\d))\d{7}$/),
  Schema.makeFilter(isValidPolishNip, {
    message: "Invalid Polish NIP checksum",
  }),
).pipe(Schema.brand("Nip"));

export type Nip = typeof Nip.Type;

export const FirstName = Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(30)).pipe(
  Schema.brand("FirstName"),
);

export type FirstName = typeof FirstName.Type;

export const LastName = Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(81)).pipe(
  Schema.brand("LastName"),
);

export type LastName = typeof LastName.Type;

export const ContactEmail = Schema.Trimmed.check(
  Schema.isMinLength(3),
  Schema.isMaxLength(255),
  Schema.isPattern(/^.+@.+$/),
).pipe(Schema.brand("ContactEmail"));

export type ContactEmail = typeof ContactEmail.Type;

export const ContactPhone = Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(16)).pipe(
  Schema.brand("ContactPhone"),
);

export type ContactPhone = typeof ContactPhone.Type;

export const SettlementPeriod = Schema.Literals(["monthly", "quarterly"]);

export type SettlementPeriod = typeof SettlementPeriod.Type;

export const ZusRegime = Schema.Literals([
  "ulga_na_start",
  "preferential",
  "maly_zus_plus",
  "full",
]);

export type ZusRegime = typeof ZusRegime.Type;

export const HealthCalcMethod = Schema.Literals(["progressive", "simplified"]);

export type HealthCalcMethod = typeof HealthCalcMethod.Type;

export const AccidentRateBps = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(67),
  Schema.isLessThanOrEqualTo(333),
).pipe(Schema.brand("AccidentRateBps"));

export type AccidentRateBps = typeof AccidentRateBps.Type;

export const TaxpayerProfileFields = {
  nip: Nip,
  firstName: FirstName,
  lastName: LastName,
  birthDate: IsoDate,
  taxOfficeCode: TaxOfficeCode,
  email: Schema.NullOr(ContactEmail),
  phone: Schema.NullOr(ContactPhone),
  isVatPayer: Schema.Boolean,
  cashBasisPit: Schema.Boolean,
  settlementPeriod: SettlementPeriod,
  defaultRate: LumpSumRate,
  zusRegime: ZusRegime,
  voluntarySickness: Schema.Boolean,
  accidentRateBps: AccidentRateBps,
  customSocialBaseGrosze: Schema.NullOr(NonNegativeGrosze),
  healthCalcMethod: HealthCalcMethod,
  priorYearRevenueGrosze: Schema.NullOr(NonNegativeGrosze),
} as const;

export const TaxpayerProfileInput = Schema.Struct(TaxpayerProfileFields);

export type TaxpayerProfileInput = typeof TaxpayerProfileInput.Type;

export class TaxpayerProfile extends Schema.Class<
  TaxpayerProfile,
  { readonly brand: unique symbol }
>("TaxpayerProfile")({
  ...TaxpayerProfileFields,
  updatedAt: Schema.DateTimeUtcFromString,
}) {}
