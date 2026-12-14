import {
  formatGroszeDecimal,
  IsoDate,
  NonNegativeGrosze,
  parseDecimalToGrosze,
} from "@ksiega/domain/accounting/money";
import type { LumpSumRate } from "@ksiega/domain/accounting/money";
import { TaxOfficeCode } from "@ksiega/domain/accounting/tax-offices";
import {
  AccidentRateBps,
  ContactEmail,
  ContactPhone,
  FirstName,
  LastName,
  Nip,
  parsePkdCode,
} from "@ksiega/domain/accounting/taxpayer-profile";
import type {
  HealthCalcMethod,
  PkdCode,
  SettlementPeriod,
  TaxpayerProfile,
  TaxpayerProfileInput,
} from "@ksiega/domain/accounting/taxpayer-profile";
import { Option, Schema } from "effect";

export interface TaxpayerProfileDraft {
  readonly nip: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  readonly taxOfficeCode: string;
  readonly email: string;
  readonly phone: string;
  readonly mainPkdCode: string;
  readonly otherPkdCodes: ReadonlyArray<PkdCode>;
  readonly settlementPeriod: SettlementPeriod;
  readonly defaultRate: LumpSumRate;
  readonly isVatPayer: boolean;
  readonly cashBasisPit: boolean;
  readonly accidentPercent: string;
  readonly healthCalcMethod: HealthCalcMethod;
  readonly priorYearRevenue: string;
}

export type TaxpayerProfileField =
  | "nip"
  | "firstName"
  | "lastName"
  | "birthDate"
  | "taxOfficeCode"
  | "email"
  | "phone"
  | "mainPkdCode"
  | "otherPkdCodes"
  | "accidentPercent"
  | "priorYearRevenue";

const decimalComma = (value: string): string => value.replace(".", ",");

export const draftOfTaxpayerProfile = (profile: TaxpayerProfile | null): TaxpayerProfileDraft => ({
  nip: profile?.nip ?? "",
  firstName: profile?.firstName ?? "",
  lastName: profile?.lastName ?? "",
  birthDate: profile?.birthDate ?? "",
  taxOfficeCode: profile?.taxOfficeCode ?? "",
  email: profile?.email ?? "",
  phone: profile?.phone ?? "",
  mainPkdCode: profile?.mainPkdCode ?? "",
  otherPkdCodes: profile?.otherPkdCodes ?? [],
  settlementPeriod: profile?.settlementPeriod ?? "monthly",
  defaultRate: profile?.defaultRate ?? "12",
  isVatPayer: profile?.isVatPayer ?? true,
  cashBasisPit: profile?.cashBasisPit ?? false,
  accidentPercent: decimalComma(formatGroszeDecimal(profile?.accidentRateBps ?? 167)),
  healthCalcMethod: profile?.healthCalcMethod ?? "progressive",
  priorYearRevenue:
    profile === null || profile.priorYearRevenueGrosze === null
      ? ""
      : decimalComma(formatGroszeDecimal(profile.priorYearRevenueGrosze)),
});

const isNip = Schema.is(Nip);

const isFirstName = Schema.is(FirstName);

const isLastName = Schema.is(LastName);

const isIsoDate = Schema.is(IsoDate);

const isTaxOfficeCode = Schema.is(TaxOfficeCode);

const isContactEmail = Schema.is(ContactEmail);

const isContactPhone = Schema.is(ContactPhone);

const isAccidentRateBps = Schema.is(AccidentRateBps);

const isNonNegativeGrosze = Schema.is(NonNegativeGrosze);

const nipError = (digits: string): string => {
  if (digits === "") return "Podaj NIP.";

  return /^\d{10}$/u.test(digits)
    ? "Ten NIP ma błędną sumę kontrolną. Sprawdź cyfry."
    : "NIP ma 10 cyfr.";
};

interface ResolvedTaxpayerProfileDraft {
  readonly input: TaxpayerProfileInput | undefined;
  readonly errors: ReadonlyMap<TaxpayerProfileField, string>;
}

