import { BuyerTaxIdentifier, EuVatNumber } from "@ksiega/domain/accounting/buyer";
import { CounterpartyTaxId } from "@ksiega/domain/accounting/revenue-entry";
import { Nip } from "@ksiega/domain/accounting/taxpayer-profile";
import { describe, expect, it } from "vite-plus/test";

import {
  buyerIdentifierEntry,
  buyerIdentifierKindChange,
  emptyBuyerForm,
  formOfBuyer,
  resolveBuyerForm,
} from "./buyer-draft.ts";
import type { BuyerForm } from "./buyer-draft.ts";

const polishCompany: BuyerForm = {
  identifierKind: "PolishNip",
  identifier: "526-104-08-28",
  name: " Pracownia Kodu sp. z o.o. ",
  countryCode: "PL",
  street: "ul. Długa 5",
  postalCode: "31147",
  city: "Kraków",
  email: "",
};

const form = (overrides: Partial<BuyerForm>): BuyerForm => ({ ...polishCompany, ...overrides });

const errorsOf = (overrides: Partial<BuyerForm>) =>
  Object.fromEntries(resolveBuyerForm(form(overrides)).errors);

describe("resolveBuyerForm", () => {
  it("reads a Polish company typed with dashes, spaces and a postal code without the dash", () => {
    expect(resolveBuyerForm(polishCompany)).toEqual({
      buyer: {
        name: "Pracownia Kodu sp. z o.o.",
        taxIdentifier: BuyerTaxIdentifier.cases.PolishNip.make({ nip: Nip.make("5261040828") }),
        address: { countryCode: "PL", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" },
        email: null,
      },
      errors: new Map(),
    });
  });

  it("names every missing field of an empty form, in the order of the screen", () => {
    expect([...resolveBuyerForm(emptyBuyerForm).errors]).toEqual([
      ["identifier", "Podaj NIP nabywcy."],
      ["name", "Podaj nazwę nabywcy."],
      ["street", "Podaj ulicę i numer."],
      ["postalCode", "Podaj kod pocztowy."],
      ["city", "Podaj miejscowość."],
    ]);
    expect(resolveBuyerForm(emptyBuyerForm).buyer).toBeUndefined();
  });

  it("tells a NIP that is too short from one with a wrong checksum", () => {
    expect(errorsOf({ identifier: "526104082" })).toEqual({ identifier: "NIP ma 10 cyfr." });
    expect(errorsOf({ identifier: "5261040829" })).toEqual({
      identifier: "Ten NIP ma błędną sumę kontrolną. Sprawdź cyfry.",
    });
  });

  it("reads an EU VAT number typed in lower case with spaces", () => {
    const { buyer } = resolveBuyerForm(
      form({
        identifierKind: "EuVat",
        identifier: "de 123 456 789",
        countryCode: "DE",
        postalCode: "20457",
      }),
    );

    expect(buyer?.taxIdentifier).toEqual(
      BuyerTaxIdentifier.cases.EuVat.make({ number: EuVatNumber.make("DE123456789") }),
    );
    expect(buyer?.address.postalCode).toBe("20457");
  });

  it("refuses an EU VAT number without a country prefix and sends a Polish one to the NIP", () => {
    expect(errorsOf({ identifierKind: "EuVat", identifier: "123456789" })).toEqual({
      identifier: "Numer VAT UE zaczyna się od dwóch liter kraju, na przykład DE123456789.",
    });
    expect(errorsOf({ identifierKind: "EuVat", identifier: "PL5261040828" })).toEqual({
      identifier: "Dla polskiej firmy wybierz NIP.",
    });
  });

  it("sends a company outside the Union to the other kind of number", () => {
    expect(errorsOf({ identifierKind: "EuVat", identifier: "CH123456789" })).toEqual({
      identifier: "Litery CH nie oznaczają kraju Unii. Dla firmy spoza Unii wybierz „Inny numer”.",
    });
    expect(errorsOf({ identifierKind: "EuVat", identifier: "gb 123 456 789" })).toEqual({
      identifier: "Litery GB nie oznaczają kraju Unii. Dla firmy spoza Unii wybierz „Inny numer”.",
    });
  });

  it("says a Greek number starts with EL and how long a number may be", () => {
    expect(errorsOf({ identifierKind: "EuVat", identifier: "GR123456789" })).toEqual({
      identifier: "Grecki numer VAT UE zaczyna się od liter EL, na przykład EL123456789.",
    });
    expect(errorsOf({ identifierKind: "EuVat", identifier: "DE1" })).toEqual({
      identifier: "Po literach kraju numer VAT UE ma od 2 do 12 znaków, na przykład DE123456789.",
    });
  });

  it("takes any foreign number and none at all for a private person", () => {
    const abroad = { countryCode: "US", postalCode: "94105" };

    expect(
      resolveBuyerForm(form({ ...abroad, identifierKind: "Foreign", identifier: " 12-3456789 " }))
        .buyer?.taxIdentifier,
    ).toEqual(
      BuyerTaxIdentifier.cases.Foreign.make({ value: CounterpartyTaxId.make("12-3456789") }),
    );
    expect(errorsOf({ ...abroad, identifierKind: "Foreign", identifier: "" })).toEqual({
      identifier: "Podaj numer podatkowy nabywcy albo wybierz „Bez numeru”.",
    });
    expect(
      resolveBuyerForm(form({ identifierKind: "None", identifier: "" })).buyer?.taxIdentifier,
    ).toEqual(BuyerTaxIdentifier.cases.None.make({}));
  });

  it("wants a Polish postal code as 00-950 and takes a foreign one as typed", () => {
    expect(errorsOf({ postalCode: "3114" })).toEqual({
      postalCode: "Wpisz kod pocztowy w postaci 00-950.",
    });
    expect(
      resolveBuyerForm(
        form({ identifierKind: "None", identifier: "", countryCode: "GB", postalCode: "SW1A 1AA" }),
      ).buyer?.address.postalCode,
    ).toBe("SW1A 1AA");
  });

  it("refuses an e-mail address without an at sign and saves an empty one as none", () => {
    expect(errorsOf({ email: "biuro.example.com" })).toEqual({
      email: "Wpisz adres w postaci jan@example.com albo zostaw pole puste.",
    });
    expect(resolveBuyerForm(form({ email: " biuro@example.com " })).buyer?.email).toBe(
      "biuro@example.com",
    );
  });
});

describe("buyer identifier", () => {
  it("moves the country to the one in the prefix of an EU VAT number", () => {
    const eu = buyerIdentifierKindChange(emptyBuyerForm, "EuVat");

    expect(buyerIdentifierEntry(eu, "DE123456789").countryCode).toBe("DE");
    expect(buyerIdentifierEntry(eu, "el123456789").countryCode).toBe("GR");
  });

  it("leaves the country alone for a prefix outside the EU and for other kinds of number", () => {
    const eu = { ...buyerIdentifierKindChange(emptyBuyerForm, "EuVat"), countryCode: "FR" };
    const foreign = { ...buyerIdentifierKindChange(emptyBuyerForm, "Foreign"), countryCode: "US" };

    expect(buyerIdentifierEntry(eu, "XI123456789").countryCode).toBe("FR");
    expect(buyerIdentifierEntry(foreign, "DE123456789").countryCode).toBe("US");
  });

  it("clears the number when its kind changes and brings a NIP back to Poland", () => {
    const german = form({ identifierKind: "EuVat", identifier: "DE123456789", countryCode: "DE" });

    expect(buyerIdentifierKindChange(german, "PolishNip")).toMatchObject({
      identifierKind: "PolishNip",
      identifier: "",
      countryCode: "PL",
    });
    expect(buyerIdentifierKindChange(german, "None").countryCode).toBe("DE");
  });
});

describe("formOfBuyer", () => {
  it("fills the form from a buyer and resolves back to the same buyer", () => {
    const { buyer } = resolveBuyerForm(
      form({ identifierKind: "EuVat", identifier: "DE123456789", countryCode: "DE" }),
    );

    expect(buyer).toBeDefined();
    expect(resolveBuyerForm(formOfBuyer(buyer!)).buyer).toEqual(buyer);
  });

  it("opens an invoice without a buyer as an empty form for a Polish company", () => {
    expect(formOfBuyer({ name: null, taxIdentifier: null, address: null, email: null })).toEqual(
      emptyBuyerForm,
    );
  });
});
