import { IsoDate, NonNegativeGrosze } from "@ksiega/domain/accounting/money";
import { TaxOfficeCode } from "@ksiega/domain/accounting/tax-offices";
import {
  AccidentRateBps,
  ContactEmail,
  FirstName,
  LastName,
  Nip,
  PkdCode,
  TaxpayerProfile,
} from "@ksiega/domain/accounting/taxpayer-profile";
import { DateTime } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { draftOfTaxpayerProfile, resolveTaxpayerProfileDraft } from "./taxpayer-profile-draft.ts";
import type { TaxpayerProfileDraft } from "./taxpayer-profile-draft.ts";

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
  updatedAt: DateTime.makeUnsafe("2026-12-14T10:00:00Z"),
});

const { updatedAt: _updatedAt, ...profileInput } = profile;

const draft = (patch: Partial<TaxpayerProfileDraft> = {}): TaxpayerProfileDraft => ({
  ...draftOfTaxpayerProfile(profile),
  ...patch,
});

const errorsOf = (patch: Partial<TaxpayerProfileDraft>) =>
  Object.fromEntries(resolveTaxpayerProfileDraft(draft(patch)).errors);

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
    });
  });
});

describe("resolveTaxpayerProfileDraft", () => {
  it("resolves the draft of a saved profile to that profile, so opening the screen saves nothing", () => {
    expect(resolveTaxpayerProfileDraft(draftOfTaxpayerProfile(profile))).toEqual({
      input: profileInput,
      errors: new Map(),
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
});
