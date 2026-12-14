import {
  BankAccount,
  BankAccountNumber,
  BankName,
  SwiftCode,
} from "@ksiega/domain/accounting/bank-account";
import { CurrencyCode, IsoDate, NonNegativeGrosze } from "@ksiega/domain/accounting/money";
import {
  City,
  CountryCode,
  PostalAddress,
  PostalCode,
  Street,
} from "@ksiega/domain/accounting/postal-address";
import { TaxOfficeCode } from "@ksiega/domain/accounting/tax-offices";
import {
  AccidentRateBps,
  BusinessName,
  ContactEmail,
  FirstName,
  LastName,
  Nip,
  PkdCode,
  TaxpayerProfile,
} from "@ksiega/domain/accounting/taxpayer-profile";
import { DateTime } from "effect";
import { describe, expect, it } from "vite-plus/test";

import {
  addBankAccountDraft,
  draftOfTaxpayerProfile,
  resolveTaxpayerProfileDraft,
  tidyBankAccountNumber,
  tidyPostalCode,
} from "./taxpayer-profile-draft.ts";
import type { BankAccountDraft, TaxpayerProfileDraft } from "./taxpayer-profile-draft.ts";

const plnAccount = new BankAccount({
  currency: CurrencyCode.make("PLN"),
  accountNumber: BankAccountNumber.make("61109010140000071219812874"),
  swift: null,
  bankName: BankName.make("Santander"),
});

const eurAccount = new BankAccount({
  currency: CurrencyCode.make("EUR"),
  accountNumber: BankAccountNumber.make("PL27114020040000300201355387"),
  swift: SwiftCode.make("BREXPLPWMBK"),
  bankName: null,
});

const profile = new TaxpayerProfile({
  nip: Nip.make("5261040828"),
  firstName: FirstName.make("Jan"),
  lastName: LastName.make("Kowalski"),
  birthDate: IsoDate.make("1990-04-12"),
  taxOfficeCode: TaxOfficeCode.make("1435"),
  email: ContactEmail.make("jan@example.com"),
  phone: null,
  isVatPayer: false,
  cashBasisPit: true,
  settlementPeriod: "quarterly",
  defaultRate: "8.5",
  accidentRateBps: AccidentRateBps.make(93),
  healthCalcMethod: "simplified",
  priorYearRevenueGrosze: NonNegativeGrosze.make(15_000_050),
  mainPkdCode: PkdCode.make("62.01.Z"),
  otherPkdCodes: [PkdCode.make("62.02.Z")],
  businessName: BusinessName.make("Jan Kowalski Software"),
  businessAddress: new PostalAddress({
    countryCode: CountryCode.make("PL"),
    street: Street.make("ul. Prosta 12/3"),
    postalCode: PostalCode.make("00-950"),
    city: City.make("Warszawa"),
  }),
  bankAccounts: [plnAccount, eurAccount],
  vatExemptionBasis: "art113_9",
  updatedAt: DateTime.makeUnsafe("2026-12-14T10:00:00Z"),
});

const { updatedAt: _updatedAt, ...profileInput } = profile;

const draft = (patch: Partial<TaxpayerProfileDraft> = {}): TaxpayerProfileDraft => ({
  ...draftOfTaxpayerProfile(profile),
  ...patch,
});

const errorsOf = (patch: Partial<TaxpayerProfileDraft>) =>
  Object.fromEntries(resolveTaxpayerProfileDraft(draft(patch)).errors);

const accountDraft = (patch: Partial<BankAccountDraft> = {}): BankAccountDraft => ({
  id: 0,
  currency: CurrencyCode.make("PLN"),
  accountNumber: "61 1090 1014 0000 0712 1981 2874",
  swift: "",
  bankName: "",
  ...patch,
});

const resolveAccounts = (...bankAccounts: ReadonlyArray<BankAccountDraft>) =>
  resolveTaxpayerProfileDraft(draft({ bankAccounts }));

