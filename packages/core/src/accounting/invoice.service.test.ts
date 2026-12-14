import { assert, layer } from "@effect/vitest";
import { NbpRateUnavailableError } from "@ksiega/domain/accounting/accounting.errors";
import {
  completeInvoiceDraft,
  Invoice,
  InvoiceBooking,
  InvoiceId,
  InvoiceIssue,
  InvoiceReview,
} from "@ksiega/domain/accounting/invoice";
import type { InvoiceDraftContent } from "@ksiega/domain/accounting/invoice";
import type { KsefEnvironment } from "@ksiega/domain/accounting/ksef";
import { CurrencyCode, ExchangeRateScaled, Grosze, IsoDate } from "@ksiega/domain/accounting/money";
import {
  DocumentNumber,
  ForeignCurrencyBasis,
  NbpRateQuote,
} from "@ksiega/domain/accounting/revenue-entry";
import type { TaxpayerProfile } from "@ksiega/domain/accounting/taxpayer-profile";
import { TaxYear } from "@ksiega/domain/accounting/zus-payment";
import { UserId } from "@ksiega/domain/identity/user";
import { DateTime, Effect, Layer, Option, Result } from "effect";

import { draftContent, sellerProfile } from "./invoice.samples.ts";
import { InvoiceService } from "./invoice.service.ts";
import { InvoiceStore } from "./invoice.store.ts";
import { KsefConnectionStore } from "./ksef-connection.store.ts";
import { KsefGateway } from "./ksef-gateway.ts";
import { NbpRateProvider } from "./nbp-rate-provider.ts";
import { RevenueEntryStore } from "./revenue-entry.store.ts";
import { SecretCipher } from "./secret-cipher.ts";
import { TaxpayerProfileStore } from "./taxpayer-profile.store.ts";

const alice = UserId.make("user-alice");

const bob = UserId.make("user-bob");

const savedAt = DateTime.makeUnsafe("2026-12-14T10:00:00.000Z");

const id = (index: number) =>
  InvoiceId.make(`00000000-0000-4000-8000-${String(index).padStart(12, "0")}`);

const eur = CurrencyCode.make("EUR");

const ids = {
  unpaid: id(1),
  issuedBeforeSale: id(2),
  paidInAdvance: id(3),
  paidLate: id(4),
  inEuro: id(5),
  inEuroPaidLate: id(6),
  inEuroWithoutRate: id(7),
  incomplete: id(8),
  sent: id(9),
  missing: id(10),
} as const;

const drafts: ReadonlyArray<readonly [InvoiceId, number, InvoiceDraftContent]> = [
  [ids.unpaid, 3, draftContent()],
  [
    ids.issuedBeforeSale,
    1,
    draftContent({ issueDate: IsoDate.make("2026-12-08"), saleDate: IsoDate.make("2026-12-20") }),
  ],
  [ids.paidInAdvance, 1, draftContent({ paidOn: IsoDate.make("2026-12-01") })],
  [ids.paidLate, 1, draftContent({ paidOn: IsoDate.make("2026-12-27") })],
  [ids.inEuro, 1, draftContent({ currency: eur })],
  [ids.inEuroPaidLate, 1, draftContent({ currency: eur, paidOn: IsoDate.make("2026-12-27") })],
  [ids.inEuroWithoutRate, 1, draftContent({ currency: eur, saleDate: IsoDate.make("2026-12-05") })],
  [ids.incomplete, 7, draftContent({ number: null, items: [] })],
];

const sentInvoice = Invoice.cases.Sending.make({
  id: ids.sent,
  buyerId: null,
  document: Result.getOrThrow(completeInvoiceDraft(draftContent(), sellerProfile())),
  booking: InvoiceBooking.cases.Skipped.make({ reason: "test_environment" }),
  ksefEnvironment: "test",
  frozenAt: savedAt,
  lastFailure: null,
});

const aliceInvoices: ReadonlyMap<InvoiceId, Invoice> = new Map<InvoiceId, Invoice>([
  ...drafts.map(
    ([invoiceId, revision, content]) =>
      [
        invoiceId,
        Invoice.cases.Draft.make({
          id: invoiceId,
          revision,
          content,
          rejection: null,
          updatedAt: savedAt,
        }),
      ] as const,
  ),
  [ids.sent, sentInvoice],
]);

