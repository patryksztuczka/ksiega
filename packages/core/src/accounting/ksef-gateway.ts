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
import { Context } from "effect";
import type { Effect, Redacted } from "effect";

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

export interface KsefGatewayApi {
  readonly fetchSalesInvoices: (
    request: FetchSalesInvoicesRequest,
  ) => Effect.Effect<ReadonlyArray<KsefRemoteInvoice>, KsefAuthenticationError | KsefApiError>;
}

export class KsefGateway extends Context.Service<KsefGateway, KsefGatewayApi>()(
  "ksiega/core/accounting/KsefGateway",
) {}
