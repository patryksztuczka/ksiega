import { BuyerId, BuyerName, EuVatNumber } from "@ksiega/domain/accounting/buyer";
import { BuyerTaxIdentifier } from "@ksiega/domain/accounting/buyer";
import type { InvoiceBuyerDraft, InvoiceDraftContent } from "@ksiega/domain/accounting/invoice";
import { CurrencyCode, IsoDate } from "@ksiega/domain/accounting/money";
import {
  City,
  CountryCode,
  PostalAddress,
  PostalCode,
  Street,
} from "@ksiega/domain/accounting/postal-address";
import { CounterpartyTaxId } from "@ksiega/domain/accounting/revenue-entry";
import { Nip } from "@ksiega/domain/accounting/taxpayer-profile";
import { Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import {
  addInvoiceItem,
  awaitsSuggestedNumber,
  draftFingerprint,
  formatQuantity,
  formOfInvoiceDraft,
  InvoiceNumberEntry,
  issueDateChange,
  newInvoiceForm,
  numberTextOf,
  parseQuantityThousandths,
  PaymentDue,
  paymentDueDateOf,
  removeInvoiceItem,
  resolveInvoiceForm,
  similarInvoiceForm,
  suggestedNumberArrival,
  suggestedNumberFailure,
  totalMinorOf,
  VatChoice,
} from "./invoice-draft.ts";
import type { InvoiceForm, InvoiceItemForm } from "./invoice-draft.ts";

const polishBuyer: InvoiceBuyerDraft = {
  name: BuyerName.make("Pracownia Kodu sp. z o.o."),
  taxIdentifier: BuyerTaxIdentifier.cases.PolishNip.make({ nip: Nip.make("5261040828") }),
  address: new PostalAddress({
    countryCode: CountryCode.make("PL"),
    street: Street.make("ul. Długa 5"),
    postalCode: PostalCode.make("31-147"),
    city: City.make("Kraków"),
  }),
  email: null,
};

const germanBuyer: InvoiceBuyerDraft = {
  name: BuyerName.make("Nordwind GmbH"),
  taxIdentifier: BuyerTaxIdentifier.cases.EuVat.make({
    number: EuVatNumber.make("DE123456789"),
  }),
  address: new PostalAddress({
    countryCode: CountryCode.make("DE"),
    street: Street.make("Hafenstraße 4"),
    postalCode: PostalCode.make("20457"),
    city: City.make("Hamburg"),
  }),
  email: null,
};

const americanBuyer: InvoiceBuyerDraft = {
  ...germanBuyer,
  taxIdentifier: BuyerTaxIdentifier.cases.Foreign.make({
    value: CounterpartyTaxId.make("12-3456789"),
  }),
  address: new PostalAddress({
    countryCode: CountryCode.make("US"),
    street: Street.make("1 Main St"),
    postalCode: PostalCode.make("94105"),
    city: City.make("San Francisco"),
  }),
};

const opened = newInvoiceForm({ today: "2026-12-14", lumpSumRate: "12" });

const fresh = suggestedNumberArrival(opened, { issueDate: "2026-12-14", number: "12/12/2026" });

const form = (overrides: Partial<InvoiceForm>): InvoiceForm => ({ ...fresh, ...overrides });

const item = (overrides: Partial<InvoiceItemForm>): InvoiceItemForm => ({
  key: 0,
  name: "Usługi programistyczne",
  quantity: "160",
  unit: "godz.",
  unitPrice: "150,00",
  ...overrides,
});

const contentOf = (overrides: Partial<InvoiceForm>): InvoiceDraftContent =>
  resolveInvoiceForm(form(overrides)).content;

const errorsOf = (overrides: Partial<InvoiceForm>) =>
  Object.fromEntries(resolveInvoiceForm(form(overrides)).errors);

describe("parseQuantityThousandths", () => {
  it("reads whole numbers and up to three decimals after a comma or a dot", () => {
    expect(parseQuantityThousandths("160")).toEqual(Option.some(160_000));
    expect(parseQuantityThousandths("1,5")).toEqual(Option.some(1500));
    expect(parseQuantityThousandths("0.125")).toEqual(Option.some(125));
    expect(parseQuantityThousandths(" 1 000,25 ")).toEqual(Option.some(1_000_250));
  });

  it("refuses a fourth decimal, letters and a sign", () => {
    expect(parseQuantityThousandths("1,2345")).toEqual(Option.none());
    expect(parseQuantityThousandths("dwie")).toEqual(Option.none());
    expect(parseQuantityThousandths("-2")).toEqual(Option.none());
    expect(parseQuantityThousandths("")).toEqual(Option.none());
  });

  it("writes a quantity back the way it is typed in Poland", () => {
    expect(formatQuantity(160_000)).toBe("160");
    expect(formatQuantity(1500)).toBe("1,5");
    expect(formatQuantity(125)).toBe("0,125");
  });
});

describe("newInvoiceForm", () => {
  it("waits for a suggested number when it opens", () => {
    expect(awaitsSuggestedNumber(opened)).toBe(true);
    expect(resolveInvoiceForm(opened).content.number).toBeNull();
  });

  it("leaves the number to be typed when no suggestion could be fetched", () => {
    const unsuggested = suggestedNumberFailure(opened);

    expect(awaitsSuggestedNumber(unsuggested)).toBe(false);
    expect(unsuggested.number).toEqual(InvoiceNumberEntry.cases.Typed.make({ text: "" }));
    expect(suggestedNumberFailure(fresh)).toBe(fresh);
  });

  it("opens with the suggested number, today's dates, 14 days to pay, PLN and one empty line in hours", () => {
    expect(resolveInvoiceForm(fresh)).toEqual({
      content: {
        number: "12/12/2026",
        issueDate: "2026-12-14",
        saleDate: "2026-12-14",
        paymentDueDate: "2026-12-28",
        lumpSumRate: "12",
        vatTreatment: "exempt",
        currency: "PLN",
        buyerId: null,
        buyer: { name: null, taxIdentifier: null, address: null, email: null },
        items: [{ name: null, quantity: null, unit: "godz.", unitPriceMinor: null }],
        notes: null,
        paidOn: null,
      },
      errors: new Map(),
    });
  });
});

describe("resolveInvoiceForm", () => {
  it("keeps amounts as whole minor units and quantities as thousandths", () => {
    const { items } = contentOf({
      items: [item({ quantity: "1,5", unitPrice: "199,99" }), item({ key: 1, unitPrice: "150" })],
    });

    expect(items).toEqual([
      { name: "Usługi programistyczne", quantity: 1500, unit: "godz.", unitPriceMinor: 19_999 },
      { name: "Usługi programistyczne", quantity: 160_000, unit: "godz.", unitPriceMinor: 15_000 },
    ]);
    expect(totalMinorOf(items)).toBe(29_999 + 2_400_000);
  });

  it("saves a price it cannot read as empty, says why, and keeps the rest of the line", () => {
    const overrides = { items: [item({ unitPrice: "sto pięćdziesiąt" })] };

    expect(contentOf(overrides).items).toEqual([
      { name: "Usługi programistyczne", quantity: 160_000, unit: "godz.", unitPriceMinor: null },
    ]);
    expect(errorsOf(overrides)).toEqual({
      "items.0.unitPrice": "Wpisz cenę liczbą, na przykład 150,00.",
    });
  });

  it("explains a quantity of zero, one with four decimals and one that is not a number", () => {
    expect(errorsOf({ items: [item({ quantity: "0" })] })).toEqual({
      "items.0.quantity": "Ilość musi być większa od zera.",
    });
    expect(errorsOf({ items: [item({ quantity: "1,2345" })] })).toEqual({
      "items.0.quantity": "Ilość może mieć najwyżej trzy miejsca po przecinku.",
    });
    expect(errorsOf({ items: [item({ quantity: "dużo" })] })).toEqual({
      "items.0.quantity": "Wpisz ilość liczbą, na przykład 160 albo 1,5.",
    });
  });

  it("refuses a negative price and one above the highest the register takes", () => {
    expect(errorsOf({ items: [item({ unitPrice: "-5" })] })).toEqual({
      "items.0.unitPrice": "Cena nie może być ujemna.",
    });
    expect(errorsOf({ items: [item({ unitPrice: "5000000,01" })] })).toEqual({
      "items.0.unitPrice": "Cena jest za duża. Najwyższa to 5000000,00.",
    });
  });

  it("treats an empty line as incomplete, not as wrong", () => {
    expect(errorsOf({ items: [item({ name: "", quantity: "", unitPrice: "" })] })).toEqual({});
  });

  it("names the error of the line it belongs to after another line is removed", () => {
    const items = removeInvoiceItem([item({}), item({ key: 1, unitPrice: "x" })], 0);

    expect(errorsOf({ items })).toEqual({
      "items.1.unitPrice": "Wpisz cenę liczbą, na przykład 150,00.",
    });
  });

  it("points out a due date that falls before the issue date and still saves it", () => {
    const overrides = { paymentDue: PaymentDue.cases.OnDate.make({ date: "2026-12-01" }) };

    expect(contentOf(overrides).paymentDueDate).toBe("2026-12-01");
    expect(errorsOf(overrides)).toEqual({
      paymentDueDate: "Termin płatności wypada przed datą wystawienia.",
    });
  });

  it("trims the notes and saves empty notes and an unpaid invoice as none", () => {
    expect(contentOf({ notes: "  Mechanizm podzielonej płatności nie dotyczy.  " }).notes).toBe(
      "Mechanizm podzielonej płatności nie dotyczy.",
    );
    expect(contentOf({ notes: "   " })).toMatchObject({ notes: null, paidOn: null });
    expect(contentOf({ paidOn: "2026-12-10" }).paidOn).toBe("2026-12-10");
  });
});

describe("payment due date", () => {
  it("counts the preset from the issue date and moves with it", () => {
    const inSevenDays = form({ paymentDue: PaymentDue.cases.InDays.make({ days: 7 }) });

    expect(paymentDueDateOf(inSevenDays)).toBe("2026-12-21");
    expect(paymentDueDateOf({ ...inSevenDays, issueDate: "2026-12-28" })).toBe("2027-01-04");
    expect(paymentDueDateOf(form({ paymentDue: PaymentDue.cases.InDays.make({ days: 30 }) }))).toBe(
      "2027-01-13",
    );
  });

  it("has no due date while the issue date is missing", () => {
    expect(contentOf({ issueDate: "" })).toMatchObject({ issueDate: null, paymentDueDate: null });
  });

  it("reads a saved due date back as a preset when it is 7, 14 or 30 days after the issue date", () => {
    const reopened = (paymentDueDate: string) =>
      formOfInvoiceDraft({ ...contentOf({}), paymentDueDate: IsoDate.make(paymentDueDate) }, "12")
        .paymentDue;

    expect(reopened("2026-12-21")).toEqual(PaymentDue.cases.InDays.make({ days: 7 }));
    expect(reopened("2027-01-13")).toEqual(PaymentDue.cases.InDays.make({ days: 30 }));
    expect(reopened("2026-12-24")).toEqual(PaymentDue.cases.OnDate.make({ date: "2026-12-24" }));
  });
});

describe("VAT treatment", () => {
  it("follows the buyer until one is chosen by hand", () => {
    expect(contentOf({ buyer: polishBuyer }).vatTreatment).toBe("exempt");
    expect(contentOf({ buyer: germanBuyer }).vatTreatment).toBe("reverse_charge_eu");
    expect(contentOf({ buyer: americanBuyer }).vatTreatment).toBe("outside_eu");
  });

  it("stays as chosen when the buyer changes afterwards", () => {
    const chosen = { vat: VatChoice.cases.Chosen.make({ treatment: "exempt" }) };

    expect(contentOf({ ...chosen, buyer: germanBuyer }).vatTreatment).toBe("exempt");
    expect(contentOf({ ...chosen, buyer: americanBuyer }).vatTreatment).toBe("exempt");
  });

  it("reopens a draft whose treatment differs from its buyer's as chosen by hand", () => {
    const followed = formOfInvoiceDraft(contentOf({ buyer: germanBuyer }), "12");

    const overridden = formOfInvoiceDraft(
      contentOf({
        buyer: germanBuyer,
        vat: VatChoice.cases.Chosen.make({ treatment: "outside_eu" }),
      }),
      "12",
    );

    expect(resolveInvoiceForm({ ...followed, buyer: polishBuyer }).content.vatTreatment).toBe(
      "exempt",
    );
    expect(resolveInvoiceForm({ ...overridden, buyer: polishBuyer }).content.vatTreatment).toBe(
      "outside_eu",
    );
  });
});

describe("invoice number", () => {
  it("asks for a new suggestion when the issue date of a suggested number changes", () => {
    const moved = issueDateChange(fresh, "2027-01-04");

    expect(awaitsSuggestedNumber(moved)).toBe(true);
    expect(resolveInvoiceForm(moved).content).toMatchObject({
      number: null,
      issueDate: "2027-01-04",
    });

    const answered = suggestedNumberArrival(moved, {
      issueDate: "2027-01-04",
      number: "1/01/2027",
    });

    expect(resolveInvoiceForm(answered).content.number).toBe("1/01/2027");
    expect(awaitsSuggestedNumber(answered)).toBe(false);
  });

  it("drops a suggestion that arrives for a date the form has already left", () => {
    const moved = issueDateChange(issueDateChange(fresh, "2027-01-04"), "2027-02-01");
    const late = suggestedNumberArrival(moved, { issueDate: "2027-01-04", number: "1/01/2027" });

    expect(awaitsSuggestedNumber(late)).toBe(true);
  });

  it("never overwrites a number the user typed", () => {
    const typed = form({ number: InvoiceNumberEntry.cases.Typed.make({ text: "FV/7/2026" }) });
    const moved = issueDateChange(typed, "2027-01-04");

    expect(awaitsSuggestedNumber(moved)).toBe(false);
    expect(
      numberTextOf(
        suggestedNumberArrival(moved, { issueDate: "2027-01-04", number: "1/01/2027" }).number,
      ),
    ).toBe("FV/7/2026");
  });

  it("keeps a suggested number while the issue date is cleared or half typed", () => {
    expect(numberTextOf(issueDateChange(fresh, "").number)).toBe("12/12/2026");
  });

  it("treats the number of a reopened draft as typed", () => {
    const reopened = formOfInvoiceDraft(contentOf({}), "12");

    expect(awaitsSuggestedNumber(issueDateChange(reopened, "2027-01-04"))).toBe(false);
  });
});

describe("reopening a draft", () => {
  it("resolves a reopened draft to the content it was saved with, so opening it saves nothing", () => {
    const saved = contentOf({
      buyerId: BuyerId.make("33333333-3333-4333-8333-333333333333"),
      buyer: germanBuyer,
      currency: contentOf({}).currency,
      items: [item({ quantity: "1,5" }), item({ key: 1, name: "", quantity: "", unitPrice: "" })],
      notes: "Dziękuję za współpracę.",
      paidOn: "2026-12-10",
      paymentDue: PaymentDue.cases.OnDate.make({ date: "2026-12-31" }),
    });

    expect(resolveInvoiceForm(formOfInvoiceDraft(saved, "8.5"))).toEqual({
      content: saved,
      errors: new Map(),
    });
  });

  it("fills what a draft written elsewhere leaves out, once", () => {
    const sparse: InvoiceDraftContent = {
      ...contentOf({ buyer: germanBuyer }),
      number: null,
      lumpSumRate: null,
      vatTreatment: null,
      items: [{ name: null, quantity: null, unit: null, unitPriceMinor: null }],
    };

    const filled = resolveInvoiceForm(formOfInvoiceDraft(sparse, "8.5")).content;

    expect(filled).toMatchObject({
      number: null,
      lumpSumRate: "8.5",
      vatTreatment: "reverse_charge_eu",
      items: [{ name: null, quantity: null, unit: "godz.", unitPriceMinor: null }],
    });
    expect(resolveInvoiceForm(formOfInvoiceDraft(filled, "8.5")).content).toEqual(filled);
  });

  it("recognises the same content whatever order its fields arrive in", () => {
    const saved = contentOf({ buyer: polishBuyer, items: [item({})] });
    const { number, buyer, ...rest } = saved;

    const reordered: InvoiceDraftContent = {
      ...rest,
      buyer: {
        email: buyer.email,
        address: buyer.address,
        name: buyer.name,
        taxIdentifier: buyer.taxIdentifier,
      },
      number,
    };

    expect(draftFingerprint(reordered)).toBe(draftFingerprint(saved));
    expect(draftFingerprint({ ...saved, notes: null })).toBe(draftFingerprint(saved));
    expect(draftFingerprint({ ...saved, paidOn: saved.issueDate })).not.toBe(
      draftFingerprint(saved),
    );
  });

  it("gives a draft without lines one empty line to type into", () => {
    const reopened = formOfInvoiceDraft({ ...contentOf({}), items: [] }, "12");

    expect(reopened.items).toEqual([
      { key: 0, name: "", quantity: "", unit: "godz.", unitPrice: "" },
    ]);
  });

  it("uses the profile's rate for a draft saved without one", () => {
    expect(formOfInvoiceDraft({ ...contentOf({}), lumpSumRate: null }, "8.5").lumpSumRate).toBe(
      "8.5",
    );
  });
});

describe("an invoice similar to an earlier one", () => {
  const earlier = contentOf({
    issueDate: "2026-11-02",
    saleDate: "2026-10-31",
    paymentDue: PaymentDue.cases.InDays.make({ days: 30 }),
    currency: CurrencyCode.make("EUR"),
    lumpSumRate: "8.5",
    vat: VatChoice.cases.Chosen.make({ treatment: "outside_eu" }),
    buyerId: BuyerId.make("3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f"),
    buyer: germanBuyer,
    items: [item({}), item({ key: 1, name: "Warsztat", quantity: "2,5", unit: "dzień" })],
    notes: "Zamówienie 2026/10",
    paidOn: "2026-11-05",
  });

  const similar = similarInvoiceForm(earlier, { today: "2026-12-14", lumpSumRate: "12" });

  it("keeps the buyer, the lines, the currency, the rate and the VAT treatment", () => {
    expect(resolveInvoiceForm(similar).content).toMatchObject({
      buyerId: earlier.buyerId,
      buyer: germanBuyer,
      items: earlier.items,
      currency: "EUR",
      lumpSumRate: "8.5",
      vatTreatment: "outside_eu",
    });
  });

  it("is dated today, due as many days later, and waits for a new number", () => {
    expect(awaitsSuggestedNumber(similar)).toBe(true);
    expect(resolveInvoiceForm(similar).content).toMatchObject({
      number: null,
      issueDate: "2026-12-14",
      saleDate: "2026-12-14",
      paymentDueDate: "2027-01-13",
      notes: null,
      paidOn: null,
    });
  });

  it("falls back to fourteen days when the earlier due date was not a preset", () => {
    const odd = similarInvoiceForm(
      { ...earlier, paymentDueDate: IsoDate.make("2026-11-20") },
      { today: "2026-12-14", lumpSumRate: "12" },
    );

    expect(paymentDueDateOf(odd)).toBe("2026-12-28");
  });
});

describe("lines", () => {
  it("adds a line under a key no other line has and keeps one line when the last is removed", () => {
    const two = addInvoiceItem([item({ key: 4 })]);

    expect(two.map((line) => line.key)).toEqual([4, 5]);
    expect(removeInvoiceItem(two, 4).map((line) => line.key)).toEqual([5]);
    expect(removeInvoiceItem([item({ key: 5 })], 5)).toEqual([
      { key: 6, name: "", quantity: "", unit: "godz.", unitPrice: "" },
    ]);
  });
});
