import {
  InvoiceNotEditableError,
  InvoiceNotFoundError,
  TaxpayerProfileRequiredError,
} from "@ksiega/domain/accounting/accounting.errors";
import type { NbpRateUnavailableError } from "@ksiega/domain/accounting/accounting.errors";
import {
  completeInvoiceDraft,
  Invoice,
  InvoiceBooking,
  InvoiceReview,
} from "@ksiega/domain/accounting/invoice";
import type {
  BookingSkipReason,
  InvoiceDocument,
  InvoiceDraft,
  InvoiceDraftContent,
  InvoiceId,
  InvoiceIssues,
} from "@ksiega/domain/accounting/invoice";
import type { KsefEnvironment } from "@ksiega/domain/accounting/ksef";
import { Grosze } from "@ksiega/domain/accounting/money";
import type { IsoDate } from "@ksiega/domain/accounting/money";
import { ForeignCurrencyBasis } from "@ksiega/domain/accounting/revenue-entry";
import type { DocumentNumber } from "@ksiega/domain/accounting/revenue-entry";
import type { TaxpayerProfile } from "@ksiega/domain/accounting/taxpayer-profile";
import type { TaxYear } from "@ksiega/domain/accounting/zus-payment";
import type { UserId } from "@ksiega/domain/identity/user";
import { Context, DateTime, Effect, Layer, Option, Result } from "effect";

import { suggestNextInvoiceNumber } from "./invoice-number.ts";
import { InvoiceStore } from "./invoice.store.ts";
import { KsefConnectionStore } from "./ksef-connection.store.ts";
import { NbpRateProvider } from "./nbp-rate-provider.ts";
import { convertForeignMinorToPlnGrosze } from "./tax-calculator.ts";
import { TaxpayerProfileStore } from "./taxpayer-profile.store.ts";

const STORE_READS = 2;

const UNCONNECTED_ENVIRONMENT: KsefEnvironment = "prod";

interface PreparedInvoice {
  readonly document: InvoiceDocument;
  readonly booking: InvoiceBooking;
}

export interface InvoiceServiceApi {
  readonly list: (ownerId: UserId, year: TaxYear) => Effect.Effect<ReadonlyArray<Invoice>>;
  readonly get: (ownerId: UserId, id: InvoiceId) => Effect.Effect<Invoice, InvoiceNotFoundError>;
  readonly suggestNumber: (ownerId: UserId, issueDate: IsoDate) => Effect.Effect<DocumentNumber>;
  readonly saveDraft: (
    ownerId: UserId,
    id: InvoiceId,
    content: InvoiceDraftContent,
  ) => Effect.Effect<InvoiceDraft, InvoiceNotEditableError>;
  readonly removeDraft: (
    ownerId: UserId,
    id: InvoiceId,
  ) => Effect.Effect<void, InvoiceNotFoundError | InvoiceNotEditableError>;
  readonly review: (
    ownerId: UserId,
    id: InvoiceId,
  ) => Effect.Effect<
    InvoiceReview,
    | InvoiceNotFoundError
    | InvoiceNotEditableError
    | TaxpayerProfileRequiredError
    | NbpRateUnavailableError
  >;
}

const earliest = (first: IsoDate, ...rest: ReadonlyArray<IsoDate>): IsoDate =>
  rest.reduce((soonest, date) => (date < soonest ? date : soonest), first);

const revenueDateOf = (
  document: InvoiceDocument,
  profile: TaxpayerProfile,
  environment: KsefEnvironment,
): Result.Result<IsoDate, BookingSkipReason> => {
  if (environment !== "prod") return Result.fail("test_environment");

  if (profile.cashBasisPit) {
    return document.paidOn === null
      ? Result.fail("cash_basis_pit")
      : Result.succeed(document.paidOn);
  }

  return Result.succeed(
    document.paidOn === null
      ? earliest(document.saleDate, document.issueDate)
      : earliest(document.saleDate, document.issueDate, document.paidOn),
  );
};

