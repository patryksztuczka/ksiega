import { assert, describe, it } from "@effect/vitest";
import { Grosze, IsoDate } from "@ksiega/domain/accounting/money";
import { CountryCode } from "@ksiega/domain/accounting/postal-address";
import {
  CounterpartyTaxId,
  DocumentNumber,
  EntryNotes,
  KsefNumber,
  RevenueEntry,
  RevenueEntryId,
} from "@ksiega/domain/accounting/revenue-entry";
import { TaxOfficeCode } from "@ksiega/domain/accounting/tax-offices";
import {
  AccidentRateBps,
  ContactEmail,
  FirstName,
  LastName,
  Nip,
  TaxpayerProfile,
} from "@ksiega/domain/accounting/taxpayer-profile";
import { DateTime } from "effect";

import { buildJpkEwpExport } from "./jpk-ewp.ts";

const NOW = DateTime.makeUnsafe("2026-12-13T15:00:00Z");

const profile = new TaxpayerProfile({
  nip: Nip.make("5261040828"),
  firstName: FirstName.make("Jan"),
  lastName: LastName.make("Kowalski & Syn"),
  birthDate: IsoDate.make("1990-05-15"),
  taxOfficeCode: TaxOfficeCode.make("1435"),
  email: ContactEmail.make("jan@example.com"),
  phone: null,
  isVatPayer: true,
  cashBasisPit: true,
  settlementPeriod: "monthly",
  defaultRate: "12",
  accidentRateBps: AccidentRateBps.make(167),
  healthCalcMethod: "progressive",
  priorYearRevenueGrosze: null,
  mainPkdCode: null,
  otherPkdCodes: [],
  businessName: null,
  businessAddress: null,
  bankAccounts: [],
  vatExemptionBasis: "art113_1",
  updatedAt: NOW,
});

describe("buildJpkEwpExport", () => {
  it("emits JPK_EWP(4) XML with etd namespace on OsobaFizyczna, negative credit notes, and EWPCtrl checksums", () => {
    const entries = [
      new RevenueEntry({
        id: RevenueEntryId.make("00000000-0000-4000-8000-000000000001"),
        entryDate: IsoDate.make("2026-02-05"),
        revenueDate: IsoDate.make("2026-01-31"),
        documentNumber: DocumentNumber.make("FV/2026/01/001"),
        ksefNumber: KsefNumber.make("5261040828-20260131-ABCDEF-123456-AB"),
        counterpartyCountryCode: CountryCode.make("PL"),
        counterpartyTaxId: CounterpartyTaxId.make("5252344078"),
        amountGrosze: Grosze.make(1_000_050),
        lumpSumRate: "12",
        notes: EntryNotes.make("Usługi IT <dev>"),
        foreignCurrency: null,
        createdAt: NOW,
      }),
      new RevenueEntry({
        id: RevenueEntryId.make("00000000-0000-4000-8000-000000000002"),
        entryDate: IsoDate.make("2026-03-25"),
        revenueDate: IsoDate.make("2026-02-10"),
        documentNumber: DocumentNumber.make("FK/2026/02/001"),
        ksefNumber: null,
        counterpartyCountryCode: null,
        counterpartyTaxId: null,
        amountGrosze: Grosze.make(-100_050),
        lumpSumRate: "8.5",
        notes: null,
        foreignCurrency: null,
        createdAt: NOW,
      }),
    ];

    const exported = buildJpkEwpExport(
      profile,
      entries,
      IsoDate.make("2026-01-01"),
      IsoDate.make("2026-12-31"),
      "1",
      NOW,
    );

    assert.strictEqual(exported.entryCount, 2);
    assert.strictEqual(exported.totalRevenueGrosze, 900_000);
    assert.strictEqual(exported.fileName, "JPK_EWP_4_5261040828_2026-01-01_2026-12-31.xml");
    assert.include(exported.xml, 'kodSystemowy="JPK_EWP (4)" wersjaSchemy="1-0"');
    assert.include(exported.xml, "<etd:NIP>5261040828</etd:NIP>");
    assert.include(exported.xml, "<etd:Nazwisko>Kowalski &amp; Syn</etd:Nazwisko>");
    assert.include(exported.xml, "<Email>jan@example.com</Email>");
    assert.include(exported.xml, "<Kasowy_PIT>1</Kasowy_PIT>");
    assert.include(exported.xml, "<K_8>10000.50</K_8>");
    assert.include(exported.xml, "<K_8>-1000.50</K_8>");
    assert.include(exported.xml, "<K_10>Usługi IT &lt;dev&gt;</K_10>");
    assert.include(exported.xml, "<LiczbaWierszy>2</LiczbaWierszy>");
    assert.include(exported.xml, "<SumaPrzychodow>9000.00</SumaPrzychodow>");
    assert.strictEqual(exported.warnings.length, 1);
    assert.include(exported.warnings[0] ?? "", "FK/2026/02/001");
  });
});
