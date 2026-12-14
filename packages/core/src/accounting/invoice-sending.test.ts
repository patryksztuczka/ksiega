import { assert, describe, it } from "@effect/vitest";
import {
  InvoiceIncompleteError,
  InvoiceNumberTakenError,
  InvoiceRevisionMismatchError,
  KsefApiError,
  KsefNotConfiguredError,
  NbpRateUnavailableError,
} from "@ksiega/domain/accounting/accounting.errors";
import type { KsefAuthenticationError } from "@ksiega/domain/accounting/accounting.errors";
import { BuyerName } from "@ksiega/domain/accounting/buyer";
import type { BuyerTaxIdentifier } from "@ksiega/domain/accounting/buyer";
import {
  completeInvoiceDraft,
  draftContentOf,
  Invoice,
  InvoiceBooking,
  InvoiceId,
  InvoiceIssue,
} from "@ksiega/domain/accounting/invoice";
import type { InvoiceDraftContent } from "@ksiega/domain/accounting/invoice";
import type { KsefEnvironment } from "@ksiega/domain/accounting/ksef";
import { CurrencyCode, ExchangeRateScaled, Grosze, IsoDate } from "@ksiega/domain/accounting/money";
import { CountryCode } from "@ksiega/domain/accounting/postal-address";
import type { PostalAddress } from "@ksiega/domain/accounting/postal-address";
import {
  CounterpartyTaxId,
  DocumentNumber,
  ForeignCurrencyBasis,
  KsefNumber,
  NbpRateQuote,
} from "@ksiega/domain/accounting/revenue-entry";
import type { TaxpayerProfile } from "@ksiega/domain/accounting/taxpayer-profile";
import { UserId } from "@ksiega/domain/identity/user";
import { DateTime, Effect, Layer, Option, Redacted, Result } from "effect";
import { TestClock } from "effect/testing";

import { buildFa3InvoiceXml } from "./fa3-invoice.ts";
import {
  address,
  draftContent,
  euVat,
  foreignTaxId,
  noTaxId,
  plnAccount,
  sellerProfile,
  usdAccount,
} from "./invoice.samples.ts";
import { InvoiceService } from "./invoice.service.ts";
import { InvoiceStore } from "./invoice.store.ts";
import { KsefConnectionStore } from "./ksef-connection.store.ts";
import { KsefGateway, KsefSubmissionStatus, KsefSubmitOutcome } from "./ksef-gateway.ts";
import type {
  CheckSubmissionRequest,
  LocateInvoiceRequest,
  SubmitInvoiceRequest,
} from "./ksef-gateway.ts";
import { NbpRateProvider } from "./nbp-rate-provider.ts";
import { RevenueEntryStore } from "./revenue-entry.store.ts";
import type { BookInvoiceRevenue } from "./revenue-entry.store.ts";
import { SecretCipher } from "./secret-cipher.ts";
import { TaxpayerProfileStore } from "./taxpayer-profile.store.ts";

const alice = UserId.make("user-alice");

const bob = UserId.make("user-bob");

const startedAt = DateTime.makeUnsafe("2026-12-14T23:30:00.000Z");

const draftSavedAt = DateTime.makeUnsafe("2026-12-14T09:00:00.000Z");

const id = (index: number) =>
  InvoiceId.make(`00000000-0000-4000-8000-${String(index).padStart(12, "0")}`);

const invoiceId = id(1);

const otherInvoiceId = id(2);

const eur = CurrencyCode.make("EUR");

const KSEF_NUMBER = KsefNumber.make("5261040828-20261214-0A1B2C-3D4E5F-A1");

const FIRST_ATTEMPT_KSEF_NUMBER = KsefNumber.make("5261040828-20261214-0A1B2C-3D4E5F-B2");

const SESSION_REFERENCE = "20261214-SO-2C3E6C8000-B675CF5D68-07";

const INVOICE_REFERENCE = "20261214-EE-319D7EE000-B67F415CDC-2C";

const FIRST_ATTEMPT_SESSION_REFERENCE = "20261214-SO-2F14610000-242991F8C9-B4";

const taken = KsefSubmitOutcome.Taken({
  sessionReference: SESSION_REFERENCE,
  invoiceReference: INVOICE_REFERENCE,
});

const refused = KsefSubmitOutcome.Refused({ reason: "KSeF odrzucił token: token wygasł." });

const unknown = KsefSubmitOutcome.Unknown({
  reason: "KSeF nie odpowiedział na czas. Nie wiadomo, czy faktura dotarła.",
});

type StatusAnswer = Effect.Effect<KsefSubmissionStatus, KsefAuthenticationError | KsefApiError>;

type LocateAnswer = Effect.Effect<
  Option.Option<KsefNumber>,
  KsefAuthenticationError | KsefApiError
>;

const stillProcessing: StatusAnswer = Effect.succeed(KsefSubmissionStatus.Processing());

const accepted: StatusAnswer = Effect.succeed(
  KsefSubmissionStatus.Accepted({ ksefNumber: KSEF_NUMBER }),
);

const rejected: StatusAnswer = Effect.succeed(
  KsefSubmissionStatus.Rejected({
    code: 450,
    reason: "KSeF odrzucił fakturę (kod 450): Błąd weryfikacji semantyki dokumentu faktury.",
  }),
);

const duplicate: StatusAnswer = Effect.succeed(
  KsefSubmissionStatus.Duplicate({ originalKsefNumber: null, originalSessionReference: null }),
);

const duplicateOfTheFirstAttempt: StatusAnswer = Effect.succeed(
  KsefSubmissionStatus.Duplicate({
    originalKsefNumber: FIRST_ATTEMPT_KSEF_NUMBER,
    originalSessionReference: FIRST_ATTEMPT_SESSION_REFERENCE,
  }),
);

const listedOnlyInTheSessionOfTheFirstAttempt = ({
  originalSessionReference,
}: LocateInvoiceRequest): LocateAnswer =>
  originalSessionReference === FIRST_ATTEMPT_SESSION_REFERENCE
    ? Effect.succeedSome(FIRST_ATTEMPT_KSEF_NUMBER)
    : Effect.succeedNone;

