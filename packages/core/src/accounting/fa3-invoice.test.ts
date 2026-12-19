import { assert, describe, expect, it } from "@effect/vitest";
import { BankAccount, BankAccountNumber } from "@ksiega/domain/accounting/bank-account";
import { BuyerName } from "@ksiega/domain/accounting/buyer";
import { completeInvoiceDraft, InvoiceNotes } from "@ksiega/domain/accounting/invoice";
import type { InvoiceDocument, InvoiceDraftContent } from "@ksiega/domain/accounting/invoice";
import { CurrencyCode, IsoDate, parseDecimalToGrosze } from "@ksiega/domain/accounting/money";
import { DocumentNumber } from "@ksiega/domain/accounting/revenue-entry";
import type { TaxpayerProfile } from "@ksiega/domain/accounting/taxpayer-profile";
import { DateTime, Option, Result } from "effect";

import { buildFa3InvoiceXml } from "./fa3-invoice.ts";
import {
  address,
  draftContent,
  eurAccount,
  euVat,
  foreignTaxId,
  item,
  noTaxId,
  plnAccount,
  sellerProfile,
  usdAccount,
} from "./invoice.samples.ts";

const GENERATED_AT = DateTime.makeUnsafe("2026-12-14T10:15:42.731Z");

const documentOf = (content: InvoiceDraftContent, profile: TaxpayerProfile): InvoiceDocument =>
  Result.getOrThrow(completeInvoiceDraft(content, profile));

const plnAccountWrittenAsIban = new BankAccount({
  currency: CurrencyCode.make("PLN"),
  accountNumber: BankAccountNumber.make("PL61109010140000071219812874"),
  swift: null,
  bankName: null,
});

const documents = {
  "domestic-pln": documentOf(
    draftContent({
      number: DocumentNumber.make("FV/2026/12/001"),
      saleDate: IsoDate.make("2026-11-30"),
      items: [item("Usługi programistyczne za listopad 2026", 80_000, 15_000)],
    }),
    sellerProfile(),
  ),
  "eu-eur": documentOf(
    draftContent({
      number: DocumentNumber.make("FV/2026/12/002"),
      saleDate: IsoDate.make("2026-12-14"),
      currency: CurrencyCode.make("EUR"),
      vatTreatment: "reverse_charge_eu",
      buyer: {
        name: BuyerName.make("Erfundene Beispiel GmbH"),
        taxIdentifier: euVat("DE999999999"),
        address: address("DE", "Musterstraße 1", "10999", "Berlin"),
        email: null,
      },
      items: [item("Software development services, November 2026", 40_000, 7500)],
      notes: null,
    }),
    sellerProfile(),
  ),
  "non-eu-usd": documentOf(
    draftContent({
      number: DocumentNumber.make("FV/2026/12/003"),
      currency: CurrencyCode.make("USD"),
      vatTreatment: "outside_eu",
      buyer: {
        name: BuyerName.make("Made Up Example Inc."),
        taxIdentifier: foreignTaxId("987654321"),
        address: address("US", "1 Nowhere Street", "WA 99999", "Seattle"),
        email: null,
      },
      items: [item("Software development services, November 2026", 50_000, 10_000)],
      notes: InvoiceNotes.make("Contract no. TEST-2026-01"),
    }),
    sellerProfile({ bankAccounts: [plnAccount, eurAccount, usdAccount] }),
  ),
  "consumer-paid": documentOf(
    draftContent({
      number: DocumentNumber.make("FV/2026/12/004"),
      buyer: {
        name: BuyerName.make("Anna Nowak"),
        taxIdentifier: noTaxId,
        address: address("PL", "ul. Krótka 7 m. 4", "80-001", "Gdańsk"),
        email: null,
      },
      items: [
        item("Konsultacja", 1500, 20_000),
        item("Przegląd kodu", 333, 10_000),
        item("Dojazd", 2000, 4550),
      ],
      notes: null,
      paidOn: IsoDate.make("2026-12-12"),
    }),
    sellerProfile({ bankAccounts: [plnAccountWrittenAsIban] }),
  ),
  "escaped-text-art113-9": documentOf(
    draftContent({
      number: DocumentNumber.make("FV/2026/12/005 <A&B>"),
      buyer: {
        name: BuyerName.make('Tom & Jerry "Sp. j." <oddział>'),
        taxIdentifier: draftContent().buyer.taxIdentifier,
        address: address("PL", "ul. Źródlana 3 'A'", "90-001", "Łódź"),
        email: null,
      },
      items: [item("Zażółć gęślą jaźń: analiza <wymagań> & 'wdrożenie'", 1000, 123_456)],
      notes: InvoiceNotes.make('Płatność "z góry" & bez <potrąceń>'),
    }),
    sellerProfile({ vatExemptionBasis: "art113_9" }),
  ),
} as const;

