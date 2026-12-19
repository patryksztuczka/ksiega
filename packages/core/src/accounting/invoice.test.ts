import { assert, describe, it } from "@effect/vitest";
import { BuyerTaxIdentifier } from "@ksiega/domain/accounting/buyer";
import {
  completeInvoiceDraft,
  defaultVatTreatment,
  draftContentOf,
  Invoice,
  InvoiceBooking,
  InvoiceDraftContent,
  InvoiceId,
  invoiceHeadline,
  InvoiceIssue,
  InvoiceVat,
  lineValueMinor,
  MAX_QUANTITY_THOUSANDTHS,
  MAX_UNIT_PRICE_MINOR,
  QuantityThousandths,
  UnitPriceMinor,
} from "@ksiega/domain/accounting/invoice";
import { CurrencyCode, IsoDate } from "@ksiega/domain/accounting/money";
import { CounterpartyTaxId } from "@ksiega/domain/accounting/revenue-entry";
import { DateTime, Effect, Result, Schema } from "effect";

import {
  address,
  draftContent,
  eurAccount,
  euVat,
  item,
  plnAccount,
  polishNip,
  sellerAddress,
  sellerProfile,
} from "./invoice.samples.ts";

const value = (quantityThousandths: number, unitPriceMinor: number) =>
  lineValueMinor(
    QuantityThousandths.make(quantityThousandths),
    UnitPriceMinor.make(unitPriceMinor),
  );

const foreign = (identifier: string) =>
  BuyerTaxIdentifier.cases.Foreign.make({ value: CounterpartyTaxId.make(identifier) });

const consumer = BuyerTaxIdentifier.cases.None.make({});

const issuesOf = (
  content: InvoiceDraftContent,
  profile = sellerProfile(),
): ReadonlyArray<InvoiceIssue> => {
  const result = completeInvoiceDraft(content, profile);

  return Result.isFailure(result) ? result.failure : [];
};

const missing = (field: typeof InvoiceIssue.cases.Missing.Type.field) =>
  InvoiceIssue.cases.Missing.make({ field });

const incomplete = (index: number, field: typeof InvoiceIssue.cases.ItemIncomplete.Type.field) =>
  InvoiceIssue.cases.ItemIncomplete.make({ index, field });

describe("lineValueMinor", () => {
  it("multiplies a quantity in thousandths by a unit price in minor units", () => {
    assert.strictEqual(value(1500, 20_000), 30_000);
    assert.strictEqual(value(1000, 12_345), 12_345);
  });

  it("rounds a fraction of a minor unit half up", () => {
    assert.strictEqual(value(333, 10_000), 3330);
    assert.strictEqual(value(1, 500), 1);
    assert.strictEqual(value(1, 499), 0);
    assert.strictEqual(value(1, 1500), 2);
  });

  it("stays exact when the product does not fit a double", () => {
    assert.strictEqual(value(99_999_990, 499_999_950), 49_999_990_000_001);
    assert.strictEqual(value(MAX_QUANTITY_THOUSANDTHS, MAX_UNIT_PRICE_MINOR), 50_000_000_000_000);
  });
});

describe("InvoiceDraftContent", () => {
  const decode = Schema.decodeUnknownEffect(InvoiceDraftContent);
  const encoded = Schema.encodeSync(InvoiceDraftContent)(draftContent());

  it.effect("accepts a draft with every field empty", () =>
    Effect.gen(function* () {
      const empty = yield* decode({
        number: null,
        issueDate: null,
        saleDate: null,
        paymentDueDate: null,
        lumpSumRate: null,
        vatTreatment: null,
        currency: "PLN",
        buyerId: null,
        buyer: { name: null, taxIdentifier: null, address: null, email: null },
        items: [{ name: null, quantity: null, unit: null, unitPriceMinor: null }],
        notes: null,
        paidOn: null,
      });

      assert.strictEqual(empty.items.length, 1);
    }),
  );

  it.effect("refuses a quantity of zero and one above the limit", () =>
    Effect.gen(function* () {
      const withQuantity = (quantity: number) =>
        decode({ ...encoded, items: [{ ...encoded.items[0], quantity }] }).pipe(Effect.flip);

      assert.include((yield* withQuantity(0)).message, "quantity");
      assert.include((yield* withQuantity(MAX_QUANTITY_THOUSANDTHS + 1)).message, "quantity");
    }),
  );

  it.effect("refuses a negative unit price and one above the limit", () =>
    Effect.gen(function* () {
      const withPrice = (unitPriceMinor: number) =>
        decode({ ...encoded, items: [{ ...encoded.items[0], unitPriceMinor }] }).pipe(Effect.flip);

      assert.include((yield* withPrice(-1)).message, "unitPriceMinor");
      assert.include((yield* withPrice(MAX_UNIT_PRICE_MINOR + 1)).message, "unitPriceMinor");
    }),
  );
});

