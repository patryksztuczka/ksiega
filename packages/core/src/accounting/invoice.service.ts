import {
  InvoiceIncompleteError,
  InvoiceNotEditableError,
  InvoiceNotFoundError,
  InvoiceRevisionMismatchError,
  KsefNotConfiguredError,
  TaxpayerProfileRequiredError,
} from "@ksiega/domain/accounting/accounting.errors";
import type {
  InvoiceNumberTakenError,
  NbpRateUnavailableError,
} from "@ksiega/domain/accounting/accounting.errors";
import { BuyerTaxIdentifier, countryOfEuVatNumber } from "@ksiega/domain/accounting/buyer";
import {
  completeInvoiceDraft,
  draftContentOf,
  Invoice,
  InvoiceBooking,
  InvoiceReview,
} from "@ksiega/domain/accounting/invoice";
import type {
  BookingSkipReason,
  InvoiceBuyer,
  InvoiceDocument,
  InvoiceDraft,
  InvoiceDraftContent,
  InvoiceId,
  InvoiceIssues,
  InvoiceXml,
} from "@ksiega/domain/accounting/invoice";
import type { KsefEnvironment } from "@ksiega/domain/accounting/ksef";
import { Grosze, IsoDate } from "@ksiega/domain/accounting/money";
import { CountryCode } from "@ksiega/domain/accounting/postal-address";
import { CounterpartyTaxId, ForeignCurrencyBasis } from "@ksiega/domain/accounting/revenue-entry";
import type { DocumentNumber, KsefNumber } from "@ksiega/domain/accounting/revenue-entry";
import type { TaxpayerProfile } from "@ksiega/domain/accounting/taxpayer-profile";
import type { TaxYear } from "@ksiega/domain/accounting/zus-payment";
import type { UserId } from "@ksiega/domain/identity/user";
import { Context, DateTime, Duration, Effect, Layer, Option, Result } from "effect";

import { buildFa3InvoiceXml } from "./fa3-invoice.ts";
import { suggestNextInvoiceNumber } from "./invoice-number.ts";
import { InvoiceStore } from "./invoice.store.ts";
import { KsefConnectionStore } from "./ksef-connection.store.ts";
import { KsefGateway, KsefSubmissionStatus, KsefSubmitOutcome } from "./ksef-gateway.ts";
import type { KsefCredentials } from "./ksef-gateway.ts";
import { NbpRateProvider } from "./nbp-rate-provider.ts";
import { RevenueEntryStore } from "./revenue-entry.store.ts";
import { SecretCipher } from "./secret-cipher.ts";
import { convertForeignMinorToPlnGrosze } from "./tax-calculator.ts";
import { TaxpayerProfileStore } from "./taxpayer-profile.store.ts";

const STORE_READS = 2;

const UNCONNECTED_ENVIRONMENT: KsefEnvironment = "prod";

const SUBMISSION_CLAIM = Duration.minutes(2);

const REGISTER_TIME_ZONE = DateTime.zoneMakeNamedUnsafe("Europe/Warsaw");

const KSEF_CONNECTION_MISSING =
  "Brak zapisanego połączenia z KSeF. Zapisz token KSeF 2.0 w ustawieniach połączenia z KSeF.";

const NUMBER_USED_IN_KSEF =
  "KSeF ma już inną fakturę o tym numerze. Zmień numer faktury i wyślij ją ponownie.";

interface PreparedInvoice {
  readonly document: InvoiceDocument;
  readonly booking: InvoiceBooking;
}

type SendingInvoice = typeof Invoice.cases.Sending.Type;

type ProcessingInvoice = typeof Invoice.cases.Processing.Type;

type InvoiceOnItsWay = SendingInvoice | ProcessingInvoice;

interface KsefRefusal {
  readonly code: number | null;
  readonly reason: string;
}

