import { BuyerId } from "@ksiega/domain/accounting/buyer";
import type { SaveBuyerInput } from "@ksiega/domain/accounting/buyer";
import { Invoice, InvoiceId } from "@ksiega/domain/accounting/invoice";
import type { InvoiceDraftContent } from "@ksiega/domain/accounting/invoice";
import type { JpkEwpExportRequest } from "@ksiega/domain/accounting/jpk-ewp";
import type {
  FetchKsefInvoicesInput,
  ImportKsefInvoicesInput,
  SaveKsefConnectionInput,
} from "@ksiega/domain/accounting/ksef";
import type { CurrencyCode, IsoDate } from "@ksiega/domain/accounting/money";
import type {
  NewRevenueEntry,
  RevenueEntryId,
  RevenueEntryPatch,
} from "@ksiega/domain/accounting/revenue-entry";
import type { TaxpayerProfileInput } from "@ksiega/domain/accounting/taxpayer-profile";
import type { NewZusPayment, TaxYear, ZusPaymentId } from "@ksiega/domain/accounting/zus-payment";
import type { ReplaceZusPeriodsInput } from "@ksiega/domain/accounting/zus-period";
import { Crypto, Duration, Effect, Option, Schedule } from "effect";
import { Base64Url } from "effect/encoding";
import { AsyncResult, Atom, Reactivity } from "effect/reactivity";

import { clientRuntime } from "../atom-runtime/index.ts";
import { AccountingClient } from "./accounting-client.ts";

const profileKeys = ["taxpayerProfile"];

const revenueKeys = ["revenueEntries", "taxSummary"];

const zusKeys = ["zusPayments", "taxSummary"];

const zusPeriodKeys = ["zusPeriods", "taxSummary"];

const ksefKeys = ["ksefConnection"];

const invoiceKeys = ["invoices"];

const buyerKeys = ["buyers"];

const sentInvoiceKeys = [...invoiceKeys, ...buyerKeys, ...revenueKeys];

// @effect-diagnostics-next-line unstableApiUsage:off -- effect/Crypto is how an id is minted (effect-best-practices defaults.random), and tsconfig.base.json does not list it in allowedUnstableApis yet.
const webCrypto = Crypto.make({
  randomBytes: (size) => globalThis.crypto.getRandomValues(new Uint8Array(size)),
  digest: (algorithm, data) =>
    Effect.map(
      Effect.promise(() => globalThis.crypto.subtle.digest(algorithm, new Uint8Array(data))),
      (digest) => new Uint8Array(digest),
    ),
});

const freshUuid = Effect.orDie(webCrypto.randomUUIDv4());

export const taxpayerProfile = clientRuntime
  .atom(AccountingClient.use((client) => client.getTaxpayerProfile))
  .pipe(Atom.withReactivity(profileKeys));

interface SaveTaxpayerProfileRequest {
  readonly input: TaxpayerProfileInput;
  readonly delayMs: number;
}

export const saveTaxpayerProfile = clientRuntime
  .fn(
    ({ input, delayMs }: SaveTaxpayerProfileRequest) =>
      Effect.sleep(Duration.millis(delayMs)).pipe(
        Effect.andThen(AccountingClient.use((client) => client.saveTaxpayerProfile(input))),
      ),
    { reactivityKeys: [...profileKeys, "taxSummary"] },
  )
  .pipe(Atom.keepAlive);

export const revenueEntries = Atom.family((year: TaxYear) =>
  clientRuntime
    .atom(AccountingClient.use((client) => client.listRevenueEntries(year)))
    .pipe(Atom.withReactivity(revenueKeys)),
);

export const createRevenueEntry = clientRuntime.fn(
  (input: NewRevenueEntry) => AccountingClient.use((client) => client.createRevenueEntry(input)),
  { reactivityKeys: revenueKeys },
);

export const updateRevenueEntry = Atom.family((id: RevenueEntryId) =>
  clientRuntime.fn(
    (patch: RevenueEntryPatch) =>
      AccountingClient.use((client) => client.updateRevenueEntry(id, patch)),
    { reactivityKeys: revenueKeys },
  ),
);