describe("defaultVatTreatment", () => {
  const krakow = address("PL", "ul. Długa 5", "31-147", "Kraków");
  const berlin = address("DE", "Unter den Linden 1", "10117", "Berlin");
  const newYork = address("US", "350 Fifth Avenue", "10118", "New York");
  const london = address("GB", "1 Strand", "WC2N 5HR", "London");

  it("is exempt for a Polish NIP, a consumer and a Polish address", () => {
    assert.strictEqual(
      defaultVatTreatment({ taxIdentifier: polishNip("1132191233"), address: krakow }),
      "exempt",
    );
    assert.strictEqual(
      defaultVatTreatment({ taxIdentifier: polishNip("1132191233"), address: null }),
      "exempt",
    );
    assert.strictEqual(
      defaultVatTreatment({ taxIdentifier: consumer, address: newYork }),
      "exempt",
    );
    assert.strictEqual(defaultVatTreatment({ taxIdentifier: consumer, address: null }), "exempt");
    assert.strictEqual(
      defaultVatTreatment({ taxIdentifier: foreign("12-3456789"), address: krakow }),
      "exempt",
    );
    assert.strictEqual(defaultVatTreatment({ taxIdentifier: null, address: krakow }), "exempt");
  });

  it("is reverse charge for an EU VAT number of another member state", () => {
    assert.strictEqual(
      defaultVatTreatment({ taxIdentifier: euVat("DE123456789"), address: berlin }),
      "reverse_charge_eu",
    );
    assert.strictEqual(
      defaultVatTreatment({ taxIdentifier: euVat("EL123456789"), address: null }),
      "reverse_charge_eu",
    );
  });

  it("is exempt for an EU VAT number with the Polish prefix", () => {
    assert.strictEqual(
      defaultVatTreatment({ taxIdentifier: euVat("PL1132191233"), address: null }),
      "exempt",
    );
  });

  it("is outside the EU for a business in a country that is not a member state", () => {
    assert.strictEqual(
      defaultVatTreatment({ taxIdentifier: foreign("12-3456789"), address: newYork }),
      "outside_eu",
    );
    assert.strictEqual(
      defaultVatTreatment({ taxIdentifier: foreign("GB123456789"), address: london }),
      "outside_eu",
    );
    assert.strictEqual(
      defaultVatTreatment({ taxIdentifier: euVat("XI123456789"), address: london }),
      "outside_eu",
    );
  });

  it("is reverse charge for a business in another member state without an EU VAT number", () => {
    assert.strictEqual(
      defaultVatTreatment({ taxIdentifier: foreign("123/456/78901"), address: berlin }),
      "reverse_charge_eu",
    );
  });

  it("is unknown until the buyer has an identifier or a Polish address", () => {
    assert.strictEqual(defaultVatTreatment({ taxIdentifier: null, address: null }), null);
    assert.strictEqual(defaultVatTreatment({ taxIdentifier: null, address: berlin }), null);
    assert.strictEqual(
      defaultVatTreatment({ taxIdentifier: foreign("12-3456789"), address: null }),
      null,
    );
  });
});