describe("draftOfTaxpayerProfile", () => {
  it("writes amounts with a comma", () => {
    expect(draftOfTaxpayerProfile(profile)).toMatchObject({
      accidentPercent: "0,93",
      priorYearRevenue: "150000,50",
    });
  });

  it("starts a new profile with the common settings and no tax office", () => {
    expect(draftOfTaxpayerProfile(null)).toMatchObject({
      taxOfficeCode: "",
      isVatPayer: true,
      cashBasisPit: false,
      settlementPeriod: "monthly",
      defaultRate: "12",
      accidentPercent: "1,67",
      healthCalcMethod: "progressive",
      businessName: "",
      businessStreet: "",
      businessPostalCode: "",
      businessCity: "",
      bankAccounts: [],
      vatExemptionBasis: "art113_1",
    });
  });

  it("writes the address in three fields and account numbers in groups", () => {
    expect(draftOfTaxpayerProfile(profile)).toMatchObject({
      businessName: "Jan Kowalski Software",
      businessStreet: "ul. Prosta 12/3",
      businessPostalCode: "00-950",
      businessCity: "Warszawa",
      bankAccounts: [
        {
          id: 0,
          currency: "PLN",
          accountNumber: "61 1090 1014 0000 0712 1981 2874",
          swift: "",
          bankName: "Santander",
        },
        {
          id: 1,
          currency: "EUR",
          accountNumber: "PL27 1140 2004 0000 3002 0135 5387",
          swift: "BREXPLPWMBK",
          bankName: "",
        },
      ],
      vatExemptionBasis: "art113_9",
    });
  });
});

describe("addBankAccountDraft", () => {
  it("starts an empty account in the first currency that has none", () => {
    const first = addBankAccountDraft([]);
    const third = addBankAccountDraft(draftOfTaxpayerProfile(profile).bankAccounts);

    expect(first).toEqual([{ id: 0, currency: "PLN", accountNumber: "", swift: "", bankName: "" }]);
    expect(third.at(-1)).toEqual({
      id: 2,
      currency: "USD",
      accountNumber: "",
      swift: "",
      bankName: "",
    });
  });

  it("adds nothing when every offered currency has an account", () => {
    let accounts: ReadonlyArray<BankAccountDraft> = [];

    for (let count = 0; count < 12; count += 1) accounts = addBankAccountDraft(accounts);

    expect(accounts.map((account) => account.currency)).toEqual([
      "PLN",
      "EUR",
      "USD",
      "GBP",
      "CHF",
      "CZK",
      "SEK",
      "NOK",
      "DKK",
    ]);
  });
});

describe("tidyBankAccountNumber", () => {
  it("groups a complete number and leaves an unfinished one as typed", () => {
    expect(tidyBankAccountNumber("pl27114020040000300201355387")).toBe(
      "PL27 1140 2004 0000 3002 0135 5387",
    );
    expect(tidyBankAccountNumber("6110 9010")).toBe("6110 9010");
  });
});

describe("tidyPostalCode", () => {
  it("adds the dash to five digits and leaves anything else as typed", () => {
    expect(tidyPostalCode(" 00950 ")).toBe("00-950");
    expect(tidyPostalCode("00-950")).toBe("00-950");
    expect(tidyPostalCode("0095")).toBe("0095");
  });
});