export const removeRevenueEntry = Atom.family((id: RevenueEntryId) =>
  clientRuntime.fn(() => AccountingClient.use((client) => client.removeRevenueEntry(id)), {
    reactivityKeys: revenueKeys,
  }),
);

export const lookupNbpRate = clientRuntime.fn(
  (input: { readonly currency: CurrencyCode; readonly revenueDate: IsoDate }) =>
    AccountingClient.use((client) => client.lookupNbpRate(input.currency, input.revenueDate)),
);

export const zusPayments = Atom.family((year: TaxYear) =>
  clientRuntime
    .atom(AccountingClient.use((client) => client.listZusPayments(year)))
    .pipe(Atom.withReactivity(zusKeys)),
);

export const recordZusPayment = clientRuntime.fn(
  (input: NewZusPayment) => AccountingClient.use((client) => client.recordZusPayment(input)),
  { reactivityKeys: zusKeys },
);

export const removeZusPayment = Atom.family((id: ZusPaymentId) =>
  clientRuntime.fn(() => AccountingClient.use((client) => client.removeZusPayment(id)), {
    reactivityKeys: zusKeys,
  }),
);

export const zusPeriods = clientRuntime
  .atom(AccountingClient.use((client) => client.listZusPeriods))
  .pipe(Atom.withReactivity(zusPeriodKeys));

export const replaceZusPeriods = clientRuntime.fn(
  (input: ReplaceZusPeriodsInput) =>
    AccountingClient.use((client) => client.replaceZusPeriods(input)),
  { reactivityKeys: zusPeriodKeys },
);

export const taxYearSummary = Atom.family((year: TaxYear) =>
  clientRuntime
    .atom(AccountingClient.use((client) => client.getTaxYearSummary(year)))
    .pipe(Atom.withReactivity(["taxSummary"])),
);

export const exportJpkEwp = clientRuntime.fn((request: JpkEwpExportRequest) =>
  AccountingClient.use((client) => client.exportJpkEwp(request)),
);

export const ksefConnection = clientRuntime
  .atom(AccountingClient.use((client) => client.getKsefConnection))
  .pipe(Atom.withReactivity(ksefKeys));

export const saveKsefConnection = clientRuntime.fn(
  (input: SaveKsefConnectionInput) =>
    AccountingClient.use((client) => client.saveKsefConnection(input)),
  { reactivityKeys: ksefKeys },
);

export const removeKsefConnection = clientRuntime.fn(
  () => AccountingClient.use((client) => client.removeKsefConnection),
  { reactivityKeys: ksefKeys },
);

export const fetchKsefInvoices = clientRuntime.fn((input: FetchKsefInvoicesInput) =>
  AccountingClient.use((client) => client.fetchKsefInvoices(input)),
);

export const importKsefInvoices = clientRuntime.fn(
  (input: ImportKsefInvoicesInput) =>
    AccountingClient.use((client) => client.importKsefInvoices(input)),
  { reactivityKeys: revenueKeys },
);

export const invoices = Atom.family((year: TaxYear) =>
  clientRuntime
    .atom(AccountingClient.use((client) => client.listInvoices(year)))
    .pipe(Atom.withReactivity(invoiceKeys)),
);

export const invoice = Atom.family((id: InvoiceId) =>
  clientRuntime
    .atom(AccountingClient.use((client) => client.getInvoice(id)))
    .pipe(Atom.withReactivity(invoiceKeys)),
);

export const newInvoiceId = clientRuntime.fn(() =>
  Effect.map(freshUuid, (id) => InvoiceId.make(id)),
);

export const suggestInvoiceNumber = clientRuntime.fn((issueDate: IsoDate) =>
  AccountingClient.use((client) => client.suggestInvoiceNumber(issueDate)),
);

interface SaveInvoiceDraftRequest {
  readonly content: InvoiceDraftContent;
  readonly delayMs: number;
}

export const saveInvoiceDraft = Atom.family((id: InvoiceId) =>
  clientRuntime
    .fn(
      ({ content, delayMs }: SaveInvoiceDraftRequest) =>
        Effect.sleep(Duration.millis(delayMs)).pipe(
          Effect.andThen(AccountingClient.use((client) => client.saveInvoiceDraft(id, content))),
        ),
      { reactivityKeys: invoiceKeys },
    )
    .pipe(Atom.keepAlive),
);

