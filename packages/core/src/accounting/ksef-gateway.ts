import type {
  KsefApiError,
  KsefAuthenticationError,
} from "@ksiega/domain/accounting/accounting.errors";
import type { KsefEnvironment, KsefInvoiceLine } from "@ksiega/domain/accounting/ksef";
import type { CurrencyCode, Grosze, IsoDate } from "@ksiega/domain/accounting/money";
import type { CountryCode } from "@ksiega/domain/accounting/postal-address";
import type {
  CounterpartyTaxId,
  DocumentNumber,
  KsefNumber,
} from "@ksiega/domain/accounting/revenue-entry";
import type { Nip } from "@ksiega/domain/accounting/taxpayer-profile";
import { Context, Data } from "effect";
import type { Effect, Option, Redacted } from "effect";

export interface KsefRemoteInvoice {
  readonly ksefNumber: KsefNumber;
  readonly invoiceNumber: DocumentNumber;
  readonly issueDate: IsoDate;
  readonly revenueDate: IsoDate;
  readonly invoiceType: string;
  readonly counterpartyName: string | null;
  readonly counterpartyCountryCode: CountryCode | null;
  readonly counterpartyTaxId: CounterpartyTaxId | null;
  readonly currency: CurrencyCode;
  readonly netMinor: Grosze;
  readonly grossMinor: Grosze;
  readonly vatMinor: Grosze;
  readonly lines: ReadonlyArray<KsefInvoiceLine>;
}

export interface KsefCredentials {
  readonly environment: KsefEnvironment;
  readonly nip: Nip;
  readonly token: Redacted.Redacted;
}

export interface FetchSalesInvoicesRequest {
  readonly credentials: KsefCredentials;
  readonly dateFrom: IsoDate;
  readonly dateTo: IsoDate;
}

export type KsefSubmitOutcome = Data.TaggedEnum<{
  Taken: { readonly sessionReference: string; readonly invoiceReference: string };
  Refused: { readonly reason: string };
  Unknown: { readonly reason: string };
}>;

export const KsefSubmitOutcome = Data.taggedEnum<KsefSubmitOutcome>();

export type KsefSubmissionStatus = Data.TaggedEnum<{
  Processing: {};
  Accepted: { readonly ksefNumber: KsefNumber };
  Rejected: { readonly code: number; readonly reason: string };
  Duplicate: {
    readonly originalKsefNumber: KsefNumber | null;
    readonly originalSessionReference: string | null;
  };
}>;

export const KsefSubmissionStatus = Data.taggedEnum<KsefSubmissionStatus>();

export interface SubmitInvoiceRequest {
  readonly credentials: KsefCredentials;
  readonly xml: string;
}

export interface CheckSubmissionRequest {
  readonly credentials: KsefCredentials;
  readonly sessionReference: string;
  readonly invoiceReference: string;
}

export interface LocateInvoiceRequest {
  readonly credentials: KsefCredentials;
  readonly number: DocumentNumber;
  readonly issueDate: IsoDate;
  readonly xml: string;
  readonly originalSessionReference: string | null;
}

export interface KsefGatewayApi {
  readonly fetchSalesInvoices: (
    request: FetchSalesInvoicesRequest,
  ) => Effect.Effect<ReadonlyArray<KsefRemoteInvoice>, KsefAuthenticationError | KsefApiError>;
  readonly submitInvoice: (request: SubmitInvoiceRequest) => Effect.Effect<KsefSubmitOutcome>;
  readonly checkSubmission: (
    request: CheckSubmissionRequest,
  ) => Effect.Effect<KsefSubmissionStatus, KsefAuthenticationError | KsefApiError>;
  readonly locateInvoice: (
    request: LocateInvoiceRequest,
  ) => Effect.Effect<Option.Option<KsefNumber>, KsefAuthenticationError | KsefApiError>;
}

export class KsefGateway extends Context.Service<KsefGateway, KsefGatewayApi>()(
  "ksiega/core/accounting/KsefGateway",
) {}
