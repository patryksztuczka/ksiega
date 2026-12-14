import { assert, describe, layer } from "@effect/vitest";
import {
  BuyerStore,
  InvoiceStore,
  KsefGateway,
  KsefImportService,
  NbpRateProvider,
  RevenueEntryStore,
  SecretCipher,
} from "@ksiega/core/accounting";
import { BankAccount, BankAccountNumber, BankName } from "@ksiega/domain/accounting/bank-account";
import {
  BuyerId,
  BuyerName,
  BuyerTaxIdentifier,
  EuVatNumber,
} from "@ksiega/domain/accounting/buyer";
import type { SaveBuyerInput } from "@ksiega/domain/accounting/buyer";
import {
  Invoice,
  InvoiceBooking,
  InvoiceBuyer,
  InvoiceDocument,
  InvoiceId,
  InvoiceLine,
  InvoiceRejection,
  InvoiceSeller,
  InvoiceVat,
  ItemName,
  ItemUnit,
  QuantityThousandths,
  UnitPriceMinor,
} from "@ksiega/domain/accounting/invoice";
import type { InvoiceDraftContent } from "@ksiega/domain/accounting/invoice";
import { CurrencyCode, Grosze, IsoDate, NonNegativeGrosze } from "@ksiega/domain/accounting/money";
import {
  City,
  CountryCode,
  PostalAddress,
  PostalCode,
  Street,
} from "@ksiega/domain/accounting/postal-address";
import {
  CounterpartyTaxId,
  DocumentNumber,
  KsefNumber,
  RevenueEntry,
} from "@ksiega/domain/accounting/revenue-entry";
import { ContactEmail, Nip } from "@ksiega/domain/accounting/taxpayer-profile";
import { TaxYear } from "@ksiega/domain/accounting/zus-payment";
import { UserId } from "@ksiega/domain/identity/user";
import { DateTime, Effect, Layer, Option, Schema } from "effect";
import { SqlClient } from "effect/sql";
import type { SqlError } from "effect/sql";

import { AccountingRepositoryLayer } from "./index.ts";
import { PgTestLayer } from "./testing/pg-test.ts";

const OWNERS = [
  "buyers",
  "buyers-other",
  "drafts",
  "drafts-other",
  "links",
  "links-other",
  "statuses",
  "stats",
  "numbers",
  "listing",
  "checks",
  "freeze",
  "freeze-other",
  "claims",
  "transitions",
  "moments",
  "booking",
] as const;

const owner = (name: (typeof OWNERS)[number]) => UserId.make(`user-${name}`);

const seedUsers = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`
    insert into "users" ${sql.insert(
      OWNERS.map((name) => ({
        id: `user-${name}`,
        name,
        email: `${name}@example.com`,
        emailVerified: true,
      })),
    )}
  `;
});

const StoresOnPostgres = AccountingRepositoryLayer.pipe(
  Layer.provideMerge(Layer.effectDiscard(seedUsers).pipe(Layer.provideMerge(PgTestLayer))),
);

const uuid = (group: number, index: number) =>
  `00000000-0000-4000-8${String(group).padStart(3, "0")}-${String(index).padStart(12, "0")}`;

const buyerId = (index: number) => BuyerId.make(uuid(1, index));

const invoiceId = (index: number) => InvoiceId.make(uuid(2, index));

const now = DateTime.makeUnsafe("2026-12-14T10:00:00.000Z");

const later = DateTime.makeUnsafe("2026-12-14T10:05:00.000Z");

const address = (countryCode: string, street: string, postalCode: string, city: string) =>
  new PostalAddress({
    countryCode: CountryCode.make(countryCode),
    street: Street.make(street),
    postalCode: PostalCode.make(postalCode),
    city: City.make(city),
  });

const acme = (id: BuyerId, patch: Partial<SaveBuyerInput> = {}): SaveBuyerInput => ({
  id,
  name: BuyerName.make("Acme sp. z o.o."),
  taxIdentifier: BuyerTaxIdentifier.cases.PolishNip.make({ nip: Nip.make("1132191233") }),
  address: address("PL", "ul. Długa 5", "31-147", "Kraków"),
  email: ContactEmail.make("faktury@acme.example"),
  ...patch,
});

const draft = (patch: Partial<InvoiceDraftContent> = {}): InvoiceDraftContent => ({
  number: DocumentNumber.make("12/12/2026"),
  issueDate: IsoDate.make("2026-12-14"),
  saleDate: IsoDate.make("2026-12-10"),
  paymentDueDate: IsoDate.make("2026-12-28"),
  lumpSumRate: "12",
  vatTreatment: "exempt",
  currency: CurrencyCode.make("PLN"),
  buyerId: null,
  buyer: {
    name: BuyerName.make("Acme sp. z o.o."),
    taxIdentifier: BuyerTaxIdentifier.cases.PolishNip.make({ nip: Nip.make("1132191233") }),
    address: address("PL", "ul. Długa 5", "31-147", "Kraków"),
    email: null,
  },
  items: [
    {
      name: ItemName.make("Programowanie"),
      quantity: QuantityThousandths.make(1500),
      unit: ItemUnit.make("godz."),
      unitPriceMinor: UnitPriceMinor.make(20_000),
    },
    { name: null, quantity: null, unit: null, unitPriceMinor: null },
  ],
  notes: null,
  paidOn: null,
  ...patch,
});

const documentNumbered = (number: string, issueDate: string) =>
  new InvoiceDocument({
    number: DocumentNumber.make(number),
    issueDate: IsoDate.make(issueDate),
    saleDate: IsoDate.make(issueDate),
    paymentDueDate: IsoDate.make(issueDate),
    currency: CurrencyCode.make("PLN"),
    seller: new InvoiceSeller({
      nip: Nip.make("5261040828"),
      name: "Jan Kowalski Software",
      address: address("PL", "ul. Prosta 12/3", "00-950", "Warszawa"),
    }),
    buyer: new InvoiceBuyer({
      name: BuyerName.make("Acme sp. z o.o."),
      taxIdentifier: BuyerTaxIdentifier.cases.PolishNip.make({ nip: Nip.make("1132191233") }),
      address: address("PL", "ul. Długa 5", "31-147", "Kraków"),
      email: null,
    }),
    lines: [
      new InvoiceLine({
        name: ItemName.make("Programowanie"),
        quantity: QuantityThousandths.make(1500),
        unit: ItemUnit.make("godz."),
        unitPriceMinor: UnitPriceMinor.make(20_000),
        valueMinor: NonNegativeGrosze.make(30_000),
      }),
    ],
    totalMinor: NonNegativeGrosze.make(30_000),
    bankAccount: new BankAccount({
      currency: CurrencyCode.make("PLN"),
      accountNumber: BankAccountNumber.make("61109010140000071219812874"),
      swift: null,
      bankName: BankName.make("Santander"),
    }),
    paidOn: null,
    vat: InvoiceVat.cases.Exempt.make({ basis: "art113_1" }),
    lumpSumRate: "12",
    notes: null,
  });

const plannedBooking = InvoiceBooking.cases.Planned.make({
  revenueDate: IsoDate.make("2026-12-10"),
  lumpSumRate: "12",
  amountGrosze: Grosze.make(30_000),
  foreignCurrency: null,
});

const skippedBooking = InvoiceBooking.cases.Skipped.make({ reason: "test_environment" });

const jsonOf = <S extends Schema.Top & { readonly EncodingServices: never }>(
  schema: S,
  value: S["Type"],
) => Schema.encodeSync(Schema.fromJsonString(schema))(value);

