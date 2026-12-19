import { implement } from "@ksiega/capability";
import {
  BuyerService,
  InvoiceService,
  KsefImportService,
  RevenueLedgerService,
  TaxpayerProfileService,
  TaxSummaryService,
} from "@ksiega/core/accounting";
import {
  CheckInvoice,
  CreateRevenueEntry,
  ExportJpkEwp,
  FetchKsefInvoices,
  GetInvoice,
  GetInvoiceXml,
  GetKsefConnection,
  GetTaxpayerProfile,
  GetTaxYearSummary,
  ImportKsefInvoices,
  ListBuyers,
  ListInvoices,
  ListRevenueEntries,
  ListZusPayments,
  ListZusPeriods,
  LookupNbpRate,
  RecordZusPayment,
  RemoveBuyer,
  RemoveInvoiceDraft,
  RemoveKsefConnection,
  RemoveRevenueEntry,
  RemoveZusPayment,
  ReplaceZusPeriods,
  ReviewInvoice,
  SaveBuyer,
  SaveInvoiceDraft,
  SaveKsefConnection,
  SaveTaxpayerProfile,
  SendInvoice,
  SuggestInvoiceNumber,
  UpdateRevenueEntry,
} from "@ksiega/domain/accounting/accounting.contracts";
import { CurrentUser } from "@ksiega/domain/identity/current-user";
import { Effect } from "effect";

export const AccountingCapabilities = [
  implement(GetTaxpayerProfile, () =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const profiles = yield* TaxpayerProfileService;

      return { profile: yield* profiles.get(user.id) };
    }),
  ),
  implement(SaveTaxpayerProfile, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const profiles = yield* TaxpayerProfileService;

      return yield* profiles.save(user.id, input);
    }),
  ),
  implement(ListRevenueEntries, ({ year }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const ledger = yield* RevenueLedgerService;

      return { entries: yield* ledger.list(user.id, year) };
    }),
  ),
  implement(CreateRevenueEntry, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const ledger = yield* RevenueLedgerService;

      return yield* ledger.create(user.id, input);
    }),
  ),
  implement(UpdateRevenueEntry, ({ id, ...patch }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const ledger = yield* RevenueLedgerService;

      return yield* ledger.update(user.id, id, patch);
    }),
  ),
  implement(RemoveRevenueEntry, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const ledger = yield* RevenueLedgerService;

      return yield* ledger.remove(user.id, id);
    }),
  ),
  implement(LookupNbpRate, ({ currency, revenueDate }) =>
    Effect.gen(function* () {
      const ledger = yield* RevenueLedgerService;

      return yield* ledger.lookupNbpRate(currency, revenueDate);
    }),
  ),
  implement(ListZusPayments, ({ year }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const summary = yield* TaxSummaryService;

      return { payments: yield* summary.listZusPayments(user.id, year) };
    }),
  ),
  implement(RecordZusPayment, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const summary = yield* TaxSummaryService;

      return yield* summary.recordZusPayment(user.id, input);
    }),
  ),
  implement(RemoveZusPayment, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const summary = yield* TaxSummaryService;

      return yield* summary.removeZusPayment(user.id, id);
    }),
  ),
  implement(ListZusPeriods, () =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const summary = yield* TaxSummaryService;

      return { periods: yield* summary.listZusPeriods(user.id) };
    }),
  ),
  implement(ReplaceZusPeriods, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const summary = yield* TaxSummaryService;

      return { periods: yield* summary.replaceZusPeriods(user.id, input) };
    }),
  ),
  implement(GetTaxYearSummary, ({ year }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const summary = yield* TaxSummaryService;

      return yield* summary.getTaxYearSummary(user.id, year);
    }),
  ),
  implement(ExportJpkEwp, (request) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const ledger = yield* RevenueLedgerService;

      return yield* ledger.exportJpkEwp(user.id, request);
    }),
  ),
  implement(GetKsefConnection, () =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const ksef = yield* KsefImportService;

      return yield* ksef.getConnection(user.id);
    }),
  ),
  implement(SaveKsefConnection, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const ksef = yield* KsefImportService;

      return yield* ksef.saveConnection(user.id, input);
    }),
  ),
  implement(RemoveKsefConnection, () =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const ksef = yield* KsefImportService;

      return yield* ksef.removeConnection(user.id);
    }),
  ),
  implement(FetchKsefInvoices, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const ksef = yield* KsefImportService;

      return { invoices: yield* ksef.fetchInvoices(user.id, input) };
    }),
  ),
  implement(ImportKsefInvoices, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const ksef = yield* KsefImportService;

      return yield* ksef.importInvoices(user.id, input);
    }),
  ),
  implement(ListBuyers, () =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const buyers = yield* BuyerService;

      return { buyers: yield* buyers.list(user.id) };
    }),
  ),
  implement(SaveBuyer, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const buyers = yield* BuyerService;

      return yield* buyers.save(user.id, input);
    }),
  ),
  implement(RemoveBuyer, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const buyers = yield* BuyerService;

      return yield* buyers.remove(user.id, id);
    }),
  ),
  implement(ListInvoices, ({ year }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const invoices = yield* InvoiceService;

      return { invoices: yield* invoices.list(user.id, year) };
    }),
  ),
  implement(GetInvoice, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const invoices = yield* InvoiceService;

      return { invoice: yield* invoices.get(user.id, id) };
    }),
  ),
  implement(SuggestInvoiceNumber, ({ issueDate }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const invoices = yield* InvoiceService;

      return { number: yield* invoices.suggestNumber(user.id, issueDate) };
    }),
  ),
  implement(SaveInvoiceDraft, ({ id, content }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const invoices = yield* InvoiceService;

      return { invoice: yield* invoices.saveDraft(user.id, id, content) };
    }),
  ),
  implement(RemoveInvoiceDraft, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const invoices = yield* InvoiceService;

      return yield* invoices.removeDraft(user.id, id);
    }),
  ),
  implement(ReviewInvoice, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const invoices = yield* InvoiceService;

      return { review: yield* invoices.review(user.id, id) };
    }),
  ),
  implement(SendInvoice, ({ id, revision }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const invoices = yield* InvoiceService;

      return { invoice: yield* invoices.send(user.id, id, revision) };
    }),
  ),
  implement(CheckInvoice, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const invoices = yield* InvoiceService;

      return { invoice: yield* invoices.check(user.id, id) };
    }),
  ),
  implement(GetInvoiceXml, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const invoices = yield* InvoiceService;

      return yield* invoices.getXml(user.id, id);
    }),
  ),
] as const;
