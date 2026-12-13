import { Schema } from "effect";

import { CurrencyCode, IsoDate } from "./money.ts";
import { RevenueEntryId } from "./revenue-entry.ts";
import { ZusPaymentId } from "./zus-payment.ts";

export class RevenueEntryNotFoundError extends Schema.TaggedError<
  RevenueEntryNotFoundError,
  { readonly brand: unique symbol }
>()("RevenueEntryNotFoundError", { id: RevenueEntryId }) {}

export class ZusPaymentNotFoundError extends Schema.TaggedError<
  ZusPaymentNotFoundError,
  { readonly brand: unique symbol }
>()("ZusPaymentNotFoundError", { id: ZusPaymentId }) {}

export class ZusPeriodsOverlapError extends Schema.TaggedError<
  ZusPeriodsOverlapError,
  { readonly brand: unique symbol }
>()("ZusPeriodsOverlapError", { firstStartDate: IsoDate, secondStartDate: IsoDate }) {}

export class TaxpayerProfileRequiredError extends Schema.TaggedError<
  TaxpayerProfileRequiredError,
  { readonly brand: unique symbol }
>()("TaxpayerProfileRequiredError", { reason: Schema.String }) {}

export class JpkExportEmptyError extends Schema.TaggedError<
  JpkExportEmptyError,
  { readonly brand: unique symbol }
>()("JpkExportEmptyError", { dateFrom: IsoDate, dateTo: IsoDate }) {}

export class JpkDateRangeInvalidError extends Schema.TaggedError<
  JpkDateRangeInvalidError,
  { readonly brand: unique symbol }
>()("JpkDateRangeInvalidError", { dateFrom: IsoDate, dateTo: IsoDate }) {}

export class NbpRateUnavailableError extends Schema.TaggedError<
  NbpRateUnavailableError,
  { readonly brand: unique symbol }
>()("NbpRateUnavailableError", {
  currency: CurrencyCode,
  revenueDate: IsoDate,
  reason: Schema.String,
}) {}

export class KsefNotConfiguredError extends Schema.TaggedError<
  KsefNotConfiguredError,
  { readonly brand: unique symbol }
>()("KsefNotConfiguredError", { reason: Schema.String }) {}

export class KsefAuthenticationError extends Schema.TaggedError<
  KsefAuthenticationError,
  { readonly brand: unique symbol }
>()("KsefAuthenticationError", { reason: Schema.String }) {}

export class KsefApiError extends Schema.TaggedError<
  KsefApiError,
  { readonly brand: unique symbol }
>()("KsefApiError", { reason: Schema.String }) {}