describe("completeInvoiceDraft", () => {
  it("turns a complete draft into the document that would be sent", () => {
    const document = Result.getOrThrow(completeInvoiceDraft(draftContent(), sellerProfile()));

    assert.strictEqual(document.number, "12/12/2026");
    assert.strictEqual(document.seller.nip, "5261040828");
    assert.strictEqual(document.seller.name, "Jan Kowalski Software");
    assert.deepStrictEqual(document.seller.address, sellerAddress);
    assert.strictEqual(document.buyer.name, "Acme sp. z o.o.");
    assert.deepStrictEqual(document.buyer.taxIdentifier, polishNip("1132191233"));
    assert.deepStrictEqual(
      document.lines.map((line) => line.valueMinor),
      [30_000, 3330],
    );
    assert.strictEqual(document.totalMinor, 33_330);
    assert.deepStrictEqual(document.bankAccount, plnAccount);
    assert.deepStrictEqual(document.vat, InvoiceVat.cases.Exempt.make({ basis: "art113_1" }));
    assert.strictEqual(document.lumpSumRate, "12");
    assert.strictEqual(document.paidOn, null);
  });

  it("names the seller by first and last name when there is no business name", () => {
    const document = Result.getOrThrow(
      completeInvoiceDraft(draftContent(), sellerProfile({ businessName: null })),
    );

    assert.strictEqual(document.seller.name, "Jan Kowalski");
  });

  it("prints the profile's exemption basis and its account for the invoice currency", () => {
    const document = Result.getOrThrow(
      completeInvoiceDraft(
        draftContent({ currency: CurrencyCode.make("EUR") }),
        sellerProfile({ vatExemptionBasis: "art113_9" }),
      ),
    );

    assert.deepStrictEqual(document.bankAccount, eurAccount);
    assert.deepStrictEqual(document.vat, InvoiceVat.cases.Exempt.make({ basis: "art113_9" }));
  });

  it("carries reverse charge and outside-EU treatment without an exemption basis", () => {
    const vatOf = (vatTreatment: InvoiceDraftContent["vatTreatment"]) =>
      Result.getOrThrow(completeInvoiceDraft(draftContent({ vatTreatment }), sellerProfile())).vat;

    assert.deepStrictEqual(vatOf("reverse_charge_eu"), InvoiceVat.cases.ReverseChargeEu.make({}));
    assert.deepStrictEqual(vatOf("outside_eu"), InvoiceVat.cases.OutsideEu.make({}));
  });

  it("reports every missing field of an empty draft at once", () => {
    const issues = issuesOf({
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
    });

    assert.deepStrictEqual(issues, [
      missing("number"),
      missing("issueDate"),
      missing("saleDate"),
      missing("paymentDueDate"),
      missing("lumpSumRate"),
      missing("vatTreatment"),
      missing("buyer.name"),
      missing("buyer.taxIdentifier"),
      missing("buyer.address"),
      InvoiceIssue.cases.NoItems.make({}),
    ]);
  });

  it("reports each incomplete item with its index and every field it lacks", () => {
    const issues = issuesOf(
      draftContent({
        items: [
          item("Programowanie", 1500, 20_000),
          { ...item("Konsultacja", 333, 10_000), unitPriceMinor: null },
          { name: null, quantity: null, unit: null, unitPriceMinor: null },
        ],
      }),
    );

    assert.deepStrictEqual(issues, [
      incomplete(1, "unitPriceMinor"),
      incomplete(2, "name"),
      incomplete(2, "quantity"),
      incomplete(2, "unit"),
      incomplete(2, "unitPriceMinor"),
    ]);
  });

  it("refuses a due date before the issue date and accepts the same day", () => {
    assert.deepStrictEqual(issuesOf(draftContent({ paymentDueDate: IsoDate.make("2026-12-13") })), [
      InvoiceIssue.cases.DueDateBeforeIssueDate.make({}),
    ]);
    assert.deepStrictEqual(
      issuesOf(draftContent({ paymentDueDate: IsoDate.make("2026-12-14") })),
      [],
    );
  });

  it("reports what the seller's profile lacks together with the draft's own issues", () => {
    const issues = issuesOf(
      draftContent({ number: null, currency: CurrencyCode.make("USD") }),
      sellerProfile({ isVatPayer: true, businessAddress: null }),
    );

    assert.deepStrictEqual(issues, [
      missing("number"),
      InvoiceIssue.cases.SellerIsVatPayer.make({}),
      InvoiceIssue.cases.SellerProfileIncomplete.make({ field: "businessAddress" }),
      InvoiceIssue.cases.NoBankAccountForCurrency.make({ currency: CurrencyCode.make("USD") }),
    ]);
  });
});

describe("draftContentOf", () => {
  it("gives back a draft that completes into the same document", () => {
    const profile = sellerProfile();

    const original = draftContent({
      vatTreatment: "reverse_charge_eu",
      currency: CurrencyCode.make("EUR"),
      paidOn: IsoDate.make("2026-12-15"),
      buyer: {
        name: draftContent().buyer.name,
        taxIdentifier: euVat("DE123456789"),
        address: address("DE", "Unter den Linden 1", "10117", "Berlin"),
        email: null,
      },
    });

    const document = Result.getOrThrow(completeInvoiceDraft(original, profile));
    const reopened = draftContentOf({ buyerId: null, document });

    assert.deepStrictEqual(reopened, original);
    assert.deepStrictEqual(Result.getOrThrow(completeInvoiceDraft(reopened, profile)), document);
  });
});

describe("invoiceHeadline", () => {
  const id = InvoiceId.make("5f0c1a52-6b7d-4c1e-9a3f-2d8e4b6c7a10");
  const now = DateTime.makeUnsafe("2026-12-14T10:00:00.000Z");

  const draftOf = (content: InvoiceDraftContent) =>
    Invoice.cases.Draft.make({ id, revision: 1, content, rejection: null, updatedAt: now });

  it("totals the items of a draft that already have a quantity and a price", () => {
    const headline = invoiceHeadline(
      draftOf(
        draftContent({
          items: [
            item("Programowanie", 1500, 20_000),
            { ...item("Konsultacja", 333, 10_000), unitPriceMinor: null },
          ],
        }),
      ),
    );

    assert.deepStrictEqual(Object.entries(headline), [
      ["number", "12/12/2026"],
      ["buyerName", "Acme sp. z o.o."],
      ["issueDate", "2026-12-14"],
      ["saleDate", "2026-12-10"],
      ["totalMinor", 30_000],
      ["currency", "PLN"],
    ]);
  });

  it("has no total while no item of a draft has a quantity and a price", () => {
    assert.strictEqual(invoiceHeadline(draftOf(draftContent({ items: [] }))).totalMinor, null);
  });

  it("reads a sent invoice from its document", () => {
    const document = Result.getOrThrow(completeInvoiceDraft(draftContent(), sellerProfile()));

    const headline = invoiceHeadline(
      Invoice.cases.Sending.make({
        id,
        buyerId: null,
        document,
        booking: InvoiceBooking.cases.Skipped.make({ reason: "test_environment" }),
        ksefEnvironment: "test",
        frozenAt: now,
        lastFailure: null,
      }),
    );

    assert.strictEqual(headline.number, "12/12/2026");
    assert.strictEqual(headline.totalMinor, 33_330);
  });
});
