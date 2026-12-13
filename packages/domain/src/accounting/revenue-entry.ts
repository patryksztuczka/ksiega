import { Schema } from "effect";

import { CurrencyCode, ExchangeRateScaled, Grosze, IsoDate, LumpSumRate } from "./money.ts";

export const RevenueEntryId = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("RevenueEntryId"),
);

export type RevenueEntryId = typeof RevenueEntryId.Type;

export const DocumentNumber = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(256),
).pipe(Schema.brand("DocumentNumber"));

export type DocumentNumber = typeof DocumentNumber.Type;

export const KSEF_NUMBER_PATTERN =
  /^([1-9]((\d[1-9])|([1-9]\d))\d{7}|M\d{9}|[A-Z]{3}\d{7})-(20[2-9][0-9]|2[1-9][0-9]{2}|[3-9][0-9]{3})(0[1-9]|1[0-2])(0[1-9]|[1-2][0-9]|3[0-1])-([0-9A-F]{6})-?([0-9A-F]{6})-([0-9A-F]{2})$/;

export const KsefNumber = Schema.Trimmed.check(Schema.isPattern(KSEF_NUMBER_PATTERN)).pipe(
  Schema.brand("KsefNumber"),
);

export type KsefNumber = typeof KsefNumber.Type;

export const CountryCode = Schema.Trimmed.check(Schema.isPattern(/^[A-Z]{2}$/)).pipe(
  Schema.brand("CountryCode"),
);

export type CountryCode = typeof CountryCode.Type;

export const CounterpartyTaxId = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(50),
).pipe(Schema.brand("CounterpartyTaxId"));

export type CounterpartyTaxId = typeof CounterpartyTaxId.Type;

export const EntryNotes = Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(256)).pipe(
  Schema.brand("EntryNotes"),
);

export type EntryNotes = typeof EntryNotes.Type;

export class ForeignCurrencyBasis extends Schema.Class<
  ForeignCurrencyBasis,
  { readonly brand: unique symbol }
>("ForeignCurrencyBasis")({
  currency: CurrencyCode,
  originalAmountMinor: Grosze,
  exchangeRateScaled: ExchangeRateScaled,
  exchangeRateTable: Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(64)),
  exchangeRateDate: IsoDate,
}) {}

export class RevenueEntry extends Schema.Class<RevenueEntry, { readonly brand: unique symbol }>(
  "RevenueEntry",
)({
  id: RevenueEntryId,
  entryDate: IsoDate,
  revenueDate: IsoDate,
  documentNumber: DocumentNumber,
  ksefNumber: Schema.NullOr(KsefNumber),
  counterpartyCountryCode: Schema.NullOr(CountryCode),
  counterpartyTaxId: Schema.NullOr(CounterpartyTaxId),
  amountGrosze: Grosze,
  lumpSumRate: LumpSumRate,
  notes: Schema.NullOr(EntryNotes),
  foreignCurrency: Schema.NullOr(ForeignCurrencyBasis),
  createdAt: Schema.DateTimeUtcFromString,
}) {}

export const NewRevenueEntry = Schema.Struct({
  entryDate: IsoDate,
  revenueDate: IsoDate,
  documentNumber: DocumentNumber,
  ksefNumber: Schema.NullOr(KsefNumber),
  counterpartyCountryCode: Schema.NullOr(CountryCode),
  counterpartyTaxId: Schema.NullOr(CounterpartyTaxId),
  amountGrosze: Grosze,
  lumpSumRate: LumpSumRate,
  notes: Schema.NullOr(EntryNotes),
  foreignCurrency: Schema.NullOr(ForeignCurrencyBasis),
});

export type NewRevenueEntry = typeof NewRevenueEntry.Type;

export const RevenueEntryPatch = Schema.Struct({
  entryDate: Schema.optional(IsoDate),
  revenueDate: Schema.optional(IsoDate),
  documentNumber: Schema.optional(DocumentNumber),
  ksefNumber: Schema.optional(Schema.NullOr(KsefNumber)),
  counterpartyCountryCode: Schema.optional(Schema.NullOr(CountryCode)),
  counterpartyTaxId: Schema.optional(Schema.NullOr(CounterpartyTaxId)),
  amountGrosze: Schema.optional(Grosze),
  lumpSumRate: Schema.optional(LumpSumRate),
  notes: Schema.optional(Schema.NullOr(EntryNotes)),
  foreignCurrency: Schema.optional(Schema.NullOr(ForeignCurrencyBasis)),
});

export type RevenueEntryPatch = typeof RevenueEntryPatch.Type;

export class NbpRateQuote extends Schema.Class<NbpRateQuote, { readonly brand: unique symbol }>(
  "NbpRateQuote",
)({
  currency: CurrencyCode,
  exchangeRateScaled: ExchangeRateScaled,
  tableNumber: Schema.String,
  effectiveDate: IsoDate,
}) {}
