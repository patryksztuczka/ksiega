import { InvoiceIssue, InvoiceVat } from "@ksiega/domain/accounting/invoice";
import { CurrencyCode } from "@ksiega/domain/accounting/money";
import { describe, expect, it } from "vite-plus/test";

import {
  describeInvoiceIssues,
  formatMinor,
  INVOICE_FIELD_IDS,
  invoiceCountLabel,
  IssueFix,
  itemFieldId,
  unitPriceLabel,
  vatSentence,
  vatTreatmentBasis,
} from "./invoice-format.ts";

const missing = (field: Parameters<typeof InvoiceIssue.cases.Missing.make>[0]["field"]) =>
  InvoiceIssue.cases.Missing.make({ field });

const inField = (fieldId: string) => IssueFix.cases.InvoiceField.make({ fieldId });

describe("formatMinor", () => {
  it("writes złoty amounts the Polish way and names a foreign currency", () => {
    expect(formatMinor(2_700_125, "PLN")).toBe("27\u00a0001,25\u00a0zł");
    expect(formatMinor(382_000, "EUR")).toBe("3\u00a0820,00\u00a0EUR");
    expect(formatMinor(0, "PLN")).toBe("0,00\u00a0zł");
  });
});

describe("invoiceCountLabel", () => {
  it("declines the word for one, a few and many invoices", () => {
    expect([0, 1, 2, 5, 12, 22, 25].map(invoiceCountLabel)).toEqual([
      "bez faktur",
      "1 faktura",
      "2 faktury",
      "5 faktur",
      "12 faktur",
      "22 faktury",
      "25 faktur",
    ]);
  });
});

describe("unitPriceLabel", () => {
  it("names the price after the unit and falls back for a unit it does not know", () => {
    expect(unitPriceLabel("godz.")).toBe("Cena za godzinę");
    expect(unitPriceLabel("paleta")).toBe("Cena jednostkowa");
  });
});

describe("the VAT wording", () => {
  it("gives the exemption with its legal basis from the profile", () => {
    expect(vatSentence(InvoiceVat.cases.Exempt.make({ basis: "art113_1" }))).toBe(
      "Sprzedaż zwolniona z VAT, art. 113 ust. 1 ustawy o VAT",
    );
    expect(vatTreatmentBasis("exempt", "art113_9")).toBe("art. 113 ust. 9 ustawy o VAT");
    expect(vatTreatmentBasis("reverse_charge_eu", "art113_9")).toBe("odwrotne obciążenie");
  });
});

describe("describeInvoiceIssues", () => {
  it("asks for the buyer once when nothing about the buyer is filled in", () => {
    expect(
      describeInvoiceIssues([
        missing("vatTreatment"),
        missing("buyer.name"),
        missing("buyer.taxIdentifier"),
        missing("buyer.address"),
      ]),
    ).toEqual([{ sentence: "Wybierz nabywcę.", fix: inField(INVOICE_FIELD_IDS.buyer) }]);
  });

  it("names the one missing part of a buyer that is partly filled in", () => {
    expect(describeInvoiceIssues([missing("buyer.address")])).toEqual([
      { sentence: "Podaj adres nabywcy.", fix: inField(INVOICE_FIELD_IDS.buyer) },
    ]);
  });

  it("lists what a line lacks in one sentence that leads to its first empty field", () => {
    expect(
      describeInvoiceIssues([
        InvoiceIssue.cases.ItemIncomplete.make({ index: 1, field: "unitPriceMinor" }),
        InvoiceIssue.cases.ItemIncomplete.make({ index: 1, field: "quantity" }),
        InvoiceIssue.cases.ItemIncomplete.make({ index: 0, field: "name" }),
      ]),
    ).toEqual([
      { sentence: "Pozycja 1: podaj nazwę.", fix: inField(itemFieldId(0, "name")) },
      { sentence: "Pozycja 2: podaj ilość i cenę.", fix: inField(itemFieldId(1, "quantity")) },
    ]);
  });

  it("sends what the profile lacks to the profile", () => {
    const lines = describeInvoiceIssues([
      InvoiceIssue.cases.SellerIsVatPayer.make({}),
      InvoiceIssue.cases.SellerProfileIncomplete.make({ field: "businessAddress" }),
      InvoiceIssue.cases.NoBankAccountForCurrency.make({ currency: CurrencyCode.make("EUR") }),
    ]);

    expect(lines.map((line) => line.fix)).toEqual(lines.map(() => IssueFix.cases.Profile.make({})));
    expect(lines.at(-1)?.sentence).toBe(
      "W profilu nie ma rachunku w EUR. Dodaj go albo zmień walutę faktury.",
    );
  });

  it("explains a due date before the issue date and an invoice with no lines", () => {
    expect(
      describeInvoiceIssues([
        InvoiceIssue.cases.DueDateBeforeIssueDate.make({}),
        InvoiceIssue.cases.NoItems.make({}),
      ]).map((line) => line.sentence),
    ).toEqual([
      "Termin płatności wypada przed datą wystawienia. Popraw jedną z dat.",
      "Dodaj co najmniej jedną pozycję.",
    ]);
  });
});