const findAlices = (ownerId: UserId, invoiceId: InvoiceId) =>
  ownerId === alice ? Option.fromNullishOr(aliceInvoices.get(invoiceId)) : Option.none<Invoice>();

const AlicesInvoices = Layer.mock(InvoiceStore)({
  find: (ownerId, invoiceId) => Effect.succeed(findAlices(ownerId, invoiceId)),
  listByOwnerAndYear: (ownerId) =>
    Effect.succeed(ownerId === alice ? [...aliceInvoices.values()] : []),
  latestNumber: (ownerId) =>
    Effect.succeed(
      ownerId === alice ? Option.some(DocumentNumber.make("12/12/2026")) : Option.none(),
    ),
  saveDraft: ({ ownerId, id: invoiceId, content, now }) =>
    Effect.succeed(
      Option.match(findAlices(ownerId, invoiceId), {
        onNone: () =>
          Option.some(
            Invoice.cases.Draft.make({
              id: invoiceId,
              revision: 1,
              content,
              rejection: null,
              updatedAt: now,
            }),
          ),
        onSome: (existing) =>
          Invoice.guards.Draft(existing)
            ? Option.some(
                Invoice.cases.Draft.make({
                  ...existing,
                  revision: existing.revision + 1,
                  content,
                  updatedAt: now,
                }),
              )
            : Option.none(),
      }),
    ),
  removeDraft: (ownerId, invoiceId) =>
    Effect.succeed(Option.exists(findAlices(ownerId, invoiceId), Invoice.guards.Draft)),
});

const euroQuotes: ReadonlyMap<string, NbpRateQuote> = new Map([
  [
    "2026-12-10",
    new NbpRateQuote({
      currency: eur,
      exchangeRateScaled: ExchangeRateScaled.make(42_500),
      tableNumber: "239/A/NBP/2026",
      effectiveDate: IsoDate.make("2026-12-09"),
    }),
  ],
  [
    "2026-12-27",
    new NbpRateQuote({
      currency: eur,
      exchangeRateScaled: ExchangeRateScaled.make(43_000),
      tableNumber: "249/A/NBP/2026",
      effectiveDate: IsoDate.make("2026-12-24"),
    }),
  ],
]);

const NbpPublishesEuro = Layer.mock(NbpRateProvider)({
  getPrecedingBusinessDayRate: (currency, revenueDate) => {
    const quote = currency === eur ? euroQuotes.get(revenueDate) : undefined;

    return quote === undefined
      ? Effect.fail(new NbpRateUnavailableError({ currency, revenueDate, reason: "Brak kursu" }))
      : Effect.succeed(quote);
  },
});

const invoiceServiceWith = (options: {
  readonly profile: TaxpayerProfile | null;
  readonly environment: KsefEnvironment | null;
}) =>
  InvoiceService.layer.pipe(
    Layer.provide(AlicesInvoices),
    Layer.provide(NbpPublishesEuro),
    Layer.provide(Layer.mock(RevenueEntryStore)({})),
    Layer.provide(Layer.mock(SecretCipher)({ isConfigured: true })),
    Layer.provide(Layer.mock(KsefGateway)({})),
    Layer.provide(
      Layer.mock(TaxpayerProfileStore)({
        findByOwner: () => Effect.succeed(Option.fromNullishOr(options.profile)),
      }),
    ),
    Layer.provide(
      Layer.mock(KsefConnectionStore)({
        findByOwner: () =>
          Effect.succeed(
            Option.map(Option.fromNullishOr(options.environment), (environment) => ({
              environment,
              encryptedToken: "ciphertext",
              tokenIv: "iv",
              tokenHint: "1234",
              updatedAt: savedAt,
            })),
          ),
      }),
    ),
  );

const reviewOf = (invoiceId: InvoiceId) =>
  InvoiceService.use((invoices) => invoices.review(alice, invoiceId));