const ksefIsDown: StatusAnswer = Effect.fail(new KsefApiError({ reason: "KSeF nie odpowiada." }));

interface StoredInvoice {
  readonly ownerId: UserId;
  readonly invoice: Invoice;
  readonly revision: number;
  readonly xml: string | null;
  readonly claimedAt: DateTime.Utc | null;
}

interface Scenario {
  readonly profile: TaxpayerProfile | null;
  readonly environment: KsefEnvironment | null;
  readonly encryptionConfigured: boolean;
  readonly drafts: ReadonlyArray<readonly [InvoiceId, InvoiceDraftContent]>;
  readonly submits: ReadonlyArray<KsefSubmitOutcome>;
  readonly statuses: ReadonlyArray<StatusAnswer>;
  readonly locates: ReadonlyArray<(request: LocateInvoiceRequest) => LocateAnswer>;
}

const frozenFieldsOf = ({
  id: frozenId,
  buyerId,
  document,
  booking,
  ksefEnvironment,
  frozenAt,
}: Exclude<Invoice, { readonly _tag: "Draft" }>) => ({
  id: frozenId,
  buyerId,
  document,
  booking,
  ksefEnvironment,
  frozenAt,
});

const makeWorld = (overrides: Partial<Scenario> = {}) => {
  const scenario: Scenario = {
    profile: sellerProfile(),
    environment: "prod",
    encryptionConfigured: true,
    drafts: [[invoiceId, draftContent()]],
    submits: [],
    statuses: [],
    locates: [],
    ...overrides,
  };

  const rows = new Map<InvoiceId, StoredInvoice>(
    scenario.drafts.map(([draftId, content]) => [
      draftId,
      {
        ownerId: alice,
        invoice: Invoice.cases.Draft.make({
          id: draftId,
          revision: 1,
          content,
          rejection: null,
          updatedAt: draftSavedAt,
        }),
        revision: 1,
        xml: null,
        claimedAt: null,
      },
    ]),
  );

  const booked: Array<BookInvoiceRevenue> = [];
  const submitted: Array<SubmitInvoiceRequest> = [];
  const checked: Array<CheckSubmissionRequest> = [];
  const located: Array<LocateInvoiceRequest> = [];
  const submits = [...scenario.submits];
  const statuses = [...scenario.statuses];
  const locates = [...scenario.locates];
  const connection = { environment: scenario.environment };

  const owned = (ownerId: UserId, storedId: InvoiceId) =>
    Option.filter(Option.fromNullishOr(rows.get(storedId)), (row) => row.ownerId === ownerId);

  const move = (
    ownerId: UserId,
    storedId: InvoiceId,
    change: (row: StoredInvoice) => Option.Option<StoredInvoice>,
  ) =>
    Effect.sync(() => {
      const moved = Option.flatMap(owned(ownerId, storedId), change);

      if (Option.isSome(moved)) rows.set(storedId, moved.value);

      return Option.map(moved, ({ invoice }) => invoice);
    });

  const sentUnderNumber = (ownerId: UserId, number: DocumentNumber) =>
    [...rows.values()].some(
      (row) =>
        row.ownerId === ownerId &&
        !Invoice.guards.Draft(row.invoice) &&
        row.invoice.document.number === number,
    );

  const InvoicesInMemory = Layer.mock(InvoiceStore)({
    find: (ownerId, storedId) =>
      Effect.sync(() => Option.map(owned(ownerId, storedId), ({ invoice }) => invoice)),
    findXml: (ownerId, storedId) =>
      Effect.sync(() =>
        Option.flatMap(owned(ownerId, storedId), ({ xml }) => Option.fromNullishOr(xml)),
      ),
    freeze: (record) =>
      Effect.suspend(() => {
        const draft = Option.filter(
          owned(record.ownerId, record.id),
          (row) => Invoice.guards.Draft(row.invoice) && row.revision === record.revision,
        );

        if (Option.isSome(draft) && sentUnderNumber(record.ownerId, record.document.number)) {
          return Effect.fail(new InvoiceNumberTakenError({ number: record.document.number }));
        }

        return move(record.ownerId, record.id, (row) =>
          Option.map(draft, ({ invoice }) => ({
            ...row,
            invoice: Invoice.cases.Sending.make({
              id: record.id,
              buyerId: Invoice.guards.Draft(invoice) ? invoice.content.buyerId : null,
              document: record.document,
              booking: record.booking,
              ksefEnvironment: record.ksefEnvironment,
              frozenAt: record.now,
              lastFailure: null,
            }),
            xml: record.xml,
            claimedAt: null,
          })),
        );
      }),
    claimSubmission: (claim) =>
      Effect.sync(() => {
        const claimable = Option.filter(
          owned(claim.ownerId, claim.id),
          (row) =>
            Invoice.guards.Sending(row.invoice) &&
            (row.claimedAt === null ||
              DateTime.toEpochMillis(row.claimedAt) < DateTime.toEpochMillis(claim.staleBefore)),
        );

        if (Option.isSome(claimable)) {
          rows.set(claim.id, { ...claimable.value, claimedAt: claim.now });
        }

        return Option.flatMap(claimable, ({ xml }) => Option.fromNullishOr(xml));
      }),
    recordSubmission: ({ ownerId, id: storedId, submission }) =>
      move(ownerId, storedId, (row) =>
        Invoice.guards.Sending(row.invoice)
          ? Option.some({
              ...row,
              invoice: Invoice.cases.Processing.make({
                ...frozenFieldsOf(row.invoice),
                submission,
                lastFailure: null,
              }),
            })
          : Option.none(),
      ),
    recordFailure: ({ ownerId, id: storedId, reason }) =>
      move(ownerId, storedId, (row) =>
        Invoice.match(row.invoice, {
          Draft: () => Option.none(),
          Sending: (sending) =>
            Option.some({
              ...row,
              invoice: Invoice.cases.Sending.make({
                ...frozenFieldsOf(sending),
                lastFailure: reason,
              }),
            }),
          Processing: (processing) =>
            Option.some({
              ...row,
              invoice: Invoice.cases.Processing.make({
                ...frozenFieldsOf(processing),
                submission: processing.submission,
                lastFailure: reason,
              }),
            }),
          Accepted: () => Option.none(),
        }),
      ),
    accept: ({ ownerId, id: storedId, ksefNumber, acceptedAt }) =>
      move(ownerId, storedId, (row) =>
        Invoice.guards.Processing(row.invoice)
          ? Option.some({
              ...row,
              invoice: Invoice.cases.Accepted.make({
                ...frozenFieldsOf(row.invoice),
                ksefNumber,
                acceptedAt,
              }),
            })
          : Option.none(),
      ),
    reject: ({ ownerId, id: storedId, content, rejection }) =>
      move(ownerId, storedId, (row) =>
        Invoice.guards.Sending(row.invoice) || Invoice.guards.Processing(row.invoice)
          ? Option.some({
              ownerId,
              invoice: Invoice.cases.Draft.make({
                id: storedId,
                revision: row.revision + 1,
                content,
                rejection,
                updatedAt: rejection.rejectedAt,
              }),
              revision: row.revision + 1,
              xml: null,
              claimedAt: null,
            })
          : Option.none(),
      ),
  });

  const RegisterInMemory = Layer.mock(RevenueEntryStore)({
    bookInvoiceOnce: (record) =>
      Effect.sync(() => {
        const alreadyBooked = booked.some(
          (entry) =>
            entry.ownerId === record.ownerId &&
            (entry.invoiceId === record.invoiceId ||
              entry.entry.ksefNumber === record.entry.ksefNumber),
        );

        if (!alreadyBooked) booked.push(record);
      }),
  });

  const ScriptedKsef = Layer.mock(KsefGateway)({
    submitInvoice: (request) =>
      Effect.suspend(() => {
        submitted.push(request);

        const outcome = submits.shift();

        return outcome === undefined
          ? Effect.die("KSeF was handed an invoice the test did not script")
          : Effect.succeed(outcome);
      }),
    checkSubmission: (request) =>
      Effect.suspend(() => {
        checked.push(request);

        return (
          statuses.shift() ?? Effect.die("KSeF was asked for a status the test did not script")
        );
      }),
    locateInvoice: (request) =>
      Effect.suspend(() => {
        located.push(request);

        return (
          locates.shift()?.(request) ??
          Effect.die("KSeF was searched when the test did not script it")
        );
      }),
  });

  const ports = Layer.mergeAll(
    InvoicesInMemory,
    RegisterInMemory,
    ScriptedKsef,
    Layer.mock(TaxpayerProfileStore)({
      findByOwner: () => Effect.succeed(Option.fromNullishOr(scenario.profile)),
    }),
    Layer.mock(KsefConnectionStore)({
      findByOwner: () =>
        Effect.sync(() =>
          Option.map(Option.fromNullishOr(connection.environment), (environment) => ({
            environment,
            encryptedToken: "ciphertext",
            tokenIv: "iv",
            tokenHint: "1234",
            updatedAt: draftSavedAt,
          })),
        ),
    }),
    Layer.mock(SecretCipher)({
      isConfigured: scenario.encryptionConfigured,
      decrypt: ({ ciphertext, iv }) =>
        scenario.encryptionConfigured
          ? Effect.succeed(Redacted.make(`token-from:${ciphertext}:${iv}`))
          : Effect.fail(new KsefNotConfiguredError({ reason: "Brak klucza szyfrowania." })),
    }),
    Layer.mock(NbpRateProvider)({
      getPrecedingBusinessDayRate: (currency, revenueDate) =>
        currency === eur
          ? Effect.succeed(
              new NbpRateQuote({
                currency,
                exchangeRateScaled: ExchangeRateScaled.make(42_500),
                tableNumber: "239/A/NBP/2026",
                effectiveDate: IsoDate.make("2026-12-09"),
              }),
            )
          : Effect.fail(
              new NbpRateUnavailableError({ currency, revenueDate, reason: "Brak kursu" }),
            ),
    }),
  );

  return {
    layer: InvoiceService.layer.pipe(Layer.provideMerge(ports)),
    booked,
    submitted,
    checked,
    located,
    connectTo: (environment: KsefEnvironment | null) => {
      connection.environment = environment;
    },
  };
};