export const resolveTaxpayerProfileDraft = (
  draft: TaxpayerProfileDraft,
): ResolvedTaxpayerProfileDraft => {
  const errors = new Map<TaxpayerProfileField, string>();

  const nip = draft.nip.replace(/[\s-]+/gu, "");
  const firstName = draft.firstName.trim();
  const lastName = draft.lastName.trim();
  const email = draft.email.trim();
  const phone = draft.phone.trim();
  const typedMainCode = draft.mainPkdCode.trim();
  const mainPkdCode = Option.getOrNull(parsePkdCode(typedMainCode));
  const accidentRate = Option.getOrUndefined(parseDecimalToGrosze(draft.accidentPercent));

  const priorYearRevenue =
    draft.priorYearRevenue.trim() === ""
      ? undefined
      : Option.getOrUndefined(parseDecimalToGrosze(draft.priorYearRevenue));

  if (!isNip(nip)) errors.set("nip", nipError(nip));

  if (!isFirstName(firstName)) {
    errors.set("firstName", firstName === "" ? "Podaj imię." : "Imię mieści najwyżej 30 znaków.");
  }

  if (!isLastName(lastName)) {
    errors.set(
      "lastName",
      lastName === "" ? "Podaj nazwisko." : "Nazwisko mieści najwyżej 81 znaków.",
    );
  }

  if (!isIsoDate(draft.birthDate)) errors.set("birthDate", "Podaj datę urodzenia.");

  if (!isTaxOfficeCode(draft.taxOfficeCode)) {
    errors.set("taxOfficeCode", "Wybierz urząd skarbowy.");
  }

  if (email !== "" && !isContactEmail(email)) {
    errors.set("email", "Wpisz adres w postaci jan@example.com albo zostaw pole puste.");
  }

  if (phone !== "" && !isContactPhone(phone)) {
    errors.set("phone", "Numer telefonu mieści najwyżej 16 znaków.");
  }

  if (typedMainCode !== "" && mainPkdCode === null) {
    errors.set("mainPkdCode", "Wpisz główny kod PKD w postaci 62.01.Z albo zostaw pole puste.");
  } else if (mainPkdCode === null && draft.otherPkdCodes.length > 0) {
    errors.set("mainPkdCode", "Podaj główny kod PKD albo usuń pozostałe kody.");
  } else if (mainPkdCode !== null && draft.otherPkdCodes.includes(mainPkdCode)) {
    errors.set(
      "otherPkdCodes",
      `Kod ${mainPkdCode} jest głównym kodem PKD. Usuń go z pozostałych kodów.`,
    );
  }

  if (!isAccidentRateBps(accidentRate)) {
    errors.set("accidentPercent", "Wpisz stopę od 0,67 do 3,33%.");
  }

  const simplified = draft.healthCalcMethod === "simplified";

  if (simplified && !isNonNegativeGrosze(priorYearRevenue)) {
    errors.set("priorYearRevenue", "Podaj przychód z poprzedniego roku, na przykład 150000,00.");
  }

  if (
    errors.size > 0 ||
    !isNip(nip) ||
    !isFirstName(firstName) ||
    !isLastName(lastName) ||
    !isIsoDate(draft.birthDate) ||
    !isTaxOfficeCode(draft.taxOfficeCode) ||
    !isAccidentRateBps(accidentRate)
  ) {
    return { input: undefined, errors };
  }

  return {
    input: {
      nip,
      firstName,
      lastName,
      birthDate: draft.birthDate,
      taxOfficeCode: draft.taxOfficeCode,
      email: isContactEmail(email) ? email : null,
      phone: isContactPhone(phone) ? phone : null,
      isVatPayer: draft.isVatPayer,
      cashBasisPit: draft.cashBasisPit,
      settlementPeriod: draft.settlementPeriod,
      defaultRate: draft.defaultRate,
      accidentRateBps: accidentRate,
      healthCalcMethod: draft.healthCalcMethod,
      priorYearRevenueGrosze: isNonNegativeGrosze(priorYearRevenue) ? priorYearRevenue : null,
      mainPkdCode,
      otherPkdCodes: draft.otherPkdCodes,
    },
    errors,
  };
};