const bookingOf = (invoiceId: InvoiceId) =>
  reviewOf(invoiceId).pipe(
    Effect.map((review) =>
      InvoiceReview.match(review, {
        Ready: ({ booking }) => Option.some(booking),
        Incomplete: () => Option.none(),
      }),
    ),
  );

const planned = (revenueDate: string, amountGrosze: number) =>
  Option.some(
    InvoiceBooking.cases.Planned.make({
      revenueDate: IsoDate.make(revenueDate),
      lumpSumRate: "12",
      amountGrosze: Grosze.make(amountGrosze),
      foreignCurrency: null,
    }),
  );

const skipped = (reason: "test_environment" | "cash_basis_pit") =>
  Option.some(InvoiceBooking.cases.Skipped.make({ reason }));

layer(invoiceServiceWith({ profile: sellerProfile(), environment: "prod" }))(
  "InvoiceService.review on the production KSeF environment",
  (it) => {
    it.effect(
      "answers Ready with the document, the booking, the revision and the environment",
      () =>
        Effect.gen(function* () {
          const review = yield* reviewOf(ids.unpaid);

          assert.deepStrictEqual(
            review,
            InvoiceReview.cases.Ready.make({
              revision: 3,
              document: Result.getOrThrow(completeInvoiceDraft(draftContent(), sellerProfile())),
              booking: InvoiceBooking.cases.Planned.make({
                revenueDate: IsoDate.make("2026-12-10"),
                lumpSumRate: "12",
                amountGrosze: Grosze.make(33_330),
                foreignCurrency: null,
              }),
              ksefEnvironment: "prod",
            }),
          );
        }),
    );

    it.effect("books on the issue date when the invoice is issued before the sale", () =>
      Effect.gen(function* () {
        assert.deepStrictEqual(
          yield* bookingOf(ids.issuedBeforeSale),
          planned("2026-12-08", 33_330),
        );
      }),
    );

    it.effect("books on the payment date when the buyer paid before the sale and the issue", () =>
      Effect.gen(function* () {
        assert.deepStrictEqual(yield* bookingOf(ids.paidInAdvance), planned("2026-12-01", 33_330));
      }),
    );

    it.effect("ignores a payment made after the sale", () =>
      Effect.gen(function* () {
        assert.deepStrictEqual(yield* bookingOf(ids.paidLate), planned("2026-12-10", 33_330));
      }),
    );

    it.effect("converts a foreign total at the NBP rate preceding the Revenue Date", () =>
      Effect.gen(function* () {
        assert.deepStrictEqual(
          yield* bookingOf(ids.inEuro),
          Option.some(
            InvoiceBooking.cases.Planned.make({
              revenueDate: IsoDate.make("2026-12-10"),
              lumpSumRate: "12",
              amountGrosze: Grosze.make(141_653),
              foreignCurrency: new ForeignCurrencyBasis({
                currency: eur,
                originalAmountMinor: Grosze.make(33_330),
                exchangeRateScaled: ExchangeRateScaled.make(42_500),
                exchangeRateTable: "239/A/NBP/2026",
                exchangeRateDate: IsoDate.make("2026-12-09"),
              }),
            }),
          ),
        );
      }),
    );

    it.effect(
      "fails with NbpRateUnavailableError when NBP has no rate before the Revenue Date",
      () =>
        Effect.gen(function* () {
          const error = yield* reviewOf(ids.inEuroWithoutRate).pipe(Effect.flip);

          assert.strictEqual(error._tag, "NbpRateUnavailableError");
        }),
    );

    it.effect("answers Incomplete with every issue and the revision of the draft", () =>
      Effect.gen(function* () {
        assert.deepStrictEqual(
          yield* reviewOf(ids.incomplete),
          InvoiceReview.cases.Incomplete.make({
            revision: 7,
            issues: [
              InvoiceIssue.cases.Missing.make({ field: "number" }),
              InvoiceIssue.cases.NoItems.make({}),
            ],
          }),
        );
      }),
    );

    it.effect("refuses an invoice that has been sent with InvoiceNotEditableError", () =>
      Effect.gen(function* () {
        const error = yield* reviewOf(ids.sent).pipe(Effect.flip);

        assert.strictEqual(error._tag, "InvoiceNotEditableError");
      }),
    );

    it.effect("refuses an unknown invoice and another owner's with InvoiceNotFoundError", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceService;

        const unknown = yield* invoices.review(alice, ids.missing).pipe(Effect.flip);
        const foreign = yield* invoices.review(bob, ids.unpaid).pipe(Effect.flip);

        assert.strictEqual(unknown._tag, "InvoiceNotFoundError");
        assert.strictEqual(foreign._tag, "InvoiceNotFoundError");
      }),
    );
  },
);