type World = ReturnType<typeof makeWorld>;

const inWorld = <A, E>(
  world: World,
  scenario: Effect.Effect<A, E, InvoiceService | InvoiceStore | RevenueEntryStore>,
) =>
  TestClock.setTime(DateTime.toEpochMillis(startedAt)).pipe(
    Effect.andThen(scenario),
    Effect.provide(world.layer),
  );

const send = (sentId: InvoiceId = invoiceId, revision = 1) =>
  InvoiceService.use((invoices) => invoices.send(alice, sentId, revision));

const check = (checkedId: InvoiceId = invoiceId) =>
  InvoiceService.use((invoices) => invoices.check(alice, checkedId));

const stored = (storedId: InvoiceId = invoiceId) =>
  InvoiceStore.use((invoices) => invoices.find(alice, storedId)).pipe(
    Effect.map(Option.getOrThrow),
  );

const document = Result.getOrThrow(completeInvoiceDraft(draftContent(), sellerProfile()));

const xmlBuiltAtStart = buildFa3InvoiceXml(document, startedAt);

const plannedBooking = InvoiceBooking.cases.Planned.make({
  revenueDate: IsoDate.make("2026-12-10"),
  lumpSumRate: "12",
  amountGrosze: Grosze.make(33_330),
  foreignCurrency: null,
});

const freezeDirectly = (frozenId: InvoiceId = invoiceId) =>
  InvoiceStore.use((invoices) =>
    invoices.freeze({
      ownerId: alice,
      id: frozenId,
      revision: 1,
      document,
      booking: plannedBooking,
      xml: xmlBuiltAtStart,
      ksefEnvironment: "prod",
      now: startedAt,
    }),
  );

