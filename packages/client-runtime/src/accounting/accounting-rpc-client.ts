import { AccountingRpcs } from "@ksiega/domain/accounting/accounting.contracts";
import { Effect, Layer } from "effect";
import { RpcClient } from "effect/rpc";

import { RpcProtocolLayer } from "../api-origin/index.ts";
import { AccountingUnavailableError } from "./accounting-client.errors.ts";
import { AccountingClient, reportingSessionExpiry } from "./accounting-client.ts";

const unavailable = (error: { readonly message: string }) =>
  Effect.fail(new AccountingUnavailableError({ reason: error.message }));

export const AccountingRpcClientLayer = Layer.effect(
  AccountingClient,
  Effect.gen(function* () {
    const client = yield* RpcClient.make(AccountingRpcs);

    const catchTransport = {
      RpcClientError: unavailable,
      AuthenticationUnavailableError: unavailable,
    } as const;

    return yield* reportingSessionExpiry({
      getTaxpayerProfile: client.getTaxpayerProfile({}).pipe(
        Effect.map(({ profile }) => profile),
        Effect.catchTags(catchTransport),
      ),
      saveTaxpayerProfile: (input) =>
        client.saveTaxpayerProfile(input).pipe(Effect.catchTags(catchTransport)),
      listRevenueEntries: (year) =>
        client.listRevenueEntries({ year }).pipe(
          Effect.map(({ entries }) => entries),
          Effect.catchTags(catchTransport),
        ),
      createRevenueEntry: (input) =>
        client.createRevenueEntry(input).pipe(Effect.catchTags(catchTransport)),
      updateRevenueEntry: (id, patch) =>
        client.updateRevenueEntry({ id, ...patch }).pipe(Effect.catchTags(catchTransport)),
      removeRevenueEntry: (id) =>
        client.removeRevenueEntry({ id }).pipe(Effect.catchTags(catchTransport)),
      lookupNbpRate: (currency, revenueDate) =>
        client.lookupNbpRate({ currency, revenueDate }).pipe(Effect.catchTags(catchTransport)),
      listZusPayments: (year) =>
        client.listZusPayments({ year }).pipe(
          Effect.map(({ payments }) => payments),
          Effect.catchTags(catchTransport),
        ),
      recordZusPayment: (input) =>
        client.recordZusPayment(input).pipe(Effect.catchTags(catchTransport)),
      removeZusPayment: (id) =>
        client.removeZusPayment({ id }).pipe(Effect.catchTags(catchTransport)),
      listZusPeriods: client.listZusPeriods({}).pipe(
        Effect.map(({ periods }) => periods),
        Effect.catchTags(catchTransport),
      ),
      replaceZusPeriods: (input) =>
        client.replaceZusPeriods(input).pipe(
          Effect.map(({ periods }) => periods),
          Effect.catchTags(catchTransport),
        ),
      getTaxYearSummary: (year) =>
        client.getTaxYearSummary({ year }).pipe(Effect.catchTags(catchTransport)),
      exportJpkEwp: (request) =>
        client.exportJpkEwp(request).pipe(Effect.catchTags(catchTransport)),
      getKsefConnection: client.getKsefConnection({}).pipe(Effect.catchTags(catchTransport)),
      saveKsefConnection: (input) =>
        client.saveKsefConnection(input).pipe(Effect.catchTags(catchTransport)),
      removeKsefConnection: client.removeKsefConnection({}).pipe(Effect.catchTags(catchTransport)),
      fetchKsefInvoices: (input) =>
        client.fetchKsefInvoices(input).pipe(
          Effect.map(({ invoices }) => invoices),
          Effect.catchTags(catchTransport),
        ),
      importKsefInvoices: (input) =>
        client.importKsefInvoices(input).pipe(Effect.catchTags(catchTransport)),
      listBuyers: client.listBuyers({}).pipe(
        Effect.map(({ buyers }) => buyers),
        Effect.catchTags(catchTransport),
      ),
      saveBuyer: (input) => client.saveBuyer(input).pipe(Effect.catchTags(catchTransport)),
      removeBuyer: (id) => client.removeBuyer({ id }).pipe(Effect.catchTags(catchTransport)),
      listInvoices: (year) =>
        client.listInvoices({ year }).pipe(
          Effect.map(({ invoices }) => invoices),
          Effect.catchTags(catchTransport),
        ),
      getInvoice: (id) =>
        client.getInvoice({ id }).pipe(
          Effect.map(({ invoice }) => invoice),
          Effect.catchTags(catchTransport),
        ),
      suggestInvoiceNumber: (issueDate) =>
        client.suggestInvoiceNumber({ issueDate }).pipe(
          Effect.map(({ number }) => number),
          Effect.catchTags(catchTransport),
        ),
      saveInvoiceDraft: (id, content) =>
        client.saveInvoiceDraft({ id, content }).pipe(
          Effect.map(({ invoice }) => invoice),
          Effect.catchTags(catchTransport),
        ),
      removeInvoiceDraft: (id) =>
        client.removeInvoiceDraft({ id }).pipe(Effect.catchTags(catchTransport)),
      reviewInvoice: (id) =>
        client.reviewInvoice({ id }).pipe(
          Effect.map(({ review }) => review),
          Effect.catchTags(catchTransport),
        ),
      sendInvoice: (id, revision) =>
        client.sendInvoice({ id, revision }).pipe(
          Effect.map(({ invoice }) => invoice),
          Effect.catchTags(catchTransport),
        ),
      checkInvoice: (id) =>
        client.checkInvoice({ id }).pipe(
          Effect.map(({ invoice }) => invoice),
          Effect.catchTags(catchTransport),
        ),
      getInvoiceXml: (id) => client.getInvoiceXml({ id }).pipe(Effect.catchTags(catchTransport)),
    });
  }),
).pipe(Layer.provide(RpcProtocolLayer));