layer(invoiceServiceWith({ profile: sellerProfile({ cashBasisPit: true }), environment: "prod" }))(
  "InvoiceService.review for a seller on cash-basis PIT",
  (it) => {
    it.effect("skips the booking while the buyer has not paid", () =>
      Effect.gen(function* () {
        assert.deepStrictEqual(yield* bookingOf(ids.unpaid), skipped("cash_basis_pit"));
        assert.deepStrictEqual(yield* bookingOf(ids.inEuroWithoutRate), skipped("cash_basis_pit"));
      }),
    );

    it.effect("books on the payment date, also when it is after the sale and the issue", () =>
      Effect.gen(function* () {
        assert.deepStrictEqual(yield* bookingOf(ids.paidLate), planned("2026-12-27", 33_330));
        assert.deepStrictEqual(yield* bookingOf(ids.paidInAdvance), planned("2026-12-01", 33_330));
      }),
    );

    it.effect("converts a foreign total at the rate preceding the payment date", () =>
      Effect.gen(function* () {
        const booking = Option.getOrThrow(yield* bookingOf(ids.inEuroPaidLate));

        assert.deepStrictEqual(
          booking,
          InvoiceBooking.cases.Planned.make({
            revenueDate: IsoDate.make("2026-12-27"),
            lumpSumRate: "12",
            amountGrosze: Grosze.make(143_319),
            foreignCurrency: new ForeignCurrencyBasis({
              currency: eur,
              originalAmountMinor: Grosze.make(33_330),
              exchangeRateScaled: ExchangeRateScaled.make(43_000),
              exchangeRateTable: "249/A/NBP/2026",
              exchangeRateDate: IsoDate.make("2026-12-24"),
            }),
          }),
        );
      }),
    );
  },
);

for (const environment of ["test", "demo"] as const) {
  layer(invoiceServiceWith({ profile: sellerProfile(), environment }))(
    `InvoiceService.review on the ${environment} KSeF environment`,
    (it) => {
      it.effect("skips the booking, paid or not, and asks NBP for nothing", () =>
        Effect.gen(function* () {
          assert.deepStrictEqual(yield* bookingOf(ids.unpaid), skipped("test_environment"));
          assert.deepStrictEqual(yield* bookingOf(ids.paidInAdvance), skipped("test_environment"));
          assert.deepStrictEqual(
            yield* bookingOf(ids.inEuroWithoutRate),
            skipped("test_environment"),
          );
        }),
      );

      it.effect("names the environment in the review", () =>
        Effect.gen(function* () {
          const review = yield* reviewOf(ids.unpaid);

          assert.strictEqual(
            InvoiceReview.guards.Ready(review) && review.ksefEnvironment,
            environment,
          );
        }),
      );

      it.effect("still lists what an incomplete draft lacks", () =>
        Effect.gen(function* () {
          assert.isTrue(InvoiceReview.guards.Incomplete(yield* reviewOf(ids.incomplete)));
        }),
      );
    },
  );
}

layer(invoiceServiceWith({ profile: sellerProfile(), environment: null }))(
  "InvoiceService.review with no KSeF Connection",
  (it) => {
    it.effect("answers as for an invoice that would be booked and says KSeF is not connected", () =>
      Effect.gen(function* () {
        const review = yield* reviewOf(ids.unpaid);

        assert.deepStrictEqual(
          review,
          InvoiceReview.cases.Ready.make({
            revision: 3,
            document: Result.getOrThrow(completeInvoiceDraft(draftContent(), sellerProfile())),
            booking: InvoiceBooking.cases.Planned.make({
              revenueDate: IsoDate.make("2026-12-10"),
              lumpSumRate: "12",
              amountGrosze: Grosze.make(33_330),
              foreignCurrency: null,
            }),
            ksefEnvironment: null,
          }),
        );
      }),
    );
  },
);