const claimDirectly = InvoiceStore.use((invoices) =>
  invoices.claimSubmission({
    ownerId: alice,
    id: invoiceId,
    now: startedAt,
    staleBefore: DateTime.subtract(startedAt, { minutes: 2 }),
  }),
);

const recordSubmissionDirectly = InvoiceStore.use((invoices) =>
  invoices.recordSubmission({
    ownerId: alice,
    id: invoiceId,
    submission: {
      sessionReference: SESSION_REFERENCE,
      invoiceReference: INVOICE_REFERENCE,
      submittedAt: startedAt,
    },
  }),
);

const buyerWith = (taxIdentifier: BuyerTaxIdentifier, buyerAddress: PostalAddress) => ({
  name: BuyerName.make("Erfundene Beispiel GmbH"),
  taxIdentifier,
  address: buyerAddress,
  email: null,
});

describe("InvoiceService.send", () => {
  it.effect("freezes the draft, hands its XML to KSeF and answers Processing", () => {
    const world = makeWorld({ submits: [taken] });

    return inWorld(
      world,
      Effect.gen(function* () {
        const sent = yield* send();

        assert.deepStrictEqual(
          sent,
          Invoice.cases.Processing.make({
            id: invoiceId,
            buyerId: null,
            document,
            booking: plannedBooking,
            ksefEnvironment: "prod",
            frozenAt: startedAt,
            lastFailure: null,
            submission: {
              sessionReference: SESSION_REFERENCE,
              invoiceReference: INVOICE_REFERENCE,
              submittedAt: startedAt,
            },
          }),
        );
        assert.deepStrictEqual(yield* stored(), sent);
        assert.strictEqual(world.submitted.length, 1);
        assert.strictEqual(world.submitted[0]?.xml, xmlBuiltAtStart);
        assert.strictEqual(world.submitted[0]?.credentials.environment, "prod");
        assert.strictEqual(world.submitted[0]?.credentials.nip, "5261040828");
        assert.strictEqual(
          Redacted.value(
            Option.getOrThrow(Option.fromNullishOr(world.submitted[0])).credentials.token,
          ),
          "token-from:ciphertext:iv",
        );
        assert.deepStrictEqual(
          yield* InvoiceService.use((invoices) => invoices.getXml(alice, invoiceId)),
          { fileName: "faktura-12-12-2026.xml", xml: xmlBuiltAtStart },
        );
        assert.deepStrictEqual(world.booked, []);
      }),
    );
  });

  it.effect("does not hand the invoice to KSeF a second time when send is repeated", () => {
    const world = makeWorld({ submits: [taken], statuses: [stillProcessing, stillProcessing] });

    return inWorld(
      world,
      Effect.gen(function* () {
        const first = yield* send();
        const second = yield* send();
        const withAStaleRevision = yield* send(invoiceId, 7);

        assert.deepStrictEqual(second, first);
        assert.deepStrictEqual(withAStaleRevision, first);
        assert.strictEqual(world.submitted.length, 1);
        assert.strictEqual(world.checked.length, 2);
      }),
    );
  });

  it.effect("refuses a revision other than the draft's and writes nothing", () => {
    const world = makeWorld();

    return inWorld(
      world,
      Effect.gen(function* () {
        const before = yield* stored();
        const error = yield* send(invoiceId, 2).pipe(Effect.flip);

        assert.deepStrictEqual(
          error,
          new InvoiceRevisionMismatchError({ id: invoiceId, currentRevision: 1 }),
        );
        assert.deepStrictEqual(yield* stored(), before);
        assert.deepStrictEqual(world.submitted, []);
      }),
    );
  });

  it.effect("refuses an incomplete draft with every issue and leaves it a draft", () => {
    const world = makeWorld({
      drafts: [[invoiceId, draftContent({ number: null, items: [] })]],
    });

    return inWorld(
      world,
      Effect.gen(function* () {
        const before = yield* stored();
        const error = yield* send().pipe(Effect.flip);

        assert.deepStrictEqual(
          error,
          new InvoiceIncompleteError({
            id: invoiceId,
            issues: [
              InvoiceIssue.cases.Missing.make({ field: "number" }),
              InvoiceIssue.cases.NoItems.make({}),
            ],
          }),
        );
        assert.deepStrictEqual(yield* stored(), before);
        assert.deepStrictEqual(world.submitted, []);
      }),
    );
  });

  it.effect("refuses a number that an invoice already sent holds", () => {
    const world = makeWorld({
      drafts: [
        [invoiceId, draftContent()],
        [otherInvoiceId, draftContent()],
      ],
      submits: [taken],
    });

    return inWorld(
      world,
      Effect.gen(function* () {
        yield* send(invoiceId);

        const before = yield* stored(otherInvoiceId);
        const error = yield* send(otherInvoiceId).pipe(Effect.flip);

        assert.deepStrictEqual(
          error,
          new InvoiceNumberTakenError({ number: DocumentNumber.make("12/12/2026") }),
        );
        assert.deepStrictEqual(yield* stored(otherInvoiceId), before);
        assert.strictEqual(world.submitted.length, 1);
      }),
    );
  });

  it.effect("fails before freezing when there is no KSeF Connection", () => {
    const world = makeWorld({ environment: null });

    return inWorld(
      world,
      Effect.gen(function* () {
        const before = yield* stored();
        const error = yield* send().pipe(Effect.flip);

        assert.strictEqual(error._tag, "KsefNotConfiguredError");
        assert.deepStrictEqual(yield* stored(), before);
        assert.deepStrictEqual(world.submitted, []);
      }),
    );
  });

  it.effect("fails before freezing when the saved token cannot be decrypted", () => {
    const world = makeWorld({ encryptionConfigured: false });

    return inWorld(
      world,
      Effect.gen(function* () {
        const before = yield* stored();
        const error = yield* send().pipe(Effect.flip);

        assert.strictEqual(error._tag, "KsefNotConfiguredError");
        assert.deepStrictEqual(yield* stored(), before);
      }),
    );
  });

  it.effect("fails before freezing when there is no Taxpayer Profile", () => {
    const world = makeWorld({ profile: null });

    return inWorld(
      world,
      Effect.gen(function* () {
        const before = yield* stored();
        const error = yield* send().pipe(Effect.flip);

        assert.strictEqual(error._tag, "TaxpayerProfileRequiredError");
        assert.deepStrictEqual(yield* stored(), before);
      }),
    );
  });

  it.effect("fails before freezing when NBP has no rate for the Revenue Date", () => {
    const world = makeWorld({
      drafts: [[invoiceId, draftContent({ currency: CurrencyCode.make("USD") })]],
      profile: sellerProfile({ bankAccounts: [plnAccount, usdAccount] }),
    });

    return inWorld(
      world,
      Effect.gen(function* () {
        const error = yield* send().pipe(Effect.flip);

        assert.strictEqual(error._tag, "NbpRateUnavailableError");
        assert.strictEqual((yield* stored())._tag, "Draft");
      }),
    );
  });

  it.effect("does not find an invoice that is missing or belongs to someone else", () => {
    const world = makeWorld();

    return inWorld(
      world,
      Effect.gen(function* () {
        const service = yield* InvoiceService;
        const missing = yield* service.send(alice, id(99), 1).pipe(Effect.flip);
        const foreign = yield* service.send(bob, invoiceId, 1).pipe(Effect.flip);
        const foreignCheck = yield* service.check(bob, invoiceId).pipe(Effect.flip);
        const foreignXml = yield* service.getXml(bob, invoiceId).pipe(Effect.flip);
        const draftXml = yield* service.getXml(alice, invoiceId).pipe(Effect.flip);

        assert.strictEqual(missing._tag, "InvoiceNotFoundError");
        assert.strictEqual(foreign._tag, "InvoiceNotFoundError");
        assert.strictEqual(foreignCheck._tag, "InvoiceNotFoundError");
        assert.strictEqual(foreignXml._tag, "InvoiceNotFoundError");
        assert.strictEqual(draftXml._tag, "InvoiceNotFoundError");
        assert.deepStrictEqual(world.submitted, []);
      }),
    );
  });

  it.effect(
    "reopens the draft with KSeF's reason when KSeF refused the file, and frees the number",
    () => {
      const world = makeWorld({
        drafts: [
          [invoiceId, draftContent()],
          [otherInvoiceId, draftContent()],
        ],
        submits: [refused, taken],
      });

      return inWorld(
        world,
        Effect.gen(function* () {
          const reopened = yield* send(invoiceId);
          const underTheSameNumber = yield* send(otherInvoiceId);

          assert.deepStrictEqual(
            reopened,
            Invoice.cases.Draft.make({
              id: invoiceId,
              revision: 2,
              content: draftContentOf({ buyerId: null, document }),
              rejection: {
                code: null,
                reason: "KSeF odrzucił token: token wygasł.",
                rejectedAt: startedAt,
              },
              updatedAt: startedAt,
            }),
          );
          assert.deepStrictEqual(yield* stored(invoiceId), reopened);
          assert.strictEqual(underTheSameNumber._tag, "Processing");
          assert.deepStrictEqual(world.booked, []);
        }),
      );
    },
  );

  it.effect(
    "keeps the invoice Sending with the reason when it is unknown whether KSeF got the file",
    () => {
      const world = makeWorld({ submits: [unknown] });

      return inWorld(
        world,
        Effect.gen(function* () {
          const sent = yield* send();

          assert.deepStrictEqual(
            sent,
            Invoice.cases.Sending.make({
              id: invoiceId,
              buyerId: null,
              document,
              booking: plannedBooking,
              ksefEnvironment: "prod",
              frozenAt: startedAt,
              lastFailure: "KSeF nie odpowiedział na czas. Nie wiadomo, czy faktura dotarła.",
            }),
          );
          assert.deepStrictEqual(yield* stored(), sent);
        }),
      );
    },
  );
});

