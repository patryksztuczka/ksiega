import { assert, describe, it } from "@effect/vitest";
import { BankAccount, BankAccountNumber } from "@ksiega/domain/accounting/bank-account";
import { BuyerName, BuyerTaxIdentifier } from "@ksiega/domain/accounting/buyer";
import {
  Invoice,
  InvoiceBooking,
  InvoiceBuyer,
  InvoiceDocument,
  InvoiceId,
  InvoiceLine,
  InvoiceSeller,
  InvoiceVat,
  ItemName,
  ItemUnit,
  QuantityThousandths,
  UnitPriceMinor,
} from "@ksiega/domain/accounting/invoice";
import type { InvoiceDraftContent } from "@ksiega/domain/accounting/invoice";
import { CurrencyCode, IsoDate, NonNegativeGrosze } from "@ksiega/domain/accounting/money";
import {
  City,
  CountryCode,
  PostalAddress,
  PostalCode,
  Street,
} from "@ksiega/domain/accounting/postal-address";
import { DocumentNumber, KsefNumber } from "@ksiega/domain/accounting/revenue-entry";
import { Nip } from "@ksiega/domain/accounting/taxpayer-profile";
import { Clock, DateTime, Deferred, Duration, Effect, Layer, Queue, Ref } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { TestClock } from "effect/testing";

import { clientLayer } from "../atom-runtime/index.ts";
import { McpClientDirectory, SignInMethodsClient } from "../identity/index.ts";
import { AccountingUnavailableError } from "./accounting-client.errors.ts";
import { AccountingClient } from "./accounting-client.ts";
import { followInvoice, invoice, invoiceXml, saveInvoiceDraft } from "./accounting.atoms.ts";

const emptyContent: InvoiceDraftContent = {
  number: null,
  issueDate: null,
  saleDate: null,
  paymentDueDate: null,
  lumpSumRate: null,
  vatTreatment: null,
  currency: CurrencyCode.make("PLN"),
  buyerId: null,
  buyer: { name: null, taxIdentifier: null, address: null, email: null },
  items: [],
  notes: null,
  paidOn: null,
};

const slowDraft = InvoiceId.make("11111111-1111-4111-8111-111111111111");

const quickDraft = InvoiceId.make("22222222-2222-4222-8222-222222222222");

describe("saveInvoiceDraft", () => {
  it.effect("lets a slow save of one draft finish while another draft is saved", () =>
    Effect.gen(function* () {
      const saved = yield* Ref.make<ReadonlyArray<InvoiceId>>([]);
      const slowSaveMayFinish = yield* Deferred.make<void>();

      const layer = Layer.mergeAll(
        Layer.mock(AccountingClient, {
          saveInvoiceDraft: (id, content) =>
            (id === slowDraft ? Deferred.await(slowSaveMayFinish) : Effect.void).pipe(
              Effect.andThen(Ref.update(saved, (ids) => [...ids, id])),
              Effect.as(
                Invoice.cases.Draft.make({
                  id,
                  revision: 1,
                  content,
                  rejection: null,
                  updatedAt: DateTime.makeUnsafe("2026-12-14T10:00:00Z"),
                }),
              ),
            ),
        }),
        Layer.mock(SignInMethodsClient, {}),
        Layer.mock(McpClientDirectory, {}),
      );

      const registry = AtomRegistry.make({
        initialValues: [Atom.initialValue(clientLayer, layer)],
      });

      registry.set(saveInvoiceDraft(slowDraft), { content: emptyContent, delayMs: 0 });
      registry.set(saveInvoiceDraft(quickDraft), { content: emptyContent, delayMs: 0 });

      yield* AtomRegistry.getResult(registry, saveInvoiceDraft(quickDraft), {
        suspendOnWaiting: true,
      });
      yield* Deferred.succeed(slowSaveMayFinish, undefined);
      yield* AtomRegistry.getResult(registry, saveInvoiceDraft(slowDraft), {
        suspendOnWaiting: true,
      });

      assert.deepStrictEqual(yield* Ref.get(saved), [quickDraft, slowDraft]);
    }),
  );
});

const followed = InvoiceId.make("33333333-3333-4333-8333-333333333333");

const address = new PostalAddress({
  countryCode: CountryCode.make("PL"),
  street: Street.make("ul. Prosta 12/3"),
  postalCode: PostalCode.make("00-950"),
  city: City.make("Warszawa"),
});