export const removeInvoiceDraft = Atom.family((id: InvoiceId) =>
  clientRuntime.fn(() => AccountingClient.use((client) => client.removeInvoiceDraft(id)), {
    reactivityKeys: invoiceKeys,
  }),
);

export const invoiceReview = Atom.family((id: InvoiceId) =>
  clientRuntime
    .atom(AccountingClient.use((client) => client.reviewInvoice(id)))
    .pipe(Atom.withReactivity(invoiceKeys)),
);

export const sendInvoice = Atom.family((id: InvoiceId) =>
  clientRuntime.fn(
    (revision: number) => AccountingClient.use((client) => client.sendInvoice(id, revision)),
    { reactivityKeys: sentInvoiceKeys },
  ),
);

export const checkInvoice = Atom.family((id: InvoiceId) =>
  clientRuntime.fn(() => AccountingClient.use((client) => client.checkInvoice(id)), {
    reactivityKeys: sentInvoiceKeys,
  }),
);

const FOLLOW_UP = Schedule.spaced(Duration.seconds(2)).pipe(
  Schedule.upTo({ times: 15 }),
  Schedule.concat(Schedule.spaced(Duration.seconds(5)).pipe(Schedule.upTo({ times: 30 }))),
  Schedule.concat(Schedule.spaced(Duration.seconds(15))),
);

const progressOf = (checked: Invoice): string =>
  Invoice.match(checked, {
    Draft: () => "Draft",
    Sending: ({ lastFailure }) => `Sending ${lastFailure ?? ""}`,
    Processing: ({ lastFailure }) => `Processing ${lastFailure ?? ""}`,
    Accepted: () => "Accepted",
  });

const isOnItsWay = (checked: Invoice): boolean =>
  Invoice.guards.Sending(checked) || Invoice.guards.Processing(checked);

export const followInvoice = Atom.family((id: InvoiceId) =>
  clientRuntime.atom((get) => {
    const check = AccountingClient.use((client) => client.checkInvoice(id)).pipe(
      Effect.tap((checked) => {
        const shown = Option.map(AsyncResult.value(get.once(invoice(id))), progressOf);

        return Option.contains(shown, progressOf(checked))
          ? Effect.void
          : Reactivity.invalidate(sentInvoiceKeys);
      }),
      Effect.map(isOnItsWay),
      Effect.catchTag("AccountingUnavailableError", () => Effect.succeed(true)),
    );

    return Effect.repeat(check, { schedule: FOLLOW_UP, while: (onItsWay) => onItsWay });
  }),
);

export const invoiceXml = Atom.family((id: InvoiceId) =>
  clientRuntime
    .atom(
      Effect.gen(function* () {
        const { fileName, xml } = yield* AccountingClient.use((client) => client.getInvoiceXml(id));
        const bytes = new TextEncoder().encode(xml);
        const digest = yield* Effect.orDie(webCrypto.digest("SHA-256", bytes));

        return { fileName, bytes, sha256Base64Url: Base64Url.encode(digest) };
      }),
    )
    .pipe(Atom.withReactivity(invoiceKeys)),
);

export const buyers = clientRuntime
  .atom(AccountingClient.use((client) => client.listBuyers))
  .pipe(Atom.withReactivity(buyerKeys));

export const saveBuyer = clientRuntime.fn(
  (input: SaveBuyerInput) => AccountingClient.use((client) => client.saveBuyer(input)),
  { reactivityKeys: buyerKeys },
);

export const saveNewBuyer = clientRuntime.fn(
  (details: Omit<SaveBuyerInput, "id">) =>
    Effect.flatMap(freshUuid, (id) =>
      AccountingClient.use((client) => client.saveBuyer({ id: BuyerId.make(id), ...details })),
    ),
  { reactivityKeys: buyerKeys },
);

export const removeBuyer = Atom.family((id: BuyerId) =>
  clientRuntime.fn(() => AccountingClient.use((client) => client.removeBuyer(id)), {
    reactivityKeys: [...buyerKeys, ...invoiceKeys],
  }),
);
