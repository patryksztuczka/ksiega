import { implement } from "@ksiega/capability";
import {
  KsefImportService,
  RevenueLedgerService,
  TaxpayerProfileService,
  TaxSummaryService,
} from "@ksiega/core/accounting";
import {
  CreateRevenueEntry,
  ExportJpkEwp,
  FetchKsefInvoices,
  GetKsefConnection,
  GetTaxpayerProfile,
  GetTaxYearSummary,
  ImportKsefInvoices,
  ListRevenueEntries,
  ListZusPayments,
  ListZusPeriods,
  LookupNbpRate,
  RecordZusPayment,
  RemoveKsefConnection,
  RemoveRevenueEntry,
  RemoveZusPayment,
  ReplaceZusPeriods,
  SaveKsefConnection,
  SaveTaxpayerProfile,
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
] as const;
