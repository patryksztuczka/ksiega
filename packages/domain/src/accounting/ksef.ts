import { Schema } from "effect";

import { CurrencyCode, ExchangeRateScaled, Grosze, IsoDate, LumpSumRate } from "./money.ts";
import { CountryCode } from "./postal-address.ts";
import {
  CounterpartyTaxId,
  DocumentNumber,
  EntryNotes,
  ForeignCurrencyBasis,
  KsefNumber,
  RevenueEntry,
} from "./revenue-entry.ts";

export const KsefEnvironment = Schema.Literals(["test", "demo", "prod"]);

export type KsefEnvironment = typeof KsefEnvironment.Type;

export const KsefTokenInput = Schema.Trimmed.check(
  Schema.isMinLength(8),
  Schema.isMaxLength(512),
).pipe(Schema.brand("KsefTokenInput"));

export type KsefTokenInput = typeof KsefTokenInput.Type;

export class KsefConnectionStatus extends Schema.Class<
  KsefConnectionStatus,
  { readonly brand: unique symbol }
>("KsefConnectionStatus")({
  environment: KsefEnvironment,
  tokenHint: Schema.String,
  updatedAt: Schema.DateTimeUtcFromString,
}) {}

export const KsefConnectionOverview = Schema.Struct({
  connection: Schema.NullOr(KsefConnectionStatus),
  encryptionConfigured: Schema.Boolean,
});

export type KsefConnectionOverview = typeof KsefConnectionOverview.Type;

export const SaveKsefConnectionInput = Schema.Struct({
  environment: KsefEnvironment,
  token: KsefTokenInput,
});

export type SaveKsefConnectionInput = typeof SaveKsefConnectionInput.Type;

export const FetchKsefInvoicesInput = Schema.Struct({
  dateFrom: IsoDate,
  dateTo: IsoDate,
});

export type FetchKsefInvoicesInput = typeof FetchKsefInvoicesInput.Type;

export class KsefInvoiceLine extends Schema.Class<
  KsefInvoiceLine,
  { readonly brand: unique symbol }
>("KsefInvoiceLine")({
  name: Schema.String,
  netGrosze: Grosze,
  grossGrosze: Grosze,
}) {}

export class KsefStagedInvoice extends Schema.Class<
  KsefStagedInvoice,
  { readonly brand: unique symbol }
>("KsefStagedInvoice")({
  ksefNumber: KsefNumber,
  invoiceNumber: DocumentNumber,
  issueDate: IsoDate,
  revenueDate: IsoDate,
  invoiceType: Schema.String,
  counterpartyName: Schema.NullOr(Schema.String),
  counterpartyCountryCode: Schema.NullOr(CountryCode),
  counterpartyTaxId: Schema.NullOr(CounterpartyTaxId),
  currency: CurrencyCode,
  netMinor: Grosze,
  grossMinor: Grosze,
  vatMinor: Grosze,
  suggestedAmountPlnGrosze: Grosze,
  exchangeRateScaled: Schema.NullOr(ExchangeRateScaled),
  exchangeRateTable: Schema.NullOr(Schema.String),
  exchangeRateDate: Schema.NullOr(IsoDate),
  lines: Schema.Array(KsefInvoiceLine),
  alreadyBooked: Schema.Boolean,
}) {}

export const KsefImportAllocation = Schema.Struct({
  lumpSumRate: LumpSumRate,
  amountGrosze: Grosze,
  notes: Schema.NullOr(EntryNotes),
});

export type KsefImportAllocation = typeof KsefImportAllocation.Type;

export const KsefImportItem = Schema.Struct({
  ksefNumber: KsefNumber,
  documentNumber: DocumentNumber,
  entryDate: IsoDate,
  revenueDate: IsoDate,
  counterpartyCountryCode: Schema.NullOr(CountryCode),
  counterpartyTaxId: Schema.NullOr(CounterpartyTaxId),
  foreignCurrency: Schema.NullOr(ForeignCurrencyBasis),
  allocations: Schema.Array(KsefImportAllocation).check(Schema.isMinLength(1)),
});

export type KsefImportItem = typeof KsefImportItem.Type;

export const ImportKsefInvoicesInput = Schema.Struct({
  items: Schema.Array(KsefImportItem).check(Schema.isMinLength(1)),
});

export type ImportKsefInvoicesInput = typeof ImportKsefInvoicesInput.Type;

export const KsefImportResult = Schema.Struct({
  created: Schema.Array(RevenueEntry),
  skippedKsefNumbers: Schema.Array(KsefNumber),
});

export type KsefImportResult = typeof KsefImportResult.Type;