describe("InvoiceService.check", () => {
  it.effect("accepts the invoice under its KSeF Number and books one Revenue Entry", () => {
    const world = makeWorld({ submits: [taken], statuses: [stillProcessing, accepted] });

    return inWorld(
      world,
      Effect.gen(function* () {
        const processing = yield* send();
        const stillOnItsWay = yield* check();

        yield* TestClock.adjust("30 seconds");

        const settled = yield* check();
        const acceptedAt = DateTime.add(startedAt, { seconds: 30 });

        assert.deepStrictEqual(stillOnItsWay, processing);
        assert.deepStrictEqual(
          settled,
          Invoice.cases.Accepted.make({
            id: invoiceId,
            buyerId: null,
            document,
            booking: plannedBooking,
            ksefEnvironment: "prod",
            frozenAt: startedAt,
            ksefNumber: KSEF_NUMBER,
            acceptedAt,
          }),
        );
        assert.deepStrictEqual(yield* stored(), settled);
        assert.deepStrictEqual(world.checked, [
          {
            credentials: Option.getOrThrow(Option.fromNullishOr(world.submitted[0])).credentials,
            sessionReference: SESSION_REFERENCE,
            invoiceReference: INVOICE_REFERENCE,
          },
          {
            credentials: Option.getOrThrow(Option.fromNullishOr(world.submitted[0])).credentials,
            sessionReference: SESSION_REFERENCE,
            invoiceReference: INVOICE_REFERENCE,
          },
        ]);
        assert.deepStrictEqual(world.booked, [
          {
            ownerId: alice,
            invoiceId,
            entry: {
              entryDate: IsoDate.make("2026-12-15"),
              revenueDate: IsoDate.make("2026-12-10"),
              documentNumber: DocumentNumber.make("12/12/2026"),
              ksefNumber: KSEF_NUMBER,
              counterpartyCountryCode: CountryCode.make("PL"),
              counterpartyTaxId: CounterpartyTaxId.make("1132191233"),
              amountGrosze: Grosze.make(33_330),
              lumpSumRate: "12",
              notes: null,
              foreignCurrency: null,
            },
            createdAt: acceptedAt,
          },
        ]);
      }),
    );
  });

  it.effect("changes nothing and asks KSeF nothing once the invoice is accepted", () => {
    const world = makeWorld({ submits: [taken], statuses: [accepted] });

    return inWorld(
      world,
      Effect.gen(function* () {
        yield* send();

        const settled = yield* check();

        yield* TestClock.adjust("10 minutes");

        const later = yield* check();
        const sentAgain = yield* send();

        assert.deepStrictEqual(later, settled);
        assert.deepStrictEqual(sentAgain, settled);
        assert.strictEqual(world.submitted.length, 1);
        assert.strictEqual(world.checked.length, 1);
        assert.strictEqual(world.booked.length, 1);
      }),
    );
  });

  it.effect("does nothing to a draft", () => {
    const world = makeWorld();

    return inWorld(
      world,
      Effect.gen(function* () {
        const before = yield* stored();

        assert.deepStrictEqual(yield* check(), before);
        assert.deepStrictEqual(yield* stored(), before);
      }),
    );
  });

  it.effect("books the foreign amount through its NBP rate and names the EU buyer", () => {
    const world = makeWorld({
      drafts: [
        [
          invoiceId,
          draftContent({
            currency: eur,
            vatTreatment: "reverse_charge_eu",
            buyer: buyerWith(euVat("EL123456789"), address("GR", "Odos 1", "10431", "Athina")),
          }),
        ],
      ],
      submits: [taken],
      statuses: [accepted],
    });

    return inWorld(
      world,
      Effect.gen(function* () {
        yield* send();
        yield* check();

        assert.deepStrictEqual(
          world.booked.map(({ entry }) => entry),
          [
            {
              entryDate: IsoDate.make("2026-12-15"),
              revenueDate: IsoDate.make("2026-12-10"),
              documentNumber: DocumentNumber.make("12/12/2026"),
              ksefNumber: KSEF_NUMBER,
              counterpartyCountryCode: CountryCode.make("GR"),
              counterpartyTaxId: CounterpartyTaxId.make("123456789"),
              amountGrosze: Grosze.make(141_653),
              lumpSumRate: "12",
              notes: null,
              foreignCurrency: new ForeignCurrencyBasis({
                currency: eur,
                originalAmountMinor: Grosze.make(33_330),
                exchangeRateScaled: ExchangeRateScaled.make(42_500),
                exchangeRateTable: "239/A/NBP/2026",
                exchangeRateDate: IsoDate.make("2026-12-09"),
              }),
            },
          ],
        );
      }),
    );
  });

  it.effect(
    "names a buyer from outside the EU by the country of its address, and no one for a consumer",
    () => {
      const world = makeWorld({
        drafts: [
          [
            invoiceId,
            draftContent({
              number: DocumentNumber.make("1/12/2026"),
              buyer: buyerWith(
                foreignTaxId("987654321"),
                address("US", "1 Nowhere St", "99999", "Seattle"),
              ),
            }),
          ],
          [
            otherInvoiceId,
            draftContent({
              number: DocumentNumber.make("2/12/2026"),
              buyer: buyerWith(noTaxId, address("PL", "ul. Krótka 7", "80-001", "Gdańsk")),
            }),
          ],
        ],
        submits: [taken, taken],
        statuses: [
          accepted,
          Effect.succeed(KsefSubmissionStatus.Accepted({ ksefNumber: FIRST_ATTEMPT_KSEF_NUMBER })),
        ],
      });

      return inWorld(
        world,
        Effect.gen(function* () {
          yield* send(invoiceId);
          yield* check(invoiceId);
          yield* send(otherInvoiceId);
          yield* check(otherInvoiceId);

          assert.deepStrictEqual(
            world.booked.map(({ entry }) => [
              entry.counterpartyCountryCode,
              entry.counterpartyTaxId,
            ]),
            [
              [CountryCode.make("US"), CounterpartyTaxId.make("987654321")],
              [null, null],
            ],
          );
        }),
      );
    },
  );

  it.effect("accepts an invoice sent to the test environment without booking it", () => {
    const world = makeWorld({ environment: "test", submits: [taken], statuses: [accepted] });

    return inWorld(
      world,
      Effect.gen(function* () {
        const sent = yield* send();
        const settled = yield* check();

        assert.strictEqual(world.submitted[0]?.credentials.environment, "test");
        assert.deepStrictEqual(
          Invoice.guards.Processing(sent) ? sent.booking : null,
          InvoiceBooking.cases.Skipped.make({ reason: "test_environment" }),
        );
        assert.strictEqual(settled._tag, "Accepted");
        assert.deepStrictEqual(world.booked, []);
      }),
    );
  });

  it.effect("reopens the draft with KSeF's code and reason when KSeF rejected the invoice", () => {
    const world = makeWorld({ submits: [taken], statuses: [rejected] });

    return inWorld(
      world,
      Effect.gen(function* () {
        yield* send();
        yield* TestClock.adjust("30 seconds");

        const reopened = yield* check();
        const rejectedAt = DateTime.add(startedAt, { seconds: 30 });

        assert.deepStrictEqual(
          reopened,
          Invoice.cases.Draft.make({
            id: invoiceId,
            revision: 2,
            content: draftContentOf({ buyerId: null, document }),
            rejection: {
              code: 450,
              reason:
                "KSeF odrzucił fakturę (kod 450): Błąd weryfikacji semantyki dokumentu faktury.",
              rejectedAt,
            },
            updatedAt: rejectedAt,
          }),
        );
        assert.deepStrictEqual(yield* stored(), reopened);
        assert.deepStrictEqual(world.booked, []);
      }),
    );
  });

  it.effect("waits two minutes before handing an invoice of unknown fate to KSeF again", () => {
    const world = makeWorld({ submits: [unknown, taken] });

    return inWorld(
      world,
      Effect.gen(function* () {
        const sending = yield* send();
        const atOnce = yield* check();

        yield* TestClock.adjust("119 seconds");

        const beforeTheClaimIsStale = yield* check();
        const sentAgainTooEarly = yield* send();

        assert.deepStrictEqual(atOnce, sending);
        assert.deepStrictEqual(beforeTheClaimIsStale, sending);
        assert.deepStrictEqual(sentAgainTooEarly, sending);
        assert.strictEqual(world.submitted.length, 1);

        yield* TestClock.adjust("2 seconds");

        const resumed = yield* check();

        assert.strictEqual(resumed._tag, "Processing");
        assert.strictEqual(world.submitted.length, 2);
        assert.strictEqual(world.submitted[1]?.xml, world.submitted[0]?.xml);
        assert.strictEqual(world.submitted[1]?.xml, xmlBuiltAtStart);
        assert.strictEqual(Invoice.guards.Processing(resumed) ? resumed.lastFailure : "", null);
      }),
    );
  });

  it.effect(
    "settles a duplicate under the KSeF Number of the first attempt when KSeF holds the same file",
    () => {
      const world = makeWorld({
        submits: [unknown, taken],
        statuses: [duplicate],
        locates: [() => Effect.succeedSome(FIRST_ATTEMPT_KSEF_NUMBER)],
      });

      return inWorld(
        world,
        Effect.gen(function* () {
          yield* send();
          yield* TestClock.adjust("121 seconds");
          yield* check();

          const settled = yield* check();

          assert.strictEqual(settled._tag, "Accepted");
          assert.strictEqual(
            Invoice.guards.Accepted(settled) ? settled.ksefNumber : null,
            FIRST_ATTEMPT_KSEF_NUMBER,
          );
          assert.strictEqual(world.located.length, 1);
          assert.strictEqual(world.located[0]?.number, "12/12/2026");
          assert.strictEqual(world.located[0]?.issueDate, "2026-12-14");
          assert.strictEqual(world.located[0]?.xml, xmlBuiltAtStart);
          assert.strictEqual(world.located[0]?.originalSessionReference, null);
          assert.deepStrictEqual(
            world.booked.map(({ entry }) => entry.ksefNumber),
            [FIRST_ATTEMPT_KSEF_NUMBER],
          );
        }),
      );
    },
  );

  it.effect(
    "settles a duplicate from the session of the first attempt while KSeF's search does not list the invoice yet",
    () => {
      const world = makeWorld({
        submits: [unknown, taken],
        statuses: [duplicateOfTheFirstAttempt],
        locates: [listedOnlyInTheSessionOfTheFirstAttempt],
      });

      return inWorld(
        world,
        Effect.gen(function* () {
          yield* send();
          yield* TestClock.adjust("121 seconds");
          yield* check();

          const settled = yield* check();

          assert.strictEqual(settled._tag, "Accepted");
          assert.strictEqual(
            Invoice.guards.Accepted(settled) ? settled.ksefNumber : null,
            FIRST_ATTEMPT_KSEF_NUMBER,
          );
          assert.strictEqual(
            world.located[0]?.originalSessionReference,
            FIRST_ATTEMPT_SESSION_REFERENCE,
          );
          assert.deepStrictEqual(
            world.booked.map(({ entry }) => entry.ksefNumber),
            [FIRST_ATTEMPT_KSEF_NUMBER],
          );
        }),
      );
    },
  );

  it.effect("reopens the draft when the duplicate is another invoice with this number", () => {
    const world = makeWorld({
      submits: [taken],
      statuses: [duplicate],
      locates: [() => Effect.succeedNone],
    });

    return inWorld(
      world,
      Effect.gen(function* () {
        yield* send();

        const reopened = yield* check();

        assert.deepStrictEqual(
          reopened,
          Invoice.cases.Draft.make({
            id: invoiceId,
            revision: 2,
            content: draftContentOf({ buyerId: null, document }),
            rejection: {
              code: null,
              reason:
                "KSeF ma już inną fakturę o tym numerze. Zmień numer faktury i wyślij ją ponownie.",
              rejectedAt: startedAt,
            },
            updatedAt: startedAt,
          }),
        );
        assert.deepStrictEqual(world.booked, []);
      }),
    );
  });

  it.effect(
    "keeps the invoice Processing with the reason when KSeF cannot be asked, and settles later",
    () => {
      const world = makeWorld({
        submits: [taken],
        statuses: [ksefIsDown, duplicate, accepted],
        locates: [
          () => Effect.fail(new KsefApiError({ reason: "KSeF nie odpowiada na wyszukiwanie." })),
        ],
      });

      return inWorld(
        world,
        Effect.gen(function* () {
          yield* send();

          const afterStatusFailure = yield* check();
          const afterSearchFailure = yield* check();
          const settled = yield* check();

          assert.strictEqual(afterStatusFailure._tag, "Processing");
          assert.strictEqual(
            Invoice.guards.Processing(afterStatusFailure) ? afterStatusFailure.lastFailure : null,
            "KSeF nie odpowiada.",
          );
          assert.strictEqual(
            Invoice.guards.Processing(afterSearchFailure) ? afterSearchFailure.lastFailure : null,
            "KSeF nie odpowiada na wyszukiwanie.",
          );
          assert.strictEqual(settled._tag, "Accepted");
          assert.strictEqual(world.booked.length, 1);
        }),
      );
    },
  );

  it.effect(
    "calls KSeF only through a KSeF Connection to the environment the invoice was sent to",
    () => {
      const world = makeWorld({
        environment: "test",
        submits: [unknown, taken],
        statuses: [accepted],
      });

      return inWorld(
        world,
        Effect.gen(function* () {
          yield* send();
          yield* TestClock.adjust("5 minutes");

          world.connectTo("prod");

          const onAnotherEnvironment = yield* check();

          world.connectTo(null);

          const withoutAConnection = yield* check();

          assert.strictEqual(onAnotherEnvironment._tag, "Sending");
          assert.strictEqual(
            Invoice.guards.Sending(onAnotherEnvironment) ? onAnotherEnvironment.lastFailure : null,
            "Faktura została wysłana do środowiska KSeF „test”, a zapisane połączenie wskazuje „prod”. Zapisz połączenie ze środowiskiem „test”, żeby dokończyć wysyłkę.",
          );
          assert.strictEqual(
            Invoice.guards.Sending(withoutAConnection) ? withoutAConnection.lastFailure : null,
            "Brak zapisanego połączenia z KSeF. Zapisz token KSeF 2.0 w ustawieniach połączenia z KSeF.",
          );
          assert.strictEqual(world.submitted.length, 1);

          world.connectTo("test");

          const resumed = yield* check();

          world.connectTo("prod");

          const processingElsewhere = yield* check();

          world.connectTo("test");

          const settled = yield* check();

          assert.strictEqual(resumed._tag, "Processing");
          assert.strictEqual(processingElsewhere._tag, "Processing");
          assert.strictEqual(world.checked.length, 1);
          assert.strictEqual(world.submitted[1]?.credentials.environment, "test");
          assert.strictEqual(world.checked[0]?.credentials.environment, "test");
          assert.strictEqual(settled._tag, "Accepted");
        }),
      );
    },
  );
});