const KSEF_NUMBER = "5261040828-20261214-0A1B2C-3D4E5F-A1";

interface SentRow {
  readonly id: InvoiceId;
  readonly ownerId: UserId;
  readonly status: "sending" | "processing" | "accepted";
  readonly number: string;
  readonly issueDate: string;
  readonly buyerId?: BuyerId | null;
  readonly booking?: InvoiceBooking;
  readonly ksefNumber?: string;
}

const sentRow = ({ id, ownerId, status, number, issueDate, ...row }: SentRow) => ({
  id,
  ownerId,
  status,
  buyerId: row.buyerId ?? null,
  document: jsonOf(InvoiceDocument, documentNumbered(number, issueDate)),
  booking: jsonOf(InvoiceBooking, row.booking ?? plannedBooking),
  xml: "<Faktura/>",
  ksefEnvironment: "test",
  frozenAt: "2026-12-14T10:00:00Z",
  lastFailure: status === "sending" ? "KSeF nie odpowiada" : null,
  ksefSessionReference: status === "sending" ? null : "20261214-SE-1",
  ksefInvoiceReference: status === "sending" ? null : "20261214-EE-1",
  submittedAt: status === "sending" ? null : "2026-12-14T10:00:05Z",
  ksefNumber: status === "accepted" ? (row.ksefNumber ?? KSEF_NUMBER) : null,
  acceptedAt: status === "accepted" ? "2026-12-14T10:01:00Z" : null,
  createdAt: "2026-12-14T09:00:00Z",
  updatedAt: "2026-12-14T10:01:00Z",
});

const insertSent = (row: SentRow) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    yield* sql`insert into "invoices" ${sql.insert(sentRow(row))}`;
  });

const ViolatedConstraint = Schema.Struct({ constraint: Schema.String });

const constraintRefusing = <A, R>(statement: Effect.Effect<A, SqlError.SqlError, R>) =>
  statement.pipe(
    Effect.flip,
    Effect.map(
      (error) => Schema.decodeUnknownSync(ViolatedConstraint)(error.reason.cause).constraint,
    ),
  );

const frozenXml = '<?xml version="1.0" encoding="UTF-8"?>\n<Faktura>12/12/2026</Faktura>\n';

const freezing = (ownerId: UserId, id: InvoiceId, number: string, revision = 1) => ({
  ownerId,
  id,
  revision,
  document: documentNumbered(number, "2026-12-14"),
  booking: plannedBooking,
  xml: frozenXml,
  ksefEnvironment: "prod" as const,
  now: later,
});

const submission = {
  sessionReference: "20261214-SO-2C3E6C8000-B675CF5D68-07",
  invoiceReference: "20261214-EE-319D7EE000-B67F415CDC-2C",
  submittedAt: DateTime.makeUnsafe("2026-12-14T10:05:03.000Z"),
};

const minutesAfter = (instant: DateTime.Utc, minutes: number) => DateTime.add(instant, { minutes });

const twoMinutesBefore = (instant: DateTime.Utc) => DateTime.subtract(instant, { minutes: 2 });

const rejectionAt = (rejectedAt: DateTime.Utc) => ({
  code: 450,
  reason: "KSeF odrzucił fakturę (kod 450): Błąd weryfikacji semantyki dokumentu faktury.",
  rejectedAt,
});

const StoredInvoice = Schema.Struct({
  status: Schema.String,
  revision: Schema.Int,
  hasDraft: Schema.Boolean,
  isFrozen: Schema.Boolean,
  isClaimed: Schema.Boolean,
  hasReferences: Schema.Boolean,
  ksefNumber: Schema.NullOr(Schema.String),
  hasRejection: Schema.Boolean,
  lastFailure: Schema.NullOr(Schema.String),
});

const storedInvoice = (id: InvoiceId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    const rows = yield* sql`
      select
        "status",
        "revision",
        "draft" is not null as "hasDraft",
        ("document" is not null and "booking" is not null and "xml" is not null
          and "ksefEnvironment" is not null and "frozenAt" is not null) as "isFrozen",
        "submissionClaimedAt" is not null as "isClaimed",
        ("ksefSessionReference" is not null and "ksefInvoiceReference" is not null
          and "submittedAt" is not null) as "hasReferences",
        "ksefNumber",
        "rejection" is not null as "hasRejection",
        "lastFailure"
      from "invoices" where "id" = ${id}
    `;

    return yield* Schema.decodeUnknownEffect(StoredInvoice)(rows[0]);
  }).pipe(Effect.orDie);

const bookedEntry = (number: string, ksefNumber: string) => ({
  entryDate: IsoDate.make("2026-12-15"),
  revenueDate: IsoDate.make("2026-12-10"),
  documentNumber: DocumentNumber.make(number),
  ksefNumber: KsefNumber.make(ksefNumber),
  counterpartyCountryCode: CountryCode.make("PL"),
  counterpartyTaxId: CounterpartyTaxId.make("1132191233"),
  amountGrosze: Grosze.make(30_000),
  lumpSumRate: "12" as const,
  notes: null,
  foreignCurrency: null,
});

const KsefImportOnPostgres = KsefImportService.layer.pipe(
  Layer.provide(Layer.mock(SecretCipher)({ isConfigured: false })),
  Layer.provide(Layer.mock(KsefGateway)({})),
  Layer.provide(Layer.mock(NbpRateProvider)({})),
);

const tagsOf = (invoices: ReadonlyArray<Invoice>) => invoices.map((invoice) => invoice._tag);

const numbersOf = (invoices: ReadonlyArray<Invoice>) =>
  invoices.map((invoice) =>
    Invoice.match(invoice, {
      Draft: ({ content }) => content.number,
      Sending: ({ document }) => document.number,
      Processing: ({ document }) => document.number,
      Accepted: ({ document }) => document.number,
    }),
  );

