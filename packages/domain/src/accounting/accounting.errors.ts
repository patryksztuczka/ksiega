import { Schema } from "effect";

import { BuyerId } from "./buyer.ts";
import { InvoiceId, InvoiceIssue } from "./invoice.ts";
import { CurrencyCode, IsoDate } from "./money.ts";
import { DocumentNumber, RevenueEntryId } from "./revenue-entry.ts";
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

export class BuyerNotFoundError extends Schema.TaggedError<
  BuyerNotFoundError,
  { readonly brand: unique symbol }
>()("BuyerNotFoundError", { id: BuyerId }) {}

export class InvoiceNotFoundError extends Schema.TaggedError<
  InvoiceNotFoundError,
  { readonly brand: unique symbol }
>()("InvoiceNotFoundError", { id: InvoiceId }) {}

export class InvoiceNotEditableError extends Schema.TaggedError<
  InvoiceNotEditableError,
  { readonly brand: unique symbol }
>()("InvoiceNotEditableError", { id: InvoiceId }) {}

export class InvoiceIncompleteError extends Schema.TaggedError<
  InvoiceIncompleteError,
  { readonly brand: unique symbol }
>()("InvoiceIncompleteError", { id: InvoiceId, issues: Schema.NonEmptyArray(InvoiceIssue) }) {}

export class InvoiceRevisionMismatchError extends Schema.TaggedError<
  InvoiceRevisionMismatchError,
  { readonly brand: unique symbol }
>()("InvoiceRevisionMismatchError", { id: InvoiceId, currentRevision: Schema.Int }) {}

export class InvoiceNumberTakenError extends Schema.TaggedError<
  InvoiceNumberTakenError,
  { readonly brand: unique symbol }
>()("InvoiceNumberTakenError", { number: DocumentNumber }) {}