describe("InvoiceService.check after the process died", () => {
  it.effect("after the freeze and before the KSeF call: claims the invoice and submits it", () => {
    const world = makeWorld({ submits: [taken] });

    return inWorld(
      world,
      Effect.gen(function* () {
        yield* freezeDirectly();

        const resumed = yield* check();

        assert.strictEqual(resumed._tag, "Processing");
        assert.strictEqual(world.submitted.length, 1);
        assert.strictEqual(world.submitted[0]?.xml, xmlBuiltAtStart);
      }),
    );
  });

  it.effect(
    "during the KSeF call when the file never arrived: submits the stored bytes after two minutes",
    () => {
      const world = makeWorld({ submits: [taken], statuses: [accepted] });

      return inWorld(
        world,
        Effect.gen(function* () {
          yield* freezeDirectly();
          yield* claimDirectly;

          const whileTheClaimHolds = yield* check();

          assert.strictEqual(whileTheClaimHolds._tag, "Sending");
          assert.deepStrictEqual(world.submitted, []);

          yield* TestClock.adjust("121 seconds");

          const resumed = yield* check();
          const settled = yield* check();

          assert.strictEqual(resumed._tag, "Processing");
          assert.strictEqual(world.submitted[0]?.xml, xmlBuiltAtStart);
          assert.strictEqual(settled._tag, "Accepted");
          assert.strictEqual(world.booked.length, 1);
        }),
      );
    },
  );

  it.effect(
    "during the KSeF call when the file did arrive: the duplicate settles under the first KSeF Number",
    () => {
      const world = makeWorld({
        submits: [taken],
        statuses: [duplicate],
        locates: [() => Effect.succeedSome(FIRST_ATTEMPT_KSEF_NUMBER)],
      });

      return inWorld(
        world,
        Effect.gen(function* () {
          yield* freezeDirectly();
          yield* claimDirectly;
          yield* TestClock.adjust("121 seconds");
          yield* check();

          const settled = yield* check();

          assert.strictEqual(
            Invoice.guards.Accepted(settled) ? settled.ksefNumber : null,
            FIRST_ATTEMPT_KSEF_NUMBER,
          );
          assert.strictEqual(world.submitted.length, 1);
          assert.strictEqual(world.located[0]?.xml, xmlBuiltAtStart);
          assert.deepStrictEqual(
            world.booked.map(({ entry }) => entry.ksefNumber),
            [FIRST_ATTEMPT_KSEF_NUMBER],
          );
        }),
      );
    },
  );

  it.effect(
    "after the submission was recorded, or after KSeF accepted and before the booking: asks, books, accepts",
    () => {
      const world = makeWorld({ statuses: [accepted] });

      return inWorld(
        world,
        Effect.gen(function* () {
          yield* freezeDirectly();
          yield* claimDirectly;
          yield* recordSubmissionDirectly;

          const settled = yield* check();

          assert.strictEqual(settled._tag, "Accepted");
          assert.deepStrictEqual(world.submitted, []);
          assert.strictEqual(world.booked.length, 1);
        }),
      );
    },
  );

  it.effect("after the booking and before the acceptance: books nothing more and accepts", () => {
    const world = makeWorld({ statuses: [accepted] });

    return inWorld(
      world,
      Effect.gen(function* () {
        yield* freezeDirectly();
        yield* claimDirectly;
        yield* recordSubmissionDirectly;
        yield* RevenueEntryStore.use((entries) =>
          entries.bookInvoiceOnce({
            ownerId: alice,
            invoiceId,
            entry: {
              entryDate: IsoDate.make("2026-12-14"),
              revenueDate: IsoDate.make("2026-12-10"),
              documentNumber: DocumentNumber.make("12/12/2026"),
              ksefNumber: KSEF_NUMBER,
              counterpartyCountryCode: null,
              counterpartyTaxId: null,
              amountGrosze: Grosze.make(33_330),
              lumpSumRate: "12",
              notes: null,
              foreignCurrency: null,
            },
            createdAt: startedAt,
          }),
        );

        const settled = yield* check();

        assert.strictEqual(settled._tag, "Accepted");
        assert.strictEqual(world.booked.length, 1);
        assert.strictEqual(world.booked[0]?.entry.entryDate, "2026-12-14");
      }),
    );
  });

  it.effect("after KSeF rejected and before the draft reopened: reopens it", () => {
    const world = makeWorld({ statuses: [rejected] });

    return inWorld(
      world,
      Effect.gen(function* () {
        yield* freezeDirectly();
        yield* claimDirectly;
        yield* recordSubmissionDirectly;

        const reopened = yield* check();

        assert.strictEqual(reopened._tag, "Draft");
        assert.strictEqual(Invoice.guards.Draft(reopened) ? reopened.rejection?.code : null, 450);
        assert.deepStrictEqual(world.booked, []);
      }),
    );
  });
});
