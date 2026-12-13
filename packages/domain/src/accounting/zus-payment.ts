import { Schema } from "effect";

import { IsoDate, NonNegativeGrosze } from "./money.ts";
import { EntryNotes } from "./revenue-entry.ts";

export const ZusPaymentId = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("ZusPaymentId"));

export type ZusPaymentId = typeof ZusPaymentId.Type;

export const TaxYear = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(2020),
  Schema.isLessThanOrEqualTo(2050),
).pipe(Schema.brand("TaxYear"));

export type TaxYear = typeof TaxYear.Type;

export const CalendarMonth = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(1),
  Schema.isLessThanOrEqualTo(12),
).pipe(Schema.brand("CalendarMonth"));

export type CalendarMonth = typeof CalendarMonth.Type;

export class ZusPayment extends Schema.Class<ZusPayment, { readonly brand: unique symbol }>(
  "ZusPayment",
)({
  id: ZusPaymentId,
  paymentDate: IsoDate,
  contributionYear: TaxYear,
  contributionMonth: CalendarMonth,
  socialGrosze: NonNegativeGrosze,
  healthGrosze: NonNegativeGrosze,
  laborFundGrosze: NonNegativeGrosze,
  notes: Schema.NullOr(EntryNotes),
  createdAt: Schema.DateTimeUtcFromString,
}) {}

export const NewZusPayment = Schema.Struct({
  paymentDate: IsoDate,
  contributionYear: TaxYear,
  contributionMonth: CalendarMonth,
  socialGrosze: NonNegativeGrosze,
  healthGrosze: NonNegativeGrosze,
  laborFundGrosze: NonNegativeGrosze,
  notes: Schema.NullOr(EntryNotes),
});

export type NewZusPayment = typeof NewZusPayment.Type;