describe("Buyer and Invoice stores on Postgres", () => {
  layer(StoresOnPostgres)((it) => {
    it.effect("saves Buyers with each kind of tax identifier and lists them by name", () =>
      Effect.gen(function* () {
        const buyers = yield* BuyerStore;
        const ownerId = owner("buyers");

        const saved = yield* buyers.upsert({
          ownerId,
          updatedAt: now,
          buyer: acme(buyerId(1)),
        });

        yield* buyers.upsert({
          ownerId,
          updatedAt: now,
          buyer: acme(buyerId(2), {
            name: BuyerName.make("zeta GmbH"),
            taxIdentifier: BuyerTaxIdentifier.cases.EuVat.make({
              number: EuVatNumber.make("DE123456789"),
            }),
            address: address("DE", "Unter den Linden 1", "10117", "Berlin"),
            email: null,
          }),
        });

        yield* buyers.upsert({
          ownerId,
          updatedAt: now,
          buyer: acme(buyerId(3), {
            name: BuyerName.make("Brooklyn LLC"),
            taxIdentifier: BuyerTaxIdentifier.cases.Foreign.make({
              value: CounterpartyTaxId.make("12-3456789"),
            }),
            address: address("US", "350 Fifth Avenue", "10118", "New York"),
          }),
        });

        yield* buyers.upsert({
          ownerId,
          updatedAt: now,
          buyer: acme(buyerId(4), {
            name: BuyerName.make("Jan Nowak"),
            taxIdentifier: BuyerTaxIdentifier.cases.None.make({}),
          }),
        });

        const listed = yield* buyers.listByOwner(ownerId);

        assert.deepStrictEqual(Option.getOrThrow(saved), listed[0]);
        assert.deepStrictEqual(
          listed.map((buyer) => buyer.name),
          ["Acme sp. z o.o.", "Brooklyn LLC", "Jan Nowak", "zeta GmbH"],
        );
        assert.deepStrictEqual(
          listed.map((buyer) => buyer.taxIdentifier._tag),
          ["PolishNip", "Foreign", "None", "EuVat"],
        );
        assert.deepStrictEqual(
          listed[0]?.address,
          address("PL", "ul. Długa 5", "31-147", "Kraków"),
        );
        assert.strictEqual(listed[0]?.email, "faktury@acme.example");
        assert.deepStrictEqual(
          listed[3]?.taxIdentifier,
          BuyerTaxIdentifier.cases.EuVat.make({ number: EuVatNumber.make("DE123456789") }),
        );
        assert.strictEqual(listed[3]?.email, null);
        assert.deepStrictEqual(yield* buyers.listByOwner(owner("buyers-other")), []);
      }),
    );

    it.effect("replaces a Buyer saved again under the same id", () =>
      Effect.gen(function* () {
        const buyers = yield* BuyerStore;
        const ownerId = owner("buyers");

        const replaced = yield* buyers.upsert({
          ownerId,
          updatedAt: later,
          buyer: acme(buyerId(1), { name: BuyerName.make("Acme S.A."), email: null }),
        });

        const listed = yield* buyers.listByOwner(ownerId);

        assert.strictEqual(Option.getOrThrow(replaced).name, "Acme S.A.");
        assert.strictEqual(listed.length, 4);
        assert.strictEqual(listed[0]?.name, "Acme S.A.");
        assert.strictEqual(listed[0]?.email, null);
        assert.deepStrictEqual(listed[0]?.updatedAt, later);
      }),
    );

    it.effect("refuses to save or remove a Buyer under an id that another owner holds", () =>
      Effect.gen(function* () {
        const buyers = yield* BuyerStore;
        const intruder = owner("buyers-other");

        const hijacked = yield* buyers.upsert({
          ownerId: intruder,
          updatedAt: later,
          buyer: acme(buyerId(1), { name: BuyerName.make("Hijacked") }),
        });

        assert.isTrue(Option.isNone(hijacked));
        assert.isFalse(yield* buyers.remove(intruder, buyerId(1)));
        assert.deepStrictEqual(yield* buyers.listByOwner(intruder), []);

        const kept = yield* buyers.listByOwner(owner("buyers"));

        assert.strictEqual(kept[0]?.name, "Acme S.A.");
        assert.isTrue(yield* buyers.remove(owner("buyers"), buyerId(1)));
        assert.isFalse(yield* buyers.remove(owner("buyers"), buyerId(1)));
        assert.strictEqual((yield* buyers.listByOwner(owner("buyers"))).length, 3);
      }),
    );

    it.effect("creates a draft at revision 1 and gives its content back", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceStore;
        const ownerId = owner("drafts");

        const created = yield* invoices.saveDraft({
          ownerId,
          id: invoiceId(1),
          content: draft(),
          now,
        });

        const expected = Invoice.cases.Draft.make({
          id: invoiceId(1),
          revision: 1,
          content: draft(),
          rejection: null,
          updatedAt: now,
        });

        assert.deepStrictEqual(Option.getOrThrow(created), expected);
        assert.deepStrictEqual(
          Option.getOrThrow(yield* invoices.find(ownerId, invoiceId(1))),
          expected,
        );
      }),
    );

    it.effect("replaces a draft and moves its revision only when the content changed", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceStore;
        const ownerId = owner("drafts");
        const changed = draft({ number: DocumentNumber.make("13/12/2026"), items: [] });

        const replaced = Option.getOrThrow(
          yield* invoices.saveDraft({ ownerId, id: invoiceId(1), content: changed, now: later }),
        );

        assert.strictEqual(replaced.revision, 2);
        assert.deepStrictEqual(replaced.content, changed);
        assert.deepStrictEqual(replaced.updatedAt, later);

        const again = Option.getOrThrow(
          yield* invoices.saveDraft({
            ownerId,
            id: invoiceId(1),
            content: changed,
            now: DateTime.makeUnsafe("2026-12-14T11:00:00.000Z"),
          }),
        );

        assert.strictEqual(again.revision, 2);
        assert.deepStrictEqual(again.updatedAt, later);
        assert.deepStrictEqual(again.content, changed);
      }),
    );

    it.effect("hides a draft from another owner, who can neither replace nor remove it", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceStore;
        const intruder = owner("drafts-other");

        assert.isTrue(Option.isNone(yield* invoices.find(intruder, invoiceId(1))));
        assert.deepStrictEqual(
          yield* invoices.listByOwnerAndYear(intruder, TaxYear.make(2026)),
          [],
        );

        const hijacked = yield* invoices.saveDraft({
          ownerId: intruder,
          id: invoiceId(1),
          content: draft({ number: DocumentNumber.make("HIJACKED") }),
          now: later,
        });

        assert.isTrue(Option.isNone(hijacked));
        assert.isFalse(yield* invoices.removeDraft(intruder, invoiceId(1)));

        const kept = Option.getOrThrow(yield* invoices.find(owner("drafts"), invoiceId(1)));

        assert.deepStrictEqual(numbersOf([kept]), [DocumentNumber.make("13/12/2026")]);
      }),
    );

    it.effect("removes a draft once", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceStore;
        const ownerId = owner("drafts");

        assert.isTrue(yield* invoices.removeDraft(ownerId, invoiceId(1)));
        assert.isFalse(yield* invoices.removeDraft(ownerId, invoiceId(1)));
        assert.isTrue(Option.isNone(yield* invoices.find(ownerId, invoiceId(1))));
      }),
    );

    it.effect("links a draft to the owner's Buyer and to no one else's", () =>
      Effect.gen(function* () {
        const buyers = yield* BuyerStore;
        const invoices = yield* InvoiceStore;
        const ownerId = owner("links");

        yield* buyers.upsert({ ownerId, updatedAt: now, buyer: acme(buyerId(10)) });
        yield* buyers.upsert({
          ownerId: owner("links-other"),
          updatedAt: now,
          buyer: acme(buyerId(11)),
        });

        const linked = Option.getOrThrow(
          yield* invoices.saveDraft({
            ownerId,
            id: invoiceId(10),
            content: draft({ buyerId: buyerId(10) }),
            now,
          }),
        );

        const foreign = Option.getOrThrow(
          yield* invoices.saveDraft({
            ownerId,
            id: invoiceId(11),
            content: draft({ buyerId: buyerId(11) }),
            now,
          }),
        );

        assert.strictEqual(linked.content.buyerId, buyerId(10));
        assert.strictEqual(foreign.content.buyerId, null);

        const relinked = Option.getOrThrow(
          yield* invoices.saveDraft({ ownerId, id: invoiceId(10), content: draft(), now: later }),
        );

        assert.strictEqual(relinked.content.buyerId, null);
        assert.strictEqual(relinked.revision, 2);
      }),
    );

    it.effect(
      "removing a Buyer clears the link and leaves the invoices with their buyer data",
      () =>
        Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient;
          const buyers = yield* BuyerStore;
          const invoices = yield* InvoiceStore;
          const ownerId = owner("links");

          yield* invoices.saveDraft({
            ownerId,
            id: invoiceId(10),
            content: draft({ buyerId: buyerId(10) }),
            now: later,
          });
          yield* insertSent({
            id: invoiceId(12),
            ownerId,
            status: "accepted",
            number: "1/12/2026",
            issueDate: "2026-12-01",
            buyerId: buyerId(10),
          });

          assert.isTrue(yield* buyers.remove(ownerId, buyerId(10)));

          const openDraft = Option.getOrThrow(
            Option.filter(yield* invoices.find(ownerId, invoiceId(10)), Invoice.guards.Draft),
          );

          const accepted = Option.getOrThrow(
            Option.filter(yield* invoices.find(ownerId, invoiceId(12)), Invoice.guards.Accepted),
          );

          assert.strictEqual(openDraft.content.buyerId, null);
          assert.strictEqual(openDraft.content.buyer.name, "Acme sp. z o.o.");
          assert.strictEqual(accepted.buyerId, null);
          assert.strictEqual(accepted.document.buyer.name, "Acme sp. z o.o.");

          yield* sql`delete from "invoices" where "ownerId" = ${ownerId}`;
        }),
    );

    it.effect("reads an invoice in every status it can be stored in", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const invoices = yield* InvoiceStore;
        const ownerId = owner("statuses");

        const rejection = {
          code: 445,
          reason: "Błąd weryfikacji semantyki dokumentu",
          rejectedAt: DateTime.makeUnsafe("2026-12-13T08:00:00.000Z"),
        };

        yield* invoices.saveDraft({ ownerId, id: invoiceId(20), content: draft(), now });
        yield* sql`
          update "invoices" set "rejection" = ${jsonOf(InvoiceRejection, rejection)}::jsonb
          where "id" = ${invoiceId(20)}
        `;
        yield* insertSent({
          id: invoiceId(21),
          ownerId,
          status: "sending",
          number: "21/12/2026",
          issueDate: "2026-12-14",
          booking: skippedBooking,
        });
        yield* insertSent({
          id: invoiceId(22),
          ownerId,
          status: "processing",
          number: "22/12/2026",
          issueDate: "2026-12-14",
        });
        yield* insertSent({
          id: invoiceId(23),
          ownerId,
          status: "accepted",
          number: "23/12/2026",
          issueDate: "2026-12-14",
        });

        const rejected = Option.getOrThrow(
          Option.filter(yield* invoices.find(ownerId, invoiceId(20)), Invoice.guards.Draft),
        );

        const sending = Option.getOrThrow(yield* invoices.find(ownerId, invoiceId(21)));
        const processing = Option.getOrThrow(yield* invoices.find(ownerId, invoiceId(22)));
        const accepted = Option.getOrThrow(yield* invoices.find(ownerId, invoiceId(23)));

        assert.deepStrictEqual(rejected.rejection, rejection);
        assert.deepStrictEqual(
          sending,
          Invoice.cases.Sending.make({
            id: invoiceId(21),
            buyerId: null,
            document: documentNumbered("21/12/2026", "2026-12-14"),
            booking: skippedBooking,
            ksefEnvironment: "test",
            frozenAt: now,
            lastFailure: "KSeF nie odpowiada",
          }),
        );
        assert.deepStrictEqual(
          processing,
          Invoice.cases.Processing.make({
            id: invoiceId(22),
            buyerId: null,
            document: documentNumbered("22/12/2026", "2026-12-14"),
            booking: plannedBooking,
            ksefEnvironment: "test",
            frozenAt: now,
            lastFailure: null,
            submission: {
              sessionReference: "20261214-SE-1",
              invoiceReference: "20261214-EE-1",
              submittedAt: DateTime.makeUnsafe("2026-12-14T10:00:05.000Z"),
            },
          }),
        );
        assert.deepStrictEqual(
          accepted,
          Invoice.cases.Accepted.make({
            id: invoiceId(23),
            buyerId: null,
            document: documentNumbered("23/12/2026", "2026-12-14"),
            booking: plannedBooking,
            ksefEnvironment: "test",
            frozenAt: now,
            ksefNumber: KsefNumber.make(KSEF_NUMBER),
            acceptedAt: DateTime.makeUnsafe("2026-12-14T10:01:00.000Z"),
          }),
        );
      }),
    );

    it.effect("neither replaces nor removes an invoice that has been sent", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceStore;
        const ownerId = owner("statuses");

        for (const index of [21, 22, 23]) {
          const before = yield* invoices.find(ownerId, invoiceId(index));

          const saved = yield* invoices.saveDraft({
            ownerId,
            id: invoiceId(index),
            content: draft(),
            now: later,
          });

          assert.isTrue(Option.isNone(saved));
          assert.isFalse(yield* invoices.removeDraft(ownerId, invoiceId(index)));
          assert.deepStrictEqual(yield* invoices.find(ownerId, invoiceId(index)), before);
        }
      }),
    );

    it.effect("counts each Buyer's sent invoices and the date of the last one", () =>
      Effect.gen(function* () {
        const buyers = yield* BuyerStore;
        const invoices = yield* InvoiceStore;
        const ownerId = owner("stats");

        yield* buyers.upsert({ ownerId, updatedAt: now, buyer: acme(buyerId(30)) });
        yield* buyers.upsert({ ownerId, updatedAt: now, buyer: acme(buyerId(31)) });
        yield* buyers.upsert({ ownerId, updatedAt: now, buyer: acme(buyerId(32)) });

        assert.strictEqual((yield* invoices.statsByBuyer(ownerId)).size, 0);

        yield* insertSent({
          id: invoiceId(30),
          ownerId,
          status: "accepted",
          number: "1/11/2026",
          issueDate: "2026-11-05",
          buyerId: buyerId(30),
        });
        yield* insertSent({
          id: invoiceId(31),
          ownerId,
          status: "processing",
          number: "1/12/2026",
          issueDate: "2026-12-02",
          buyerId: buyerId(30),
        });
        yield* insertSent({
          id: invoiceId(32),
          ownerId,
          status: "sending",
          number: "2/12/2026",
          issueDate: "2026-12-01",
          buyerId: buyerId(31),
        });
        yield* invoices.saveDraft({
          ownerId,
          id: invoiceId(33),
          content: draft({ buyerId: buyerId(30), issueDate: IsoDate.make("2026-12-30") }),
          now,
        });
        yield* invoices.saveDraft({
          ownerId,
          id: invoiceId(34),
          content: draft({ buyerId: buyerId(32) }),
          now,
        });

        const stats = yield* invoices.statsByBuyer(ownerId);

        assert.deepStrictEqual(
          [...stats.entries()].toSorted(([left], [right]) => left.localeCompare(right)),
          [
            [buyerId(30), { invoiceCount: 2, lastInvoiceDate: IsoDate.make("2026-12-02") }],
            [buyerId(31), { invoiceCount: 1, lastInvoiceDate: IsoDate.make("2026-12-01") }],
          ],
        );
      }),
    );

    it.effect("finds the number of the invoice with the latest issue date", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceStore;
        const ownerId = owner("numbers");

        assert.isTrue(Option.isNone(yield* invoices.latestNumber(ownerId)));

        yield* invoices.saveDraft({
          ownerId,
          id: invoiceId(40),
          content: draft({ number: null, issueDate: IsoDate.make("2026-12-31") }),
          now,
        });

        assert.isTrue(Option.isNone(yield* invoices.latestNumber(ownerId)));

        yield* insertSent({
          id: invoiceId(41),
          ownerId,
          status: "accepted",
          number: "7/11/2026",
          issueDate: "2026-11-20",
        });

        assert.deepStrictEqual(
          yield* invoices.latestNumber(ownerId),
          Option.some(DocumentNumber.make("7/11/2026")),
        );

        yield* invoices.saveDraft({
          ownerId,
          id: invoiceId(42),
          content: draft({
            number: DocumentNumber.make("1/12/2026"),
            issueDate: IsoDate.make("2026-12-03"),
          }),
          now,
        });
        yield* invoices.saveDraft({
          ownerId,
          id: invoiceId(43),
          content: draft({ number: DocumentNumber.make("UNDATED"), issueDate: null }),
          now: later,
        });

        assert.deepStrictEqual(
          yield* invoices.latestNumber(ownerId),
          Option.some(DocumentNumber.make("1/12/2026")),
        );
      }),
    );

    it.effect(
      "lists drafts and invoices on their way first, then the year's accepted invoices, newest first",
      () =>
        Effect.gen(function* () {
          const invoices = yield* InvoiceStore;
          const ownerId = owner("listing");

          yield* insertSent({
            id: invoiceId(50),
            ownerId,
            status: "accepted",
            number: "A-2026-11",
            issueDate: "2026-11-10",
            ksefNumber: "5261040828-20261110-0A1B2C-3D4E5F-A1",
          });
          yield* insertSent({
            id: invoiceId(51),
            ownerId,
            status: "accepted",
            number: "A-2026-12",
            issueDate: "2026-12-10",
            ksefNumber: "5261040828-20261210-0A1B2C-3D4E5F-A1",
          });
          yield* insertSent({
            id: invoiceId(52),
            ownerId,
            status: "accepted",
            number: "A-2025-12",
            issueDate: "2025-12-31",
            ksefNumber: "5261040828-20251231-0A1B2C-3D4E5F-A1",
          });
          yield* insertSent({
            id: invoiceId(53),
            ownerId,
            status: "processing",
            number: "P-2025-12",
            issueDate: "2025-12-30",
          });
          yield* insertSent({
            id: invoiceId(54),
            ownerId,
            status: "sending",
            number: "S-2026-12",
            issueDate: "2026-12-12",
          });
          yield* invoices.saveDraft({
            ownerId,
            id: invoiceId(55),
            content: draft({
              number: DocumentNumber.make("D-2026-12"),
              issueDate: IsoDate.make("2026-12-11"),
            }),
            now,
          });
          yield* invoices.saveDraft({
            ownerId,
            id: invoiceId(56),
            content: draft({ number: DocumentNumber.make("D-UNDATED"), issueDate: null }),
            now,
          });

          const listed2026 = yield* invoices.listByOwnerAndYear(ownerId, TaxYear.make(2026));
          const listed2025 = yield* invoices.listByOwnerAndYear(ownerId, TaxYear.make(2025));

          assert.deepStrictEqual(numbersOf(listed2026), [
            DocumentNumber.make("D-UNDATED"),
            DocumentNumber.make("S-2026-12"),
            DocumentNumber.make("D-2026-12"),
            DocumentNumber.make("P-2025-12"),
            DocumentNumber.make("A-2026-12"),
            DocumentNumber.make("A-2026-11"),
          ]);
          assert.deepStrictEqual(tagsOf(listed2026), [
            "Draft",
            "Sending",
            "Draft",
            "Processing",
            "Accepted",
            "Accepted",
          ]);
          assert.deepStrictEqual(numbersOf(listed2025), [
            DocumentNumber.make("D-UNDATED"),
            DocumentNumber.make("S-2026-12"),
            DocumentNumber.make("D-2026-12"),
            DocumentNumber.make("P-2025-12"),
            DocumentNumber.make("A-2025-12"),
          ]);
        }),
    );

    it.effect("refuses a Buyer row whose tax identifier or postal code contradicts its kind", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const buyers = yield* BuyerStore;
        const ownerId = owner("checks");

        yield* buyers.upsert({ ownerId, updatedAt: now, buyer: acme(buyerId(60)) });

        const update = (columns: {
          readonly taxIdKind?: string;
          readonly taxIdValue?: string | null;
          readonly postalCode?: string;
        }) =>
          constraintRefusing(
            sql`update "buyers" set ${sql.update(columns)} where "id" = ${buyerId(60)}`,
          );

        assert.strictEqual(yield* update({ taxIdValue: null }), "buyers_tax_id_matches_kind");
        assert.strictEqual(yield* update({ taxIdKind: "none" }), "buyers_tax_id_matches_kind");
        assert.strictEqual(yield* update({ taxIdKind: "passport" }), "buyers_taxIdKind_check");
        assert.strictEqual(yield* update({ postalCode: "31147" }), "buyers_polish_postal_code");
      }),
    );

    it.effect("refuses an invoice row in a state its status does not allow", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const invoices = yield* InvoiceStore;
        const ownerId = owner("checks");

        const rejection = jsonOf(InvoiceRejection, {
          code: null,
          reason: "Odrzucona",
          rejectedAt: now,
        });

        yield* invoices.saveDraft({ ownerId, id: invoiceId(60), content: draft(), now });
        yield* insertSent({
          id: invoiceId(61),
          ownerId,
          status: "sending",
          number: "61/12/2026",
          issueDate: "2026-12-14",
        });
        yield* insertSent({
          id: invoiceId(62),
          ownerId,
          status: "processing",
          number: "62/12/2026",
          issueDate: "2026-12-14",
        });
        yield* insertSent({
          id: invoiceId(63),
          ownerId,
          status: "accepted",
          number: "63/12/2026",
          issueDate: "2026-12-14",
        });

        const update = (index: number, columns: Readonly<Record<string, string | number | null>>) =>
          constraintRefusing(
            sql`update "invoices" set ${sql.update(columns)} where "id" = ${invoiceId(index)}`,
          );

        assert.strictEqual(yield* update(60, { revision: 0 }), "invoices_revision_check");
        assert.strictEqual(yield* update(60, { draft: null }), "invoices_draft_has_content");
        assert.strictEqual(yield* update(61, { draft: "{}" }), "invoices_draft_has_content");
        assert.strictEqual(yield* update(61, { xml: null }), "invoices_sent_is_frozen");
        assert.strictEqual(yield* update(62, { booking: null }), "invoices_sent_is_frozen");
        assert.strictEqual(yield* update(63, { document: null }), "invoices_sent_is_frozen");
        assert.strictEqual(
          yield* update(60, { xml: "<Faktura/>" }),
          "invoices_draft_has_nothing_frozen",
        );
        assert.strictEqual(
          yield* update(60, { lastFailure: "KSeF nie odpowiada" }),
          "invoices_draft_has_nothing_frozen",
        );
        assert.strictEqual(yield* update(61, { rejection }), "invoices_rejection_only_on_draft");
        assert.strictEqual(
          yield* update(60, { ksefSessionReference: "20261214-SE-1" }),
          "invoices_unsubmitted_has_no_reference",
        );
        assert.strictEqual(
          yield* update(61, { ksefInvoiceReference: "20261214-EE-1" }),
          "invoices_unsubmitted_has_no_reference",
        );
        assert.strictEqual(
          yield* update(62, { ksefInvoiceReference: null }),
          "invoices_submitted_has_reference",
        );
        assert.strictEqual(
          yield* update(63, { submittedAt: null }),
          "invoices_submitted_has_reference",
        );
        assert.strictEqual(
          yield* update(62, { ksefNumber: KSEF_NUMBER }),
          "invoices_accepted_has_ksef_number",
        );
        assert.strictEqual(
          yield* update(60, { acceptedAt: "2026-12-14T10:01:00Z" }),
          "invoices_accepted_has_ksef_number",
        );
        assert.strictEqual(
          yield* update(63, { ksefNumber: null }),
          "invoices_accepted_has_ksef_number",
        );
        assert.strictEqual(
          yield* update(63, { ksefEnvironment: "staging" }),
          "invoices_ksefEnvironment_check",
        );
      }),
    );

    it.effect(
      "keeps sent numbers and KSeF Numbers unique per owner, and one entry per invoice",
      () =>
        Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient;
          const invoices = yield* InvoiceStore;
          const ownerId = owner("checks");

          const sameNumberSent = yield* constraintRefusing(
            insertSent({
              id: invoiceId(64),
              ownerId,
              status: "sending",
              number: "62/12/2026",
              issueDate: "2026-12-15",
            }),
          );

          const sameKsefNumber = yield* constraintRefusing(
            insertSent({
              id: invoiceId(65),
              ownerId,
              status: "accepted",
              number: "65/12/2026",
              issueDate: "2026-12-15",
            }),
          );

          const sameNumberDraft = yield* invoices.saveDraft({
            ownerId,
            id: invoiceId(66),
            content: draft({ number: DocumentNumber.make("62/12/2026") }),
            now,
          });

          const entry = (documentNumber: string) => sql`
          insert into "revenue_entries" ${sql.insert({
            ownerId,
            invoiceId: invoiceId(63),
            entryDate: "2026-12-14",
            revenueDate: "2026-12-10",
            documentNumber,
            amountGrosze: 30_000,
            lumpSumRate: "12",
            createdAt: "2026-12-14T10:01:00Z",
          })}
        `;

          yield* entry("63/12/2026");

          assert.strictEqual(sameNumberSent, "invoices_ownerId_number_sent_idx");
          assert.strictEqual(sameKsefNumber, "invoices_ownerId_ksefNumber_idx");
          assert.isTrue(Option.isSome(sameNumberDraft));
          assert.strictEqual(
            yield* constraintRefusing(entry("63/12/2026 again")),
            "revenue_entries_invoiceId_idx",
          );
        }),
    );

    it.effect("freezes a draft at the reviewed revision, once, and keeps its exact XML", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceStore;
        const ownerId = owner("freeze");
        const id = invoiceId(70);

        yield* invoices.saveDraft({ ownerId, id, content: draft(), now });
        yield* invoices.saveDraft({
          ownerId,
          id,
          content: draft({ paidOn: IsoDate.make("2026-12-13") }),
          now,
        });

        const before = yield* invoices.find(ownerId, id);
        const staleRevision = yield* invoices.freeze(freezing(ownerId, id, "70/12/2026", 1));

        const foreignOwner = yield* invoices.freeze(
          freezing(owner("freeze-other"), id, "70/12/2026", 2),
        );

        assert.isTrue(Option.isNone(staleRevision));
        assert.isTrue(Option.isNone(foreignOwner));
        assert.deepStrictEqual(yield* invoices.find(ownerId, id), before);
        assert.isTrue(Option.isNone(yield* invoices.findXml(ownerId, id)));

        const frozen = yield* invoices.freeze(freezing(ownerId, id, "70/12/2026", 2));
        const again = yield* invoices.freeze(freezing(ownerId, id, "70/12/2026", 2));

        assert.deepStrictEqual(
          frozen,
          Option.some(
            Invoice.cases.Sending.make({
              id,
              buyerId: null,
              document: documentNumbered("70/12/2026", "2026-12-14"),
              booking: plannedBooking,
              ksefEnvironment: "prod",
              frozenAt: later,
              lastFailure: null,
            }),
          ),
        );
        assert.isTrue(Option.isNone(again));
        assert.deepStrictEqual(yield* invoices.find(ownerId, id), frozen);
        assert.deepStrictEqual(yield* invoices.findXml(ownerId, id), Option.some(frozenXml));
        assert.isTrue(Option.isNone(yield* invoices.findXml(owner("freeze-other"), id)));
      }),
    );

    it.effect(
      "refuses to freeze under a number a sent invoice of the same owner holds, and only then",
      () =>
        Effect.gen(function* () {
          const invoices = yield* InvoiceStore;
          const ownerId = owner("freeze");
          const otherOwnerId = owner("freeze-other");

          yield* invoices.saveDraft({ ownerId, id: invoiceId(71), content: draft(), now });
          yield* invoices.saveDraft({ ownerId, id: invoiceId(72), content: draft(), now });
          yield* invoices.saveDraft({
            ownerId: otherOwnerId,
            id: invoiceId(73),
            content: draft(),
            now,
          });

          yield* invoices.freeze(freezing(ownerId, invoiceId(71), "71/12/2026"));

          const taken = yield* invoices
            .freeze(freezing(ownerId, invoiceId(72), "71/12/2026"))
            .pipe(Effect.flip);

          const untouched = yield* storedInvoice(invoiceId(72));

          const otherOwners = yield* invoices.freeze(
            freezing(otherOwnerId, invoiceId(73), "71/12/2026"),
          );

          const ownNumber = yield* invoices.freeze(freezing(ownerId, invoiceId(72), "72/12/2026"));

          assert.strictEqual(taken._tag, "InvoiceNumberTakenError");
          assert.strictEqual(taken.number, "71/12/2026");
          assert.strictEqual(untouched.status, "draft");
          assert.strictEqual(untouched.revision, 1);
          assert.isFalse(untouched.isFrozen);
          assert.isTrue(Option.isSome(otherOwners));
          assert.isTrue(Option.isSome(ownNumber));
        }),
    );

    it.effect("gives the submission claim to one caller until two minutes have passed", () =>
      Effect.gen(function* () {
        const invoices = yield* InvoiceStore;
        const ownerId = owner("claims");
        const id = invoiceId(74);

        const claim = (at: DateTime.Utc, claimant = ownerId) =>
          invoices.claimSubmission({
            ownerId: claimant,
            id,
            now: at,
            staleBefore: twoMinutesBefore(at),
          });

        yield* invoices.saveDraft({ ownerId, id, content: draft(), now });

        const onDraft = yield* claim(later);

        yield* invoices.freeze(freezing(ownerId, id, "74/12/2026"));

        const foreignOwner = yield* claim(later, owner("freeze-other"));
        const first = yield* claim(later);
        const atOnce = yield* claim(later);
        const afterOneMinute = yield* claim(minutesAfter(later, 1));
        const afterTwoMinutes = yield* claim(minutesAfter(later, 2));
        const afterThreeMinutes = yield* claim(minutesAfter(later, 3));
        const rightAfterTheSecondClaim = yield* claim(minutesAfter(later, 4));

        assert.isTrue(Option.isNone(onDraft));
        assert.isTrue(Option.isNone(foreignOwner));
        assert.deepStrictEqual(first, Option.some(frozenXml));
        assert.isTrue(Option.isNone(atOnce));
        assert.isTrue(Option.isNone(afterOneMinute));
        assert.isTrue(Option.isNone(afterTwoMinutes));
        assert.deepStrictEqual(afterThreeMinutes, Option.some(frozenXml));
        assert.isTrue(Option.isNone(rightAfterTheSecondClaim));

        yield* invoices.recordSubmission({ ownerId, id, submission });

        assert.isTrue(Option.isNone(yield* claim(minutesAfter(later, 30))));

        yield* invoices.accept({
          ownerId,
          id,
          ksefNumber: KsefNumber.make("5261040828-20261214-0A1B2C-3D4E5F-74"),
          acceptedAt: minutesAfter(later, 31),
        });

        assert.isTrue(Option.isNone(yield* claim(minutesAfter(later, 60))));
      }),
    );

    it.effect(
      "moves an invoice only from the status each transition expects and changes nothing otherwise",
      () =>
        Effect.gen(function* () {
          const invoices = yield* InvoiceStore;
          const ownerId = owner("transitions");
          const ksefNumber = KsefNumber.make("5261040828-20261214-0A1B2C-3D4E5F-A1");
          const acceptedAt = minutesAfter(later, 5);

          const ids = {
            draft: invoiceId(80),
            sending: invoiceId(81),
            processing: invoiceId(82),
            accepted: invoiceId(83),
          };

          yield* Effect.forEach(Object.values(ids), (id) =>
            invoices.saveDraft({ ownerId, id, content: draft(), now }),
          );
          yield* invoices.freeze(freezing(ownerId, ids.sending, "81/12/2026"));
          yield* invoices.freeze(freezing(ownerId, ids.processing, "82/12/2026"));
          yield* invoices.freeze(freezing(ownerId, ids.accepted, "83/12/2026"));
          yield* invoices.recordSubmission({ ownerId, id: ids.processing, submission });
          yield* invoices.recordSubmission({ ownerId, id: ids.accepted, submission });
          yield* invoices.accept({ ownerId, id: ids.accepted, ksefNumber, acceptedAt });

          const refused = <A>(
            transition: (id: InvoiceId, actor: UserId) => Effect.Effect<Option.Option<A>>,
            statuses: ReadonlyArray<keyof typeof ids>,
          ) =>
            Effect.forEach(statuses, (status) =>
              Effect.gen(function* () {
                const before = yield* storedInvoice(ids[status]);
                const result = yield* transition(ids[status], ownerId);

                assert.isTrue(Option.isNone(result), `${status} must refuse`);
                assert.deepStrictEqual(yield* storedInvoice(ids[status]), before);
              }),
            );

          const refusedForAnotherOwner = <A>(
            transition: (id: InvoiceId, actor: UserId) => Effect.Effect<Option.Option<A>>,
            status: keyof typeof ids,
          ) =>
            Effect.gen(function* () {
              const before = yield* storedInvoice(ids[status]);
              const result = yield* transition(ids[status], owner("freeze-other"));

              assert.isTrue(Option.isNone(result));
              assert.deepStrictEqual(yield* storedInvoice(ids[status]), before);
            });

          const recordSubmission = (id: InvoiceId, actor: UserId) =>
            invoices.recordSubmission({ ownerId: actor, id, submission });

          const recordFailure = (id: InvoiceId, actor: UserId) =>
            invoices.recordFailure({ ownerId: actor, id, reason: "KSeF nie odpowiada" });

          const accept = (id: InvoiceId, actor: UserId) =>
            invoices.accept({
              ownerId: actor,
              id,
              ksefNumber: KsefNumber.make("5261040828-20261214-0A1B2C-3D4E5F-B2"),
              acceptedAt,
            });

          const reject = (id: InvoiceId, actor: UserId) =>
            invoices.reject({
              ownerId: actor,
              id,
              content: draft(),
              rejection: rejectionAt(acceptedAt),
            });

          const freeze = (id: InvoiceId, actor: UserId) =>
            invoices.freeze(freezing(actor, id, "89/12/2026")).pipe(Effect.orDie);

          yield* refused(freeze, ["sending", "processing", "accepted"]);
          yield* refused(recordSubmission, ["draft", "processing", "accepted"]);
          yield* refused(recordFailure, ["draft", "accepted"]);
          yield* refused(accept, ["draft", "sending", "accepted"]);
          yield* refused(reject, ["draft", "accepted"]);

          yield* refusedForAnotherOwner(recordSubmission, "sending");
          yield* refusedForAnotherOwner(recordFailure, "sending");
          yield* refusedForAnotherOwner(accept, "processing");
          yield* refusedForAnotherOwner(reject, "processing");

          assert.deepStrictEqual(
            tagsOf([
              Option.getOrThrow(yield* invoices.find(ownerId, ids.draft)),
              Option.getOrThrow(yield* invoices.find(ownerId, ids.sending)),
              Option.getOrThrow(yield* invoices.find(ownerId, ids.processing)),
              Option.getOrThrow(yield* invoices.find(ownerId, ids.accepted)),
            ]),
            ["Draft", "Sending", "Processing", "Accepted"],
          );
          assert.deepStrictEqual(
            yield* invoices.find(ownerId, ids.accepted),
            Option.some(
              Invoice.cases.Accepted.make({
                id: ids.accepted,
                buyerId: null,
                document: documentNumbered("83/12/2026", "2026-12-14"),
                booking: plannedBooking,
                ksefEnvironment: "prod",
                frozenAt: later,
                ksefNumber,
                acceptedAt,
              }),
            ),
          );
        }),
    );

    it.effect("keeps the row as the send flow describes it at every moment", () =>
      Effect.gen(function* () {
        const buyers = yield* BuyerStore;
        const invoices = yield* InvoiceStore;
        const ownerId = owner("moments");
        const id = invoiceId(84);
        const rejectedAt = minutesAfter(later, 6);

        yield* buyers.upsert({ ownerId, updatedAt: now, buyer: acme(buyerId(84)) });
        yield* invoices.saveDraft({
          ownerId,
          id,
          content: draft({ buyerId: buyerId(84) }),
          now,
        });

        const edited = yield* storedInvoice(id);

        yield* invoices.freeze(freezing(ownerId, id, "84/12/2026"));

        const frozen = yield* storedInvoice(id);

        yield* invoices.claimSubmission({
          ownerId,
          id,
          now: later,
          staleBefore: twoMinutesBefore(later),
        });

        const calling = yield* storedInvoice(id);

        const failed = yield* invoices.recordFailure({
          ownerId,
          id,
          reason: "Nie wiadomo, czy faktura dotarła do KSeF.",
        });

        const afterFailure = yield* storedInvoice(id);
        const taken = yield* invoices.recordSubmission({ ownerId, id, submission });
        const processing = yield* storedInvoice(id);

        const checkFailed = yield* invoices.recordFailure({
          ownerId,
          id,
          reason: "KSeF nie odpowiada",
        });

        const reopened = yield* invoices.reject({
          ownerId,
          id,
          content: draft({ buyerId: buyerId(84), number: DocumentNumber.make("84/12/2026") }),
          rejection: rejectionAt(rejectedAt),
        });

        const rejected = yield* storedInvoice(id);

        const sending = {
          status: "sending",
          revision: 1,
          hasDraft: false,
          isFrozen: true,
          hasReferences: false,
          ksefNumber: null,
          hasRejection: false,
        };

        assert.deepStrictEqual(edited, {
          status: "draft",
          revision: 1,
          hasDraft: true,
          isFrozen: false,
          isClaimed: false,
          hasReferences: false,
          ksefNumber: null,
          hasRejection: false,
          lastFailure: null,
        });
        assert.deepStrictEqual(frozen, { ...sending, isClaimed: false, lastFailure: null });
        assert.deepStrictEqual(calling, { ...sending, isClaimed: true, lastFailure: null });
        assert.deepStrictEqual(afterFailure, {
          ...sending,
          isClaimed: true,
          lastFailure: "Nie wiadomo, czy faktura dotarła do KSeF.",
        });
        assert.strictEqual(
          Option.getOrThrow(Option.filter(failed, Invoice.guards.Sending)).lastFailure,
          "Nie wiadomo, czy faktura dotarła do KSeF.",
        );
        assert.deepStrictEqual(
          taken,
          Option.some(
            Invoice.cases.Processing.make({
              id,
              buyerId: buyerId(84),
              document: documentNumbered("84/12/2026", "2026-12-14"),
              booking: plannedBooking,
              ksefEnvironment: "prod",
              frozenAt: later,
              lastFailure: null,
              submission,
            }),
          ),
        );
        assert.deepStrictEqual(processing, {
          ...sending,
          status: "processing",
          isClaimed: true,
          hasReferences: true,
          lastFailure: null,
        });
        assert.strictEqual(
          Option.getOrThrow(Option.filter(checkFailed, Invoice.guards.Processing)).lastFailure,
          "KSeF nie odpowiada",
        );
        assert.deepStrictEqual(
          reopened,
          Option.some(
            Invoice.cases.Draft.make({
              id,
              revision: 2,
              content: draft({
                buyerId: buyerId(84),
                number: DocumentNumber.make("84/12/2026"),
              }),
              rejection: rejectionAt(rejectedAt),
              updatedAt: rejectedAt,
            }),
          ),
        );
        assert.deepStrictEqual(rejected, {
          status: "draft",
          revision: 2,
          hasDraft: true,
          isFrozen: false,
          isClaimed: false,
          hasReferences: false,
          ksefNumber: null,
          hasRejection: true,
          lastFailure: null,
        });
        assert.isTrue(Option.isNone(yield* invoices.findXml(ownerId, id)));
      }),
    );

    it.effect(
      "frees the number of a rejected invoice and clears the rejection on the next send",
      () =>
        Effect.gen(function* () {
          const invoices = yield* InvoiceStore;
          const ownerId = owner("moments");

          yield* invoices.saveDraft({ ownerId, id: invoiceId(85), content: draft(), now });
          yield* invoices.saveDraft({ ownerId, id: invoiceId(86), content: draft(), now });
          yield* invoices.freeze(freezing(ownerId, invoiceId(85), "85/12/2026"));

          const whileSent = yield* invoices
            .freeze(freezing(ownerId, invoiceId(86), "85/12/2026"))
            .pipe(Effect.flip);

          yield* invoices.reject({
            ownerId,
            id: invoiceId(85),
            content: draft({ number: DocumentNumber.make("85/12/2026") }),
            rejection: rejectionAt(later),
          });

          const afterRejection = yield* invoices.freeze(
            freezing(ownerId, invoiceId(86), "85/12/2026"),
          );

          const resent = yield* invoices.freeze(
            freezing(ownerId, invoiceId(85), "85/12/2026-A", 2),
          );

          const resentRow = yield* storedInvoice(invoiceId(85));

          assert.strictEqual(whileSent._tag, "InvoiceNumberTakenError");
          assert.isTrue(Option.isSome(afterRejection));
          assert.isTrue(Option.isSome(resent));
          assert.isFalse(resentRow.hasRejection);
          assert.isFalse(resentRow.isClaimed);
        }),
    );

    it.effect("books an accepted invoice once, however often it is asked", () =>
      Effect.gen(function* () {
        const entries = yield* RevenueEntryStore;
        const ownerId = owner("booking");
        const ksefNumber = "5261040828-20261214-0A1B2C-3D4E5F-90";

        yield* insertSent({
          id: invoiceId(90),
          ownerId,
          status: "accepted",
          number: "90/12/2026",
          issueDate: "2026-12-14",
          ksefNumber,
        });

        const book = entries.bookInvoiceOnce({
          ownerId,
          invoiceId: invoiceId(90),
          entry: bookedEntry("90/12/2026", ksefNumber),
          createdAt: later,
        });

        yield* book;
        yield* book;
        yield* Effect.all([book, book, book], { concurrency: 3 });

        const booked = yield* entries.listByOwnerAndYear(ownerId, TaxYear.make(2026));

        assert.strictEqual(booked.length, 1);
        assert.deepStrictEqual(
          booked[0],
          new RevenueEntry({
            ...bookedEntry("90/12/2026", ksefNumber),
            id: Option.getOrThrow(Option.fromNullishOr(booked[0])).id,
            createdAt: later,
          }),
        );
      }),
    );

    it.effect("books nothing when the register already holds the invoice's KSeF Number", () =>
      Effect.gen(function* () {
        const entries = yield* RevenueEntryStore;
        const ownerId = owner("booking");
        const ksefNumber = "5261040828-20261214-0A1B2C-3D4E5F-91";

        yield* insertSent({
          id: invoiceId(91),
          ownerId,
          status: "accepted",
          number: "91/12/2026",
          issueDate: "2026-12-14",
          ksefNumber,
        });

        const imported = yield* entries.insert({
          ownerId,
          entry: { ...bookedEntry("91/12/2026", ksefNumber), amountGrosze: Grosze.make(12_345) },
          createdAt: now,
        });

        yield* entries.bookInvoiceOnce({
          ownerId,
          invoiceId: invoiceId(91),
          entry: bookedEntry("91/12/2026", ksefNumber),
          createdAt: later,
        });

        const withThatNumber = (yield* entries.listByOwnerAndYear(
          ownerId,
          TaxYear.make(2026),
        )).filter((entry) => entry.ksefNumber === ksefNumber);

        assert.deepStrictEqual(withThatNumber, [imported]);
      }),
    );

    it.effect("makes the KSeF import skip an invoice the app sent and booked", () =>
      Effect.gen(function* () {
        const entries = yield* RevenueEntryStore;
        const ownerId = owner("booking");
        const ksefNumber = KsefNumber.make("5261040828-20261214-0A1B2C-3D4E5F-92");
        const neverSent = KsefNumber.make("5261040828-20261214-0A1B2C-3D4E5F-93");

        yield* insertSent({
          id: invoiceId(92),
          ownerId,
          status: "accepted",
          number: "92/12/2026",
          issueDate: "2026-12-14",
          ksefNumber,
        });
        yield* entries.bookInvoiceOnce({
          ownerId,
          invoiceId: invoiceId(92),
          entry: bookedEntry("92/12/2026", ksefNumber),
          createdAt: later,
        });

        const importItem = (number: KsefNumber, documentNumber: string) => ({
          ksefNumber: number,
          documentNumber: DocumentNumber.make(documentNumber),
          entryDate: IsoDate.make("2026-12-20"),
          revenueDate: IsoDate.make("2026-12-10"),
          counterpartyCountryCode: CountryCode.make("PL"),
          counterpartyTaxId: CounterpartyTaxId.make("1132191233"),
          foreignCurrency: null,
          allocations: [
            { lumpSumRate: "12" as const, amountGrosze: Grosze.make(30_000), notes: null },
          ],
        });

        const known = yield* entries.listExistingKsefNumbers(ownerId, [ksefNumber, neverSent]);

        const result = yield* KsefImportService.use((ksefImport) =>
          ksefImport.importInvoices(ownerId, {
            items: [importItem(ksefNumber, "92/12/2026"), importItem(neverSent, "93/12/2026")],
          }),
        ).pipe(Effect.provide(KsefImportOnPostgres));

        const forSentInvoice = (yield* entries.listByOwnerAndYear(
          ownerId,
          TaxYear.make(2026),
        )).filter((entry) => entry.ksefNumber === ksefNumber);

        assert.deepStrictEqual([...known], [ksefNumber]);
        assert.deepStrictEqual(result.skippedKsefNumbers, [ksefNumber]);
        assert.deepStrictEqual(
          result.created.map((entry) => entry.ksefNumber),
          [neverSent],
        );
        assert.strictEqual(forSentInvoice.length, 1);
        assert.strictEqual(forSentInvoice[0]?.entryDate, "2026-12-15");
      }),
    );
  });
});