type SampleName = keyof typeof documents;

const sampleNames: ReadonlyArray<SampleName> = [
  "domestic-pln",
  "eu-eur",
  "non-eu-usd",
  "consumer-paid",
  "escaped-text-art113-9",
];

const xmlOf = (name: SampleName) => buildFa3InvoiceXml(documents[name], GENERATED_AT);

const ENTITIES: ReadonlyArray<readonly [string, string]> = [
  ["&lt;", "<"],
  ["&gt;", ">"],
  ["&quot;", '"'],
  ["&apos;", "'"],
  ["&amp;", "&"],
];

const unescape = (escaped: string) =>
  ENTITIES.reduce((value, [entity, character]) => value.replaceAll(entity, character), escaped);

const valuesOf = (xml: string, tag: string): ReadonlyArray<string> =>
  [...xml.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, "gu"))].map((match) =>
    unescape(match[1] ?? ""),
  );

const blockOf = (xml: string, tag: string): string =>
  new RegExp(`<${tag}>[\\s\\S]*?</${tag}>`, "u").exec(xml)?.[0] ?? "";

const minorOf = (decimal: string) => Option.getOrThrow(parseDecimalToGrosze(decimal));

describe("buildFa3InvoiceXml", () => {
  it.for(sampleNames)("builds %s exactly as the sample checked against the XSD", async (name) => {
    await expect(xmlOf(name)).toMatchFileSnapshot(`./fa3-samples/${name}.xml`);
  });

  it.for(sampleNames)("writes %s as plain UTF-8 text with one XML declaration", (name) => {
    const xml = xmlOf(name);

    assert.isTrue(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<Faktura xmlns='));
    assert.strictEqual(xml.split("<?").length, 2);
    assert.isTrue(xml.endsWith("</Faktura>\n"));
  });

  it.for(sampleNames)("totals %s to the sum of its lines", (name) => {
    const xml = xmlOf(name);
    const lineValues = valuesOf(xml, "P_11").map(minorOf);

    assert.strictEqual(lineValues.length, documents[name].lines.length);
    assert.deepStrictEqual(valuesOf(xml, "P_15").map(minorOf), [
      lineValues.reduce((sum, value) => sum + value, 0),
    ]);
    assert.deepStrictEqual(
      valuesOf(xml, "NrWierszaFa"),
      lineValues.map((_, index) => String(index + 1)),
    );
  });

  it("stamps the header with the time of building, to the second", () => {
    assert.deepStrictEqual(valuesOf(xmlOf("domestic-pln"), "DataWytworzeniaFa"), [
      "2026-12-14T10:15:42Z",
    ]);
  });

  it("marks a sale exempt under art. 113 ust. 1 with that basis and the exempt total", () => {
    const xml = xmlOf("domestic-pln");

    assert.deepStrictEqual(valuesOf(xml, "P_13_7"), ["12000.00"]);
    assert.deepStrictEqual(valuesOf(xml, "P_13_8"), []);
    assert.deepStrictEqual(valuesOf(xml, "P_13_9"), []);
    assert.deepStrictEqual(valuesOf(xml, "P_12"), ["zw"]);
    assert.deepStrictEqual(valuesOf(xml, "P_18"), ["2"]);
    assert.deepStrictEqual(valuesOf(xml, "P_19"), ["1"]);
    assert.deepStrictEqual(valuesOf(xml, "P_19A"), [
      "art. 113 ust. 1 ustawy o podatku od towarów i usług",
    ]);
    assert.deepStrictEqual(valuesOf(xml, "P_19N"), []);
    assert.deepStrictEqual(valuesOf(xml, "PrefiksPodatnika"), []);
  });

  it("writes art. 113 ust. 9 when that is the seller's exemption basis", () => {
    assert.deepStrictEqual(valuesOf(xmlOf("escaped-text-art113-9"), "P_19A"), [
      "art. 113 ust. 9 ustawy o podatku od towarów i usług",
    ]);
  });

  it("marks a reverse charge to an EU business with P_13_9, np II and the seller's PL prefix", () => {
    const xml = xmlOf("eu-eur");

    assert.deepStrictEqual(valuesOf(xml, "P_13_9"), ["3000.00"]);
    assert.deepStrictEqual(valuesOf(xml, "P_13_7"), []);
    assert.deepStrictEqual(valuesOf(xml, "P_13_8"), []);
    assert.deepStrictEqual(valuesOf(xml, "P_12"), ["np II"]);
    assert.deepStrictEqual(valuesOf(xml, "P_18"), ["1"]);
    assert.deepStrictEqual(valuesOf(xml, "P_19N"), ["1"]);
    assert.deepStrictEqual(valuesOf(xml, "P_19A"), []);
    assert.deepStrictEqual(valuesOf(xml, "PrefiksPodatnika"), ["PL"]);
    assert.deepStrictEqual(valuesOf(xml, "KodWaluty"), ["EUR"]);
  });

  it("marks a sale outside the EU with P_13_8 and np I", () => {
    const xml = xmlOf("non-eu-usd");

    assert.deepStrictEqual(valuesOf(xml, "P_13_8"), ["5000.00"]);
    assert.deepStrictEqual(valuesOf(xml, "P_13_7"), []);
    assert.deepStrictEqual(valuesOf(xml, "P_13_9"), []);
    assert.deepStrictEqual(valuesOf(xml, "P_12"), ["np I"]);
    assert.deepStrictEqual(valuesOf(xml, "P_18"), ["2"]);
    assert.deepStrictEqual(valuesOf(xml, "P_19N"), ["1"]);
    assert.deepStrictEqual(valuesOf(xml, "PrefiksPodatnika"), []);
    assert.deepStrictEqual(valuesOf(xml, "KodWaluty"), ["USD"]);
  });

  it("identifies the buyer by the kind of tax identifier it has", () => {
    const identification = (name: SampleName) => {
      const block = blockOf(blockOf(xmlOf(name), "Podmiot2"), "DaneIdentyfikacyjne");

      return {
        nip: valuesOf(block, "NIP"),
        euVat: [...valuesOf(block, "KodUE"), ...valuesOf(block, "NrVatUE")],
        other: [...valuesOf(block, "KodKraju"), ...valuesOf(block, "NrID")],
        none: valuesOf(block, "BrakID"),
      };
    };

    assert.deepStrictEqual(identification("domestic-pln"), {
      nip: ["1132191233"],
      euVat: [],
      other: [],
      none: [],
    });
    assert.deepStrictEqual(identification("eu-eur"), {
      nip: [],
      euVat: ["DE", "999999999"],
      other: [],
      none: [],
    });
    assert.deepStrictEqual(identification("non-eu-usd"), {
      nip: [],
      euVat: [],
      other: ["US", "987654321"],
      none: [],
    });
    assert.deepStrictEqual(identification("consumer-paid"), {
      nip: [],
      euVat: [],
      other: [],
      none: ["1"],
    });
  });

  it("prints the bank account of the invoice currency, as an IBAN outside PLN", () => {
    const account = (name: SampleName) => {
      const block = blockOf(xmlOf(name), "RachunekBankowy");

      return {
        number: valuesOf(block, "NrRB"),
        swift: valuesOf(block, "SWIFT"),
        bank: valuesOf(block, "NazwaBanku"),
        currency: valuesOf(block, "OpisRachunku"),
      };
    };

    assert.deepStrictEqual(account("domestic-pln"), {
      number: ["61109010140000071219812874"],
      swift: [],
      bank: ["Santander"],
      currency: ["PLN"],
    });
    assert.deepStrictEqual(account("consumer-paid"), {
      number: ["61109010140000071219812874"],
      swift: [],
      bank: [],
      currency: ["PLN"],
    });
    assert.deepStrictEqual(account("eu-eur"), {
      number: ["PL27114020040000300201355387"],
      swift: ["BREXPLPWMBK"],
      bank: [],
      currency: ["EUR"],
    });
    assert.deepStrictEqual(account("non-eu-usd"), {
      number: ["PL27114020040000300201355387"],
      swift: ["BREXPLPWMBK"],
      bank: ["mBank S.A."],
      currency: ["USD"],
    });
  });

  it("gives an unpaid invoice its due date and a paid one the date of payment", () => {
    const payment = (name: SampleName) => {
      const block = blockOf(xmlOf(name), "Platnosc");

      return {
        due: valuesOf(block, "Termin"),
        paid: valuesOf(block, "Zaplacono"),
        paidOn: valuesOf(block, "DataZaplaty"),
        form: valuesOf(block, "FormaPlatnosci"),
      };
    };

    assert.deepStrictEqual(payment("domestic-pln"), {
      due: ["2026-12-28"],
      paid: [],
      paidOn: [],
      form: ["6"],
    });
    assert.deepStrictEqual(payment("consumer-paid"), {
      due: [],
      paid: ["1"],
      paidOn: ["2026-12-12"],
      form: ["6"],
    });
  });

  it("writes the sale date only when it differs from the issue date", () => {
    assert.deepStrictEqual(valuesOf(xmlOf("domestic-pln"), "P_6"), ["2026-11-30"]);
    assert.deepStrictEqual(valuesOf(xmlOf("eu-eur"), "P_6"), []);
  });

  it("writes quantities without trailing zeros and prices with two decimals", () => {
    const xml = xmlOf("consumer-paid");

    assert.deepStrictEqual(valuesOf(xml, "P_8B"), ["1.5", "0.333", "2"]);
    assert.deepStrictEqual(valuesOf(xml, "P_9A"), ["200.00", "100.00", "45.50"]);
    assert.deepStrictEqual(valuesOf(xml, "P_11"), ["300.00", "33.30", "91.00"]);
  });

  it("puts the notes in the footer and leaves the footer out without notes", () => {
    assert.deepStrictEqual(valuesOf(xmlOf("domestic-pln"), "StopkaFaktury"), [
      "Dziękuję za współpracę",
    ]);
    assert.isFalse(xmlOf("eu-eur").includes("<Stopka>"));
  });

  it("escapes every character XML reserves and keeps Polish letters as they are", () => {
    const xml = xmlOf("escaped-text-art113-9");

    assert.include(
      xml,
      "<P_7>Zażółć gęślą jaźń: analiza &lt;wymagań&gt; &amp; &apos;wdrożenie&apos;</P_7>",
    );
    assert.include(xml, "<Nazwa>Tom &amp; Jerry &quot;Sp. j.&quot; &lt;oddział&gt;</Nazwa>");
    assert.deepStrictEqual(valuesOf(xml, "P_2"), ["FV/2026/12/005 <A&B>"]);
    assert.deepStrictEqual(valuesOf(xml, "AdresL1"), ["ul. Prosta 12/3", "ul. Źródlana 3 'A'"]);
    assert.deepStrictEqual(valuesOf(xml, "AdresL2"), ["00-950 Warszawa", "90-001 Łódź"]);
    assert.deepStrictEqual(valuesOf(xml, "StopkaFaktury"), ['Płatność "z góry" & bez <potrąceń>']);
  });

  it("drops characters XML cannot carry", () => {
    const xml = buildFa3InvoiceXml(
      documentOf(
        draftContent({ notes: InvoiceNotes.make("Linia\u0000 pierwsza\u0008 i\u000B druga") }),
        sellerProfile(),
      ),
      GENERATED_AT,
    );

    assert.deepStrictEqual(valuesOf(xml, "StopkaFaktury"), ["Linia pierwsza i druga"]);
  });
});
