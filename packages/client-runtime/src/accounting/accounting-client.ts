import type {
  BuyerNotFoundError,
  InvoiceIncompleteError,
  InvoiceNotEditableError,
  InvoiceNotFoundError,
  InvoiceNumberTakenError,
  InvoiceRevisionMismatchError,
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
import type { Buyer, BuyerId, BuyerListing, SaveBuyerInput } from "@ksiega/domain/accounting/buyer";
import type {
  Invoice,
  InvoiceDraft,
  InvoiceDraftContent,
  InvoiceId,
  InvoiceReview,
  InvoiceXml,
} from "@ksiega/domain/accounting/invoice";
import type { JpkEwpExport, JpkEwpExportRequest } from "@ksiega/domain/accounting/jpk-ewp";
import type {
  FetchKsefInvoicesInput,
  ImportKsefInvoicesInput,
  KsefConnectionOverview,
  KsefConnectionStatus,
  KsefImportResult,
  KsefStagedInvoice,
  SaveKsefConnectionInput,
} from "@ksiega/domain/accounting/ksef";
import type { CurrencyCode, IsoDate } from "@ksiega/domain/accounting/money";
import type {
  DocumentNumber,
  NbpRateQuote,
  NewRevenueEntry,
  RevenueEntry,
  RevenueEntryId,
  RevenueEntryPatch,
} from "@ksiega/domain/accounting/revenue-entry";
import type { TaxYearSummary } from "@ksiega/domain/accounting/tax-summary";
import type {
  TaxpayerProfile,
  TaxpayerProfileInput,
} from "@ksiega/domain/accounting/taxpayer-profile";
import type {
  NewZusPayment,
  TaxYear,
  ZusPayment,
  ZusPaymentId,
} from "@ksiega/domain/accounting/zus-payment";
import type { ReplaceZusPeriodsInput, ZusPeriod } from "@ksiega/domain/accounting/zus-period";
import { UnauthorizedError } from "@ksiega/domain/identity/authentication.errors";
import { Context, Effect, Schema } from "effect";

import { SessionExpiry } from "../session/index.ts";
import type { AccountingUnavailableError } from "./accounting-client.errors.ts";

export type AccountingClientError = UnauthorizedError | AccountingUnavailableError;

export interface AccountingClientApi {
  readonly getTaxpayerProfile: Effect.Effect<TaxpayerProfile | null, AccountingClientError>;
  readonly saveTaxpayerProfile: (
    input: TaxpayerProfileInput,
  ) => Effect.Effect<TaxpayerProfile, AccountingClientError>;
  readonly listRevenueEntries: (
    year: TaxYear,
  ) => Effect.Effect<ReadonlyArray<RevenueEntry>, AccountingClientError>;
  readonly createRevenueEntry: (
    input: NewRevenueEntry,
  ) => Effect.Effect<RevenueEntry, AccountingClientError>;
  readonly updateRevenueEntry: (
    id: RevenueEntryId,
    patch: RevenueEntryPatch,
  ) => Effect.Effect<RevenueEntry, RevenueEntryNotFoundError | AccountingClientError>;
  readonly removeRevenueEntry: (
    id: RevenueEntryId,
  ) => Effect.Effect<void, RevenueEntryNotFoundError | AccountingClientError>;
  readonly lookupNbpRate: (
    currency: CurrencyCode,
    revenueDate: IsoDate,
  ) => Effect.Effect<NbpRateQuote, NbpRateUnavailableError | AccountingClientError>;
  readonly listZusPayments: (
    year: TaxYear,
  ) => Effect.Effect<ReadonlyArray<ZusPayment>, AccountingClientError>;
  readonly recordZusPayment: (
    input: NewZusPayment,
  ) => Effect.Effect<ZusPayment, AccountingClientError>;
  readonly removeZusPayment: (
    id: ZusPaymentId,
  ) => Effect.Effect<void, ZusPaymentNotFoundError | AccountingClientError>;
  readonly listZusPeriods: Effect.Effect<ReadonlyArray<ZusPeriod>, AccountingClientError>;
  readonly replaceZusPeriods: (
    input: ReplaceZusPeriodsInput,
  ) => Effect.Effect<ReadonlyArray<ZusPeriod>, ZusPeriodsOverlapError | AccountingClientError>;
  readonly getTaxYearSummary: (
    year: TaxYear,
  ) => Effect.Effect<TaxYearSummary, AccountingClientError>;
  readonly exportJpkEwp: (
    request: JpkEwpExportRequest,
  ) => Effect.Effect<
    JpkEwpExport,
    | TaxpayerProfileRequiredError
    | JpkDateRangeInvalidError
    | JpkExportEmptyError
    | AccountingClientError
  >;
  readonly getKsefConnection: Effect.Effect<KsefConnectionOverview, AccountingClientError>;
  readonly saveKsefConnection: (
    input: SaveKsefConnectionInput,
  ) => Effect.Effect<KsefConnectionStatus, KsefNotConfiguredError | AccountingClientError>;
  readonly removeKsefConnection: Effect.Effect<void, AccountingClientError>;
  readonly fetchKsefInvoices: (
    input: FetchKsefInvoicesInput,
  ) => Effect.Effect<
    ReadonlyArray<KsefStagedInvoice>,
    | TaxpayerProfileRequiredError
    | JpkDateRangeInvalidError
    | KsefNotConfiguredError
    | KsefAuthenticationError
    | KsefApiError
    | AccountingClientError
  >;
  readonly importKsefInvoices: (
    input: ImportKsefInvoicesInput,
  ) => Effect.Effect<KsefImportResult, AccountingClientError>;
  readonly listBuyers: Effect.Effect<ReadonlyArray<BuyerListing>, AccountingClientError>;
  readonly saveBuyer: (
    input: SaveBuyerInput,
  ) => Effect.Effect<Buyer, BuyerNotFoundError | AccountingClientError>;
  readonly removeBuyer: (
    id: BuyerId,
  ) => Effect.Effect<void, BuyerNotFoundError | AccountingClientError>;
  readonly listInvoices: (
    year: TaxYear,
  ) => Effect.Effect<ReadonlyArray<Invoice>, AccountingClientError>;
  readonly getInvoice: (
    id: InvoiceId,
  ) => Effect.Effect<Invoice, InvoiceNotFoundError | AccountingClientError>;
  readonly suggestInvoiceNumber: (
    issueDate: IsoDate,
  ) => Effect.Effect<DocumentNumber, AccountingClientError>;
  readonly saveInvoiceDraft: (
    id: InvoiceId,
    content: InvoiceDraftContent,
  ) => Effect.Effect<InvoiceDraft, InvoiceNotEditableError | AccountingClientError>;
  readonly removeInvoiceDraft: (
    id: InvoiceId,
  ) => Effect.Effect<void, InvoiceNotFoundError | InvoiceNotEditableError | AccountingClientError>;
  readonly reviewInvoice: (
    id: InvoiceId,
  ) => Effect.Effect<
    InvoiceReview,
    | InvoiceNotFoundError
    | InvoiceNotEditableError
    | TaxpayerProfileRequiredError
    | NbpRateUnavailableError
    | AccountingClientError
  >;
  readonly sendInvoice: (
    id: InvoiceId,
    revision: number,
  ) => Effect.Effect<
    Invoice,
    | InvoiceNotFoundError
    | InvoiceIncompleteError
    | InvoiceRevisionMismatchError
    | InvoiceNumberTakenError
    | TaxpayerProfileRequiredError
    | KsefNotConfiguredError
    | NbpRateUnavailableError
    | AccountingClientError
  >;
  readonly checkInvoice: (
    id: InvoiceId,
  ) => Effect.Effect<Invoice, InvoiceNotFoundError | AccountingClientError>;
  readonly getInvoiceXml: (
    id: InvoiceId,
  ) => Effect.Effect<InvoiceXml, InvoiceNotFoundError | AccountingClientError>;
}

export class AccountingClient extends Context.Service<AccountingClient, AccountingClientApi>()(
  "ksiega/client-runtime/accounting/AccountingClient",
) {}

const isUnauthorized = Schema.is(UnauthorizedError);

export const reportingSessionExpiry = (client: AccountingClientApi) =>
  Effect.map(SessionExpiry, ({ expire }) => {
    const report = <A, E>(effect: Effect.Effect<A, E>) =>
      Effect.tapError(effect, (error) => (isUnauthorized(error) ? expire : Effect.void));

    return AccountingClient.of({
      getTaxpayerProfile: report(client.getTaxpayerProfile),
      saveTaxpayerProfile: (input) => report(client.saveTaxpayerProfile(input)),
      listRevenueEntries: (year) => report(client.listRevenueEntries(year)),
      createRevenueEntry: (input) => report(client.createRevenueEntry(input)),
      updateRevenueEntry: (id, patch) => report(client.updateRevenueEntry(id, patch)),
      removeRevenueEntry: (id) => report(client.removeRevenueEntry(id)),
      lookupNbpRate: (currency, revenueDate) => report(client.lookupNbpRate(currency, revenueDate)),
      listZusPayments: (year) => report(client.listZusPayments(year)),
      recordZusPayment: (input) => report(client.recordZusPayment(input)),
      removeZusPayment: (id) => report(client.removeZusPayment(id)),
      listZusPeriods: report(client.listZusPeriods),
      replaceZusPeriods: (input) => report(client.replaceZusPeriods(input)),
      getTaxYearSummary: (year) => report(client.getTaxYearSummary(year)),
      exportJpkEwp: (request) => report(client.exportJpkEwp(request)),
      getKsefConnection: report(client.getKsefConnection),
      saveKsefConnection: (input) => report(client.saveKsefConnection(input)),
      removeKsefConnection: report(client.removeKsefConnection),
      fetchKsefInvoices: (input) => report(client.fetchKsefInvoices(input)),
      importKsefInvoices: (input) => report(client.importKsefInvoices(input)),
      listBuyers: report(client.listBuyers),
      saveBuyer: (input) => report(client.saveBuyer(input)),
      removeBuyer: (id) => report(client.removeBuyer(id)),
      listInvoices: (year) => report(client.listInvoices(year)),
      getInvoice: (id) => report(client.getInvoice(id)),
      suggestInvoiceNumber: (issueDate) => report(client.suggestInvoiceNumber(issueDate)),
      saveInvoiceDraft: (id, content) => report(client.saveInvoiceDraft(id, content)),
      removeInvoiceDraft: (id) => report(client.removeInvoiceDraft(id)),
      reviewInvoice: (id) => report(client.reviewInvoice(id)),
      sendInvoice: (id, revision) => report(client.sendInvoice(id, revision)),
      checkInvoice: (id) => report(client.checkInvoice(id)),
      getInvoiceXml: (id) => report(client.getInvoiceXml(id)),
    });
  });