const frozen = {
  id: followed,
  buyerId: null,
  document: new InvoiceDocument({
    number: DocumentNumber.make("6/12/2026"),
    issueDate: IsoDate.make("2026-12-01"),
    saleDate: IsoDate.make("2026-11-30"),
    paymentDueDate: IsoDate.make("2026-12-15"),
    currency: CurrencyCode.make("PLN"),
    seller: new InvoiceSeller({ nip: Nip.make("5261040828"), name: "Jan Kowalski", address }),
    buyer: new InvoiceBuyer({
      name: BuyerName.make("Pracownia Kodu sp. z o.o."),
      taxIdentifier: BuyerTaxIdentifier.cases.PolishNip.make({ nip: Nip.make("1234563218") }),
      address,
      email: null,
    }),
    lines: [
      new InvoiceLine({
        name: ItemName.make("Usługi programistyczne"),
        quantity: QuantityThousandths.make(1000),
        unit: ItemUnit.make("szt."),
        unitPriceMinor: UnitPriceMinor.make(100_000),
        valueMinor: NonNegativeGrosze.make(100_000),
      }),
    ],
    totalMinor: NonNegativeGrosze.make(100_000),
    bankAccount: new BankAccount({
      currency: CurrencyCode.make("PLN"),
      accountNumber: BankAccountNumber.make("61109010140000071219812874"),
      swift: null,
      bankName: null,
    }),
    paidOn: null,
    vat: InvoiceVat.cases.Exempt.make({ basis: "art113_1" }),
    lumpSumRate: "12",
    notes: null,
  }),
  booking: InvoiceBooking.cases.Skipped.make({ reason: "test_environment" }),
  ksefEnvironment: "test",
  frozenAt: DateTime.makeUnsafe("2026-12-14T10:00:00Z"),
} as const;

const processing = Invoice.cases.Processing.make({
  ...frozen,
  submission: {
    sessionReference: "20261214-SE-1",
    invoiceReference: "20261214-EE-1",
    submittedAt: DateTime.makeUnsafe("2026-12-14T10:00:01Z"),
  },
  lastFailure: null,
});

const accepted = Invoice.cases.Accepted.make({
  ...frozen,
  ksefNumber: KsefNumber.make("5261040828-20261214-0123456789AB-CD"),
  acceptedAt: DateTime.makeUnsafe("2026-12-14T10:00:05Z"),
});

const rejected = Invoice.cases.Draft.make({
  id: followed,
  revision: 3,
  content: emptyContent,
  rejection: {
    code: 450,
    reason: "Błąd weryfikacji semantyki dokumentu faktury",
    rejectedAt: DateTime.makeUnsafe("2026-12-14T10:00:05Z"),
  },
  updatedAt: DateTime.makeUnsafe("2026-12-14T10:00:05Z"),
});

const followedThrough = (answers: ReadonlyArray<Invoice>) =>
  Effect.gen(function* () {
    const clock = yield* Clock.Clock;
    const checkedAt = yield* Queue.unbounded<number>();
    const remaining = yield* Ref.make(answers);
    const loads = yield* Ref.make(0);
    const stored = yield* Ref.make<Invoice>(processing);

    const layer = Layer.mergeAll(
      Layer.mock(AccountingClient, {
        getInvoice: () =>
          Ref.update(loads, (count) => count + 1).pipe(Effect.andThen(Ref.get(stored))),
        checkInvoice: () =>
          Effect.gen(function* () {
            const [next = processing, ...rest] = yield* Ref.get(remaining);

            yield* Ref.set(remaining, rest);
            yield* Ref.set(stored, next);
            yield* Queue.offer(checkedAt, yield* Clock.currentTimeMillis);

            return next;
          }),
      }),
      Layer.mock(SignInMethodsClient, {}),
      Layer.mock(McpClientDirectory, {}),
      Layer.succeed(Clock.Clock, clock),
    );

    const registry = AtomRegistry.make({
      initialValues: [Atom.initialValue(clientLayer, layer)],
    });

    yield* AtomRegistry.mount(registry, invoice(followed));
    yield* AtomRegistry.getResult(registry, invoice(followed), { suspendOnWaiting: true });
    yield* AtomRegistry.mount(registry, followInvoice(followed));

    const shown = AtomRegistry.getResult(registry, invoice(followed), { suspendOnWaiting: true });

    const settled = AtomRegistry.getResult(registry, followInvoice(followed), {
      suspendOnWaiting: true,
    });

    return { checkedAt, loads, shown, settled };
  });