describe("resolveTaxpayerProfileDraft", () => {
  it("resolves the draft of a saved profile to that profile, so opening the screen saves nothing", () => {
    expect(resolveTaxpayerProfileDraft(draftOfTaxpayerProfile(profile))).toEqual({
      input: profileInput,
      errors: new Map(),
      bankAccountErrors: [],
    });
  });

  it("names every required field of an empty profile, in the order of the screen", () => {
    const resolved = resolveTaxpayerProfileDraft(draftOfTaxpayerProfile(null));

    expect(resolved.input).toBeUndefined();
    expect([...resolved.errors]).toEqual([
      ["nip", "Podaj NIP."],
      ["firstName", "Podaj imię."],
      ["lastName", "Podaj nazwisko."],
      ["birthDate", "Podaj datę urodzenia."],
      ["taxOfficeCode", "Wybierz urząd skarbowy."],
    ]);
  });

  it("reads a NIP typed with dashes and spaces", () => {
    expect(resolveTaxpayerProfileDraft(draft({ nip: " 526-104-08-28 " })).input?.nip).toBe(
      "5261040828",
    );
  });

  it("tells a NIP that is too short from one with a wrong checksum", () => {
    expect(errorsOf({ nip: "526104082" })).toEqual({ nip: "NIP ma 10 cyfr." });
    expect(errorsOf({ nip: "5261040829" })).toEqual({
      nip: "Ten NIP ma błędną sumę kontrolną. Sprawdź cyfry.",
    });
  });

  it("trims the names and saves empty contact fields as none", () => {
    expect(
      resolveTaxpayerProfileDraft(
        draft({ firstName: " Anna ", lastName: " Nowak ", email: "  ", phone: "" }),
      ).input,
    ).toMatchObject({ firstName: "Anna", lastName: "Nowak", email: null, phone: null });
  });

  it("refuses an e-mail address without an at sign", () => {
    expect(errorsOf({ email: "jan.example.com" })).toEqual({
      email: "Wpisz adres w postaci jan@example.com albo zostaw pole puste.",
    });
  });

  it("keeps the accident rate between 0,67 and 3,33 percent", () => {
    const message = { accidentPercent: "Wpisz stopę od 0,67 do 3,33%." };

    expect(resolveTaxpayerProfileDraft(draft({ accidentPercent: "3,33" })).input).toMatchObject({
      accidentRateBps: 333,
    });
    expect(errorsOf({ accidentPercent: "0,66" })).toEqual(message);
    expect(errorsOf({ accidentPercent: "3,34" })).toEqual(message);
    expect(errorsOf({ accidentPercent: "" })).toEqual(message);
  });

  it("needs last year's revenue only for the simplified health contribution", () => {
    expect(errorsOf({ priorYearRevenue: "" })).toEqual({
      priorYearRevenue: "Podaj przychód z poprzedniego roku, na przykład 150000,00.",
    });

    expect(
      resolveTaxpayerProfileDraft(draft({ healthCalcMethod: "progressive", priorYearRevenue: "" }))
        .input,
    ).toMatchObject({ healthCalcMethod: "progressive", priorYearRevenueGrosze: null });

    expect(
      resolveTaxpayerProfileDraft(
        draft({ healthCalcMethod: "progressive", priorYearRevenue: "nie wiem" }),
      ).input,
    ).toMatchObject({ priorYearRevenueGrosze: null });
  });

  it("reads a main PKD code typed without dots", () => {
    expect(resolveTaxpayerProfileDraft(draft({ mainPkdCode: "6209z" })).input).toMatchObject({
      mainPkdCode: "62.09.Z",
    });
  });

  it("refuses PKD codes the profile cannot hold", () => {
    expect(errorsOf({ mainPkdCode: "62" })).toEqual({
      mainPkdCode: "Wpisz główny kod PKD w postaci 62.01.Z albo zostaw pole puste.",
    });
    expect(errorsOf({ mainPkdCode: "" })).toEqual({
      mainPkdCode: "Podaj główny kod PKD albo usuń pozostałe kody.",
    });
    expect(errorsOf({ mainPkdCode: "62.02.Z" })).toEqual({
      otherPkdCodes: "Kod 62.02.Z jest głównym kodem PKD. Usuń go z pozostałych kodów.",
    });
  });

  it("saves a profile with no PKD codes at all", () => {
    expect(
      resolveTaxpayerProfileDraft(draft({ mainPkdCode: "", otherPkdCodes: [] })).input,
    ).toMatchObject({ mainPkdCode: null, otherPkdCodes: [] });
  });

  it("saves an empty business name as none and trims a typed one", () => {
    expect(resolveTaxpayerProfileDraft(draft({ businessName: "  " })).input).toMatchObject({
      businessName: null,
    });
    expect(
      resolveTaxpayerProfileDraft(draft({ businessName: " Kowalski Studio " })).input,
    ).toMatchObject({ businessName: "Kowalski Studio" });
    expect(errorsOf({ businessName: "N".repeat(257) })).toEqual({
      businessName: "Nazwa firmy mieści najwyżej 256 znaków.",
    });
  });

  it("saves an address left empty as none", () => {
    expect(
      resolveTaxpayerProfileDraft(
        draft({ businessStreet: "", businessPostalCode: " ", businessCity: "" }),
      ),
    ).toMatchObject({ input: { businessAddress: null }, errors: new Map() });
  });

  it("names the missing parts of a half-filled address", () => {
    expect(errorsOf({ businessStreet: "", businessCity: "" })).toEqual({
      businessStreet: "Podaj ulicę i numer albo wyczyść cały adres.",
      businessCity: "Podaj miejscowość albo wyczyść cały adres.",
    });
    expect(errorsOf({ businessPostalCode: "" })).toEqual({
      businessPostalCode: "Podaj kod pocztowy albo wyczyść cały adres.",
    });
    expect(resolveTaxpayerProfileDraft(draft({ businessCity: "" })).input).toBeUndefined();
  });

  it("reads a postal code typed without the dash and refuses any other form", () => {
    expect(
      resolveTaxpayerProfileDraft(draft({ businessPostalCode: "31042" })).input?.businessAddress,
    ).toMatchObject({ countryCode: "PL", postalCode: "31-042" });
    expect(errorsOf({ businessPostalCode: "3104" })).toEqual({
      businessPostalCode: "Wpisz kod pocztowy w postaci 00-950.",
    });
  });

  it("reads an account number typed with spaces and in lower case", () => {
    const resolved = resolveAccounts(
      accountDraft({ accountNumber: "pl27 1140 2004 0000 3002 0135 5387", swift: " brexplpw " }),
    );

    expect(resolved.bankAccountErrors).toEqual([]);
    expect(resolved.input?.bankAccounts).toEqual([
      new BankAccount({
        currency: CurrencyCode.make("PLN"),
        accountNumber: BankAccountNumber.make("PL27114020040000300201355387"),
        swift: SwiftCode.make("BREXPLPW"),
        bankName: null,
      }),
    ]);
  });

  it("blocks the profile while a new account has no number", () => {
    const resolved = resolveAccounts(accountDraft(), accountDraft({ id: 1, accountNumber: "" }));

    expect(resolved.input).toBeUndefined();
    expect(resolved.bankAccountErrors).toEqual([
      { id: 1, field: "accountNumber", message: "Podaj numer rachunku albo usuń ten rachunek." },
    ]);
  });

  it("tells an account number of the wrong length from one with a wrong checksum", () => {
    expect(resolveAccounts(accountDraft({ accountNumber: "6110 9010" })).bankAccountErrors).toEqual(
      [
        {
          id: 0,
          field: "accountNumber",
          message: "Numer rachunku ma 26 cyfr. IBAN zaczyna się od kodu kraju, na przykład PL.",
        },
      ],
    );
    expect(
      resolveAccounts(accountDraft({ accountNumber: "61 1090 1014 0000 0712 1981 2875" }))
        .bankAccountErrors,
    ).toEqual([
      {
        id: 0,
        field: "accountNumber",
        message: "Ten numer rachunku ma błędną sumę kontrolną. Sprawdź cyfry.",
      },
    ]);
  });

  it("refuses a SWIFT code of the wrong length and names its account", () => {
    const resolved = resolveAccounts(accountDraft(), accountDraft({ id: 4, swift: "BREX" }));

    expect(resolved.input).toBeUndefined();
    expect(resolved.bankAccountErrors).toEqual([
      {
        id: 4,
        field: "swift",
        message: "Kod SWIFT ma 8 albo 11 znaków, na przykład WBKPPLPP. Możesz zostawić pole puste.",
      },
    ]);
  });

  it("keeps the VAT exemption basis when the taxpayer becomes a VAT payer", () => {
    expect(resolveTaxpayerProfileDraft(draft({ isVatPayer: true })).input).toMatchObject({
      isVatPayer: true,
      vatExemptionBasis: "art113_9",
    });
  });
});