layer(invoiceServiceWith({ profile: null, environment: "prod" }))(
  "InvoiceService.review with no Taxpayer Profile",
  (it) => {
    it.effect("fails with TaxpayerProfileRequiredError", () =>
      Effect.gen(function* () {
        const error = yield* reviewOf(ids.unpaid).pipe(Effect.flip);

        assert.strictEqual(error._tag, "TaxpayerProfileRequiredError");
      }),
    );
  },
);

layer(invoiceServiceWith({ profile: sellerProfile(), environment: "prod" }))(
  "InvoiceService drafts",
  (it) => {
    it.effect("lists the owner's invoices", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceService;

        assert.strictEqual((yield* invoices.list(alice, TaxYear.make(2026))).length, 9);
        assert.deepStrictEqual(yield* invoices.list(bob, TaxYear.make(2026)), []);
      }),
    );

    it.effect("gets an invoice in any status", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceService;

        assert.deepStrictEqual(yield* invoices.get(alice, ids.sent), sentInvoice);
        assert.isTrue(Invoice.guards.Draft(yield* invoices.get(alice, ids.unpaid)));
      }),
    );

    it.effect("hides another owner's invoice behind InvoiceNotFoundError", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceService;

        const foreign = yield* invoices.get(bob, ids.unpaid).pipe(Effect.flip);
        const unknown = yield* invoices.get(alice, ids.missing).pipe(Effect.flip);

        assert.strictEqual(foreign._tag, "InvoiceNotFoundError");
        assert.strictEqual(foreign.id, ids.unpaid);
        assert.strictEqual(unknown._tag, "InvoiceNotFoundError");
      }),
    );

    it.effect("suggests the number after the owner's latest one", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceService;

        assert.strictEqual(
          yield* invoices.suggestNumber(alice, IsoDate.make("2026-12-20")),
          "13/12/2026",
        );
        assert.strictEqual(
          yield* invoices.suggestNumber(alice, IsoDate.make("2027-01-04")),
          "1/01/2027",
        );
        assert.strictEqual(
          yield* invoices.suggestNumber(bob, IsoDate.make("2026-12-20")),
          "1/12/2026",
        );
      }),
    );

    it.effect("saves a new draft and a changed one with the time of the save", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceService;
        const content = draftContent({ number: DocumentNumber.make("13/12/2026") });

        const created = yield* invoices.saveDraft(alice, ids.missing, content);
        const replaced = yield* invoices.saveDraft(alice, ids.unpaid, content);

        assert.strictEqual(created.revision, 1);
        assert.deepStrictEqual(created.content, content);
        assert.deepStrictEqual(created.updatedAt, yield* DateTime.now);
        assert.strictEqual(replaced.revision, 4);
        assert.deepStrictEqual(replaced.content, content);
      }),
    );

    it.effect("refuses to save over an invoice that has been sent", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceService;

        const error = yield* invoices.saveDraft(alice, ids.sent, draftContent()).pipe(Effect.flip);

        assert.strictEqual(error._tag, "InvoiceNotEditableError");
        assert.strictEqual(error.id, ids.sent);
      }),
    );

    it.effect("removes a draft", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceService;

        assert.isUndefined(yield* invoices.removeDraft(alice, ids.unpaid));
      }),
    );

    it.effect("refuses to remove an invoice that has been sent", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceService;

        const error = yield* invoices.removeDraft(alice, ids.sent).pipe(Effect.flip);

        assert.strictEqual(error._tag, "InvoiceNotEditableError");
      }),
    );

    it.effect("refuses to remove an unknown invoice and another owner's draft", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceService;

        const unknown = yield* invoices.removeDraft(alice, ids.missing).pipe(Effect.flip);
        const foreign = yield* invoices.removeDraft(bob, ids.unpaid).pipe(Effect.flip);

        assert.strictEqual(unknown._tag, "InvoiceNotFoundError");
        assert.strictEqual(foreign._tag, "InvoiceNotFoundError");
      }),
    );
  },
);