describe("followInvoice", () => {
  it.effect("checks at once, then every two seconds, and stops when KSeF accepts", () =>
    Effect.gen(function* () {
      const { checkedAt, shown, settled } = yield* followedThrough([
        processing,
        processing,
        accepted,
      ]);

      assert.strictEqual(yield* Queue.take(checkedAt), 0);

      yield* TestClock.adjust(Duration.seconds(2));

      assert.strictEqual(yield* Queue.take(checkedAt), 2000);

      yield* TestClock.adjust(Duration.seconds(2));

      assert.strictEqual(yield* Queue.take(checkedAt), 4000);

      yield* settled;

      assert.strictEqual((yield* shown)._tag, "Accepted");

      yield* TestClock.adjust(Duration.minutes(10));

      assert.strictEqual(yield* Queue.size(checkedAt), 0);
    }),
  );

  it.effect("stops when KSeF sends the invoice back as a draft", () =>
    Effect.gen(function* () {
      const { checkedAt, shown, settled } = yield* followedThrough([rejected]);

      yield* settled;

      assert.strictEqual(yield* shown, rejected);

      yield* TestClock.adjust(Duration.minutes(10));

      assert.deepStrictEqual(yield* Queue.takeAll(checkedAt), [0]);
    }),
  );

  it.effect("slows down to five seconds after half a minute, then to fifteen", () =>
    Effect.gen(function* () {
      const { checkedAt } = yield* followedThrough([]);

      yield* TestClock.adjust(Duration.seconds(30));

      assert.deepStrictEqual((yield* Queue.takeN(checkedAt, 16)).slice(-2), [28_000, 30_000]);

      yield* TestClock.adjust(Duration.seconds(150));

      const nextMinutes = yield* Queue.takeN(checkedAt, 30);

      assert.deepStrictEqual(nextMinutes.slice(0, 2), [35_000, 40_000]);
      assert.strictEqual(nextMinutes.at(-1), 180_000);

      yield* TestClock.adjust(Duration.seconds(30));

      assert.deepStrictEqual(yield* Queue.takeN(checkedAt, 2), [195_000, 210_000]);
    }),
  );

  it.effect("loads the invoice again only when a check changes what is shown", () =>
    Effect.gen(function* () {
      const failing = Invoice.cases.Processing.make({ ...processing, lastFailure: "KSeF 503" });
      const { checkedAt, loads, shown } = yield* followedThrough([processing, failing, failing]);

      yield* Queue.take(checkedAt);

      assert.strictEqual(yield* Ref.get(loads), 1);

      yield* TestClock.adjust(Duration.seconds(2));
      yield* Queue.take(checkedAt);

      assert.strictEqual((yield* shown)._tag, "Processing");
      assert.strictEqual(yield* Ref.get(loads), 2);

      yield* TestClock.adjust(Duration.seconds(2));
      yield* Queue.take(checkedAt);

      assert.strictEqual(yield* Ref.get(loads), 2);
    }),
  );

  it.effect("keeps checking when the app cannot reach its server", () =>
    Effect.gen(function* () {
      const clock = yield* Clock.Clock;
      const checkedAt = yield* Queue.unbounded<number>();

      const layer = Layer.mergeAll(
        Layer.mock(AccountingClient, {
          getInvoice: () => Effect.succeed(processing),
          checkInvoice: () =>
            Effect.gen(function* () {
              yield* Queue.offer(checkedAt, yield* Clock.currentTimeMillis);

              return yield* new AccountingUnavailableError({ reason: "offline" });
            }),
        }),
        Layer.mock(SignInMethodsClient, {}),
        Layer.mock(McpClientDirectory, {}),
        Layer.succeed(Clock.Clock, clock),
      );

      const registry = AtomRegistry.make({
        initialValues: [Atom.initialValue(clientLayer, layer)],
      });

      yield* AtomRegistry.mount(registry, followInvoice(followed));
      yield* TestClock.adjust(Duration.seconds(2));

      assert.deepStrictEqual(yield* Queue.takeN(checkedAt, 2), [0, 2000]);
    }),
  );
});

describe("invoiceXml", () => {
  it.effect("carries the SHA-256 of the file's UTF-8 bytes in Base64URL without padding", () =>
    Effect.gen(function* () {
      const xml = "<Faktura><P_2>ZAŻÓŁĆ/16/2026</P_2></Faktura>";

      const layer = Layer.mergeAll(
        Layer.mock(AccountingClient, {
          getInvoiceXml: () => Effect.succeed({ fileName: "faktura-ZAŻÓŁĆ-16-2026.xml", xml }),
        }),
        Layer.mock(SignInMethodsClient, {}),
        Layer.mock(McpClientDirectory, {}),
      );

      const registry = AtomRegistry.make({
        initialValues: [Atom.initialValue(clientLayer, layer)],
      });

      const file = yield* AtomRegistry.getResult(registry, invoiceXml(followed), {
        suspendOnWaiting: true,
      });

      assert.strictEqual(file.fileName, "faktura-ZAŻÓŁĆ-16-2026.xml");
      assert.strictEqual(file.sha256Base64Url, "MT1otTDEPKVY6Ebxd4fJQ56TmmZ8qwToLv-_7GWPTbU");
      assert.strictEqual(new TextDecoder().decode(file.bytes), xml);
      assert.strictEqual(file.bytes.byteLength, 48);
    }),
  );
});