interface Counterparty {
  readonly counterpartyCountryCode: CountryCode | null;
  readonly counterpartyTaxId: CounterpartyTaxId | null;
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
  readonly send: (
    ownerId: UserId,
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
  >;
  readonly check: (ownerId: UserId, id: InvoiceId) => Effect.Effect<Invoice, InvoiceNotFoundError>;
  readonly getXml: (
    ownerId: UserId,
    id: InvoiceId,
  ) => Effect.Effect<InvoiceXml, InvoiceNotFoundError>;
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

const registerDateOf = (instant: DateTime.Utc): IsoDate =>
  IsoDate.make(DateTime.formatIsoDate(DateTime.setZone(instant, REGISTER_TIME_ZONE)));

const counterpartyOf = (buyer: InvoiceBuyer): Counterparty =>
  BuyerTaxIdentifier.match(buyer.taxIdentifier, {
    PolishNip: ({ nip }): Counterparty => ({
      counterpartyCountryCode: CountryCode.make("PL"),
      counterpartyTaxId: CounterpartyTaxId.make(nip),
    }),
    EuVat: ({ number }): Counterparty => ({
      counterpartyCountryCode: CountryCode.make(countryOfEuVatNumber(number)),
      counterpartyTaxId: CounterpartyTaxId.make(number.slice(2)),
    }),
    Foreign: ({ value }): Counterparty => ({
      counterpartyCountryCode: buyer.address.countryCode,
      counterpartyTaxId: value,
    }),
    None: (): Counterparty => ({ counterpartyCountryCode: null, counterpartyTaxId: null }),
  });

const xmlFileNameOf = (number: DocumentNumber): string =>
  `faktura-${number.replaceAll(/[^\p{L}\p{N}._-]+/gu, "-")}.xml`;

const environmentMismatch = (sentTo: KsefEnvironment, connectedTo: KsefEnvironment): string =>
  `Faktura została wysłana do środowiska KSeF „${sentTo}”, a zapisane połączenie wskazuje „${connectedTo}”. Zapisz połączenie ze środowiskiem „${sentTo}”, żeby dokończyć wysyłkę.`;

export class InvoiceService extends Context.Service<InvoiceService, InvoiceServiceApi>()(
  "ksiega/core/accounting/InvoiceService",
  {
    make: Effect.gen(function* () {
      const invoices = yield* InvoiceStore;
      const entries = yield* RevenueEntryStore;
      const profiles = yield* TaxpayerProfileStore;
      const connections = yield* KsefConnectionStore;
      const cipher = yield* SecretCipher;
      const ksef = yield* KsefGateway;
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

      const latest = Effect.fn("InvoiceService.latest")(function* (
        ownerId: UserId,
        invoice: Invoice,
        moved: Option.Option<Invoice>,
      ) {
        if (Option.isSome(moved)) return moved.value;

        return Option.getOrElse(yield* invoices.find(ownerId, invoice.id), () => invoice);
      });

      const credentialsFor = Effect.fn("InvoiceService.credentialsFor")(function* (
        ownerId: UserId,
        invoice: InvoiceOnItsWay,
      ) {
        const connection = yield* connections.findByOwner(ownerId);

        if (Option.isNone(connection)) {
          return Result.fail<string>(KSEF_CONNECTION_MISSING);
        }

        if (connection.value.environment !== invoice.ksefEnvironment) {
          return Result.fail<string>(
            environmentMismatch(invoice.ksefEnvironment, connection.value.environment),
          );
        }

        const token = yield* Effect.result(
          cipher.decrypt({
            ciphertext: connection.value.encryptedToken,
            iv: connection.value.tokenIv,
          }),
        );

        return Result.mapBoth(token, {
          onFailure: ({ reason }) => reason,
          onSuccess: (decrypted): KsefCredentials => ({
            environment: invoice.ksefEnvironment,
            nip: invoice.document.seller.nip,
            token: decrypted,
          }),
        });
      });

      const noteFailure = Effect.fn("InvoiceService.noteFailure")(function* (
        ownerId: UserId,
        invoice: InvoiceOnItsWay,
        reason: string,
      ) {
        const noted = yield* invoices.recordFailure({ ownerId, id: invoice.id, reason });

        return yield* latest(ownerId, invoice, noted);
      });

      const reopen = Effect.fn("InvoiceService.reopen")(function* (
        ownerId: UserId,
        invoice: InvoiceOnItsWay,
        refusal: KsefRefusal,
      ) {
        const rejectedAt = yield* DateTime.now;

        const reopened = yield* invoices.reject({
          ownerId,
          id: invoice.id,
          content: draftContentOf(invoice),
          rejection: { code: refusal.code, reason: refusal.reason, rejectedAt },
        });

        return yield* latest(ownerId, invoice, reopened);
      });

      const settle = Effect.fn("InvoiceService.settle")(function* (
        ownerId: UserId,
        invoice: ProcessingInvoice,
        ksefNumber: KsefNumber,
      ) {
        const now = yield* DateTime.now;
        const { booking, document } = invoice;

        if (InvoiceBooking.guards.Planned(booking)) {
          yield* entries.bookInvoiceOnce({
            ownerId,
            invoiceId: invoice.id,
            entry: {
              entryDate: registerDateOf(now),
              revenueDate: booking.revenueDate,
              documentNumber: document.number,
              ksefNumber,
              ...counterpartyOf(document.buyer),
              amountGrosze: booking.amountGrosze,
              lumpSumRate: booking.lumpSumRate,
              notes: null,
              foreignCurrency: booking.foreignCurrency,
            },
            createdAt: now,
          });
        }

        const accepted = yield* invoices.accept({
          ownerId,
          id: invoice.id,
          ksefNumber,
          acceptedAt: now,
        });

        return yield* latest(ownerId, invoice, accepted);
      });

      const submit = Effect.fn("InvoiceService.submit")(function* (
        ownerId: UserId,
        invoice: SendingInvoice,
      ) {
        const credentials = yield* credentialsFor(ownerId, invoice);

        if (Result.isFailure(credentials)) {
          return yield* noteFailure(ownerId, invoice, credentials.failure);
        }

        const claimedAt = yield* DateTime.now;

        const xml = yield* invoices.claimSubmission({
          ownerId,
          id: invoice.id,
          now: claimedAt,
          staleBefore: DateTime.subtractDuration(claimedAt, SUBMISSION_CLAIM),
        });

        if (Option.isNone(xml)) {
          return yield* latest(ownerId, invoice, Option.none());
        }

        const outcome = yield* ksef.submitInvoice({
          credentials: credentials.success,
          xml: xml.value,
        });

        return yield* KsefSubmitOutcome.$match(outcome, {
          Taken: ({ sessionReference, invoiceReference }) =>
            Effect.gen(function* () {
              const submittedAt = yield* DateTime.now;

              const submitted = yield* invoices.recordSubmission({
                ownerId,
                id: invoice.id,
                submission: { sessionReference, invoiceReference, submittedAt },
              });

              return yield* latest(ownerId, invoice, submitted);
            }),
          Refused: ({ reason }) => reopen(ownerId, invoice, { code: null, reason }),
          Unknown: ({ reason }) => noteFailure(ownerId, invoice, reason),
        });
      });

      const settleDuplicate = Effect.fn("InvoiceService.settleDuplicate")(function* (
        ownerId: UserId,
        invoice: ProcessingInvoice,
        credentials: KsefCredentials,
        originalSessionReference: string | null,
      ) {
        const xml = yield* invoices.findXml(ownerId, invoice.id);

        if (Option.isNone(xml)) {
          return yield* latest(ownerId, invoice, Option.none());
        }

        const located = yield* Effect.result(
          ksef.locateInvoice({
            credentials,
            number: invoice.document.number,
            issueDate: invoice.document.issueDate,
            xml: xml.value,
            originalSessionReference,
          }),
        );

        if (Result.isFailure(located)) {
          return yield* noteFailure(ownerId, invoice, located.failure.reason);
        }

        return yield* Option.match(located.success, {
          onNone: () => reopen(ownerId, invoice, { code: null, reason: NUMBER_USED_IN_KSEF }),
          onSome: (ksefNumber) => settle(ownerId, invoice, ksefNumber),
        });
      });

      const follow = Effect.fn("InvoiceService.follow")(function* (
        ownerId: UserId,
        invoice: ProcessingInvoice,
      ) {
        const credentials = yield* credentialsFor(ownerId, invoice);

        if (Result.isFailure(credentials)) {
          return yield* noteFailure(ownerId, invoice, credentials.failure);
        }

        const status = yield* Effect.result(
          ksef.checkSubmission({
            credentials: credentials.success,
            sessionReference: invoice.submission.sessionReference,
            invoiceReference: invoice.submission.invoiceReference,
          }),
        );

        if (Result.isFailure(status)) {
          return yield* noteFailure(ownerId, invoice, status.failure.reason);
        }

        return yield* KsefSubmissionStatus.$match(status.success, {
          Processing: () => Effect.succeed<Invoice>(invoice),
          Accepted: ({ ksefNumber }) => settle(ownerId, invoice, ksefNumber),
          Rejected: (refusal) => reopen(ownerId, invoice, refusal),
          Duplicate: ({ originalSessionReference }) =>
            settleDuplicate(ownerId, invoice, credentials.success, originalSessionReference),
        });
      });

      const advance = (ownerId: UserId, invoice: Invoice): Effect.Effect<Invoice> =>
        Invoice.match(invoice, {
          Draft: (draft) => Effect.succeed<Invoice>(draft),
          Sending: (sending) => submit(ownerId, sending),
          Processing: (processing) => follow(ownerId, processing),
          Accepted: (accepted) => Effect.succeed<Invoice>(accepted),
        });

      const freeze = Effect.fn("InvoiceService.freeze")(function* (
        ownerId: UserId,
        draft: InvoiceDraft,
      ) {
        const [profile, connection] = yield* Effect.all(
          [profiles.findByOwner(ownerId), connections.findByOwner(ownerId)],
          { concurrency: STORE_READS },
        );

        if (Option.isNone(profile)) {
          return yield* new TaxpayerProfileRequiredError({
            reason:
              "Uzupełnij profil podatnika (dane sprzedawcy, adres działalności, rachunek bankowy) przed wysłaniem faktury.",
          });
        }

        if (Option.isNone(connection)) {
          return yield* new KsefNotConfiguredError({ reason: KSEF_CONNECTION_MISSING });
        }

        yield* cipher.decrypt({
          ciphertext: connection.value.encryptedToken,
          iv: connection.value.tokenIv,
        });

        const prepared = yield* prepare(draft.content, profile.value, connection.value.environment);

        if (Result.isFailure(prepared)) {
          return yield* new InvoiceIncompleteError({ id: draft.id, issues: prepared.failure });
        }

        const now = yield* DateTime.now;
        const { document, booking } = prepared.success;

        return yield* invoices.freeze({
          ownerId,
          id: draft.id,
          revision: draft.revision,
          document,
          booking,
          xml: buildFa3InvoiceXml(document, now),
          ksefEnvironment: connection.value.environment,
          now,
        });
      });

      const send = Effect.fn("InvoiceService.send")(function* (
        ownerId: UserId,
        id: InvoiceId,
        revision: number,
      ) {
        const invoice = yield* get(ownerId, id);

        if (!Invoice.guards.Draft(invoice)) {
          return yield* advance(ownerId, invoice);
        }

        if (invoice.revision !== revision) {
          return yield* new InvoiceRevisionMismatchError({
            id,
            currentRevision: invoice.revision,
          });
        }

        const frozen = yield* freeze(ownerId, invoice);

        if (Option.isSome(frozen)) {
          return yield* advance(ownerId, frozen.value);
        }

        const changed = yield* get(ownerId, id);

        if (Invoice.guards.Draft(changed)) {
          return yield* new InvoiceRevisionMismatchError({
            id,
            currentRevision: changed.revision,
          });
        }

        return yield* advance(ownerId, changed);
      });

      const check = Effect.fn("InvoiceService.check")(function* (ownerId: UserId, id: InvoiceId) {
        return yield* advance(ownerId, yield* get(ownerId, id));
      });

      const getXml = Effect.fn("InvoiceService.getXml")(function* (ownerId: UserId, id: InvoiceId) {
        const invoice = yield* get(ownerId, id);
        const xml = yield* invoices.findXml(ownerId, id);

        if (Invoice.guards.Draft(invoice) || Option.isNone(xml)) {
          return yield* new InvoiceNotFoundError({ id });
        }

        return { fileName: xmlFileNameOf(invoice.document.number), xml: xml.value };
      });

      return { list, get, suggestNumber, saveDraft, removeDraft, review, send, check, getXml };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