export class InvoiceService extends Context.Service<InvoiceService, InvoiceServiceApi>()(
  "ksiega/core/accounting/InvoiceService",
  {
    make: Effect.gen(function* () {
      const invoices = yield* InvoiceStore;
      const profiles = yield* TaxpayerProfileStore;
      const connections = yield* KsefConnectionStore;
      const nbp = yield* NbpRateProvider;

      const planBooking = Effect.fn("InvoiceService.planBooking")(function* (
        document: InvoiceDocument,
        revenueDate: IsoDate,
      ) {
        if (document.currency === "PLN") {
          return InvoiceBooking.cases.Planned.make({
            revenueDate,
            lumpSumRate: document.lumpSumRate,
            amountGrosze: Grosze.make(document.totalMinor),
            foreignCurrency: null,
          });
        }

        const quote = yield* nbp.getPrecedingBusinessDayRate(document.currency, revenueDate);

        return InvoiceBooking.cases.Planned.make({
          revenueDate,
          lumpSumRate: document.lumpSumRate,
          amountGrosze: convertForeignMinorToPlnGrosze(
            document.totalMinor,
            quote.exchangeRateScaled,
          ),
          foreignCurrency: new ForeignCurrencyBasis({
            currency: document.currency,
            originalAmountMinor: Grosze.make(document.totalMinor),
            exchangeRateScaled: quote.exchangeRateScaled,
            exchangeRateTable: quote.tableNumber,
            exchangeRateDate: quote.effectiveDate,
          }),
        });
      });

      const prepare = Effect.fn("InvoiceService.prepare")(function* (
        content: InvoiceDraftContent,
        profile: TaxpayerProfile,
        environment: KsefEnvironment,
      ) {
        const completed = completeInvoiceDraft(content, profile);

        if (Result.isFailure(completed)) {
          return Result.fail<InvoiceIssues>(completed.failure);
        }

        const document = completed.success;

        const booking = yield* Result.match(revenueDateOf(document, profile, environment), {
          onFailure: (reason) => Effect.succeed(InvoiceBooking.cases.Skipped.make({ reason })),
          onSuccess: (revenueDate) => planBooking(document, revenueDate),
        });

        return Result.succeed<PreparedInvoice>({ document, booking });
      });

      const findDraft = Effect.fn("InvoiceService.findDraft")(function* (
        ownerId: UserId,
        id: InvoiceId,
      ) {
        const invoice = yield* invoices.find(ownerId, id);

        if (Option.isNone(invoice)) {
          return yield* new InvoiceNotFoundError({ id });
        }

        if (!Invoice.guards.Draft(invoice.value)) {
          return yield* new InvoiceNotEditableError({ id });
        }

        return invoice.value;
      });

      const list = Effect.fn("InvoiceService.list")(function* (ownerId: UserId, year: TaxYear) {
        return yield* invoices.listByOwnerAndYear(ownerId, year);
      });

      const get = Effect.fn("InvoiceService.get")(function* (ownerId: UserId, id: InvoiceId) {
        const invoice = yield* invoices.find(ownerId, id);

        if (Option.isNone(invoice)) {
          return yield* new InvoiceNotFoundError({ id });
        }

        return invoice.value;
      });

      const suggestNumber = Effect.fn("InvoiceService.suggestNumber")(function* (
        ownerId: UserId,
        issueDate: IsoDate,
      ) {
        return suggestNextInvoiceNumber(yield* invoices.latestNumber(ownerId), issueDate);
      });

      const saveDraft = Effect.fn("InvoiceService.saveDraft")(function* (
        ownerId: UserId,
        id: InvoiceId,
        content: InvoiceDraftContent,
      ) {
        const now = yield* DateTime.now;
        const saved = yield* invoices.saveDraft({ ownerId, id, content, now });

        if (Option.isNone(saved)) {
          return yield* new InvoiceNotEditableError({ id });
        }

        return saved.value;
      });

      const removeDraft = Effect.fn("InvoiceService.removeDraft")(function* (
        ownerId: UserId,
        id: InvoiceId,
      ) {
        const removed = yield* invoices.removeDraft(ownerId, id);

        if (!removed) {
          yield* findDraft(ownerId, id);
        }
      });

      const review = Effect.fn("InvoiceService.review")(function* (ownerId: UserId, id: InvoiceId) {
        const draft = yield* findDraft(ownerId, id);

        const [profile, connection] = yield* Effect.all(
          [profiles.findByOwner(ownerId), connections.findByOwner(ownerId)],
          { concurrency: STORE_READS },
        );

        if (Option.isNone(profile)) {
          return yield* new TaxpayerProfileRequiredError({
            reason:
              "Uzupełnij profil podatnika (dane sprzedawcy, adres działalności, rachunek bankowy) przed wystawieniem faktury.",
          });
        }

        const ksefEnvironment = Option.match(connection, {
          onNone: () => null,
          onSome: ({ environment }) => environment,
        });

        const prepared = yield* prepare(
          draft.content,
          profile.value,
          ksefEnvironment ?? UNCONNECTED_ENVIRONMENT,
        );

        return Result.match(prepared, {
          onFailure: (issues) =>
            InvoiceReview.cases.Incomplete.make({ revision: draft.revision, issues }),
          onSuccess: ({ document, booking }) =>
            InvoiceReview.cases.Ready.make({
              revision: draft.revision,
              document,
              booking,
              ksefEnvironment,
            }),
        });
      });

      return { list, get, suggestNumber, saveDraft, removeDraft, review };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
