import {
  BANK_ACCOUNT_NUMBER_PATTERN,
  BankAccount,
  BankName,
  formatBankAccountNumber,
  parseBankAccountNumber,
  SwiftCode,
} from "@ksiega/domain/accounting/bank-account";
import {
  CurrencyCode,
  formatGroszeDecimal,
  IsoDate,
  NonNegativeGrosze,
  parseDecimalToGrosze,
} from "@ksiega/domain/accounting/money";
import type { LumpSumRate } from "@ksiega/domain/accounting/money";
import {
  City,
  CountryCode,
  POLISH_POSTAL_CODE_PATTERN,
  PostalAddress,
  Street,
} from "@ksiega/domain/accounting/postal-address";
import type { PostalCode } from "@ksiega/domain/accounting/postal-address";
import { TaxOfficeCode } from "@ksiega/domain/accounting/tax-offices";
import {
  AccidentRateBps,
  BusinessName,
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
  VatExemptionBasis,
} from "@ksiega/domain/accounting/taxpayer-profile";
import { Option, Schema } from "effect";

export interface BankAccountDraft {
  readonly id: number;
  readonly currency: CurrencyCode;
  readonly accountNumber: string;
  readonly swift: string;
  readonly bankName: string;
}

export type BankAccountField = "accountNumber" | "swift" | "bankName";

export interface BankAccountError {
  readonly id: number;
  readonly field: BankAccountField;
  readonly message: string;
}

export const BANK_ACCOUNT_CURRENCIES: ReadonlyArray<CurrencyCode> = [
  "PLN",
  "EUR",
  "USD",
  "GBP",
  "CHF",
  "CZK",
  "SEK",
  "NOK",
  "DKK",
].map((currency) => CurrencyCode.make(currency));

export const freeBankAccountCurrencies = (
  accounts: ReadonlyArray<BankAccountDraft>,
): ReadonlyArray<CurrencyCode> =>
  BANK_ACCOUNT_CURRENCIES.filter(
    (currency) => !accounts.some((account) => account.currency === currency),
  );

export const addBankAccountDraft = (
  accounts: ReadonlyArray<BankAccountDraft>,
): ReadonlyArray<BankAccountDraft> => {
  const [currency] = freeBankAccountCurrencies(accounts);

  if (currency === undefined) return accounts;

  return [
    ...accounts,
    {
      id: Math.max(-1, ...accounts.map((account) => account.id)) + 1,
      currency,
      accountNumber: "",
      swift: "",
      bankName: "",
    },
  ];
};

export const tidyBankAccountNumber = (typed: string): string =>
  Option.match(parseBankAccountNumber(typed), {
    onNone: () => typed,
    onSome: formatBankAccountNumber,
  });

export const tidySwiftCode = (typed: string): string => typed.replace(/\s+/gu, "").toUpperCase();

export const tidyPostalCode = (typed: string): string => {
  const compact = typed.trim();

  return /^\d{5}$/u.test(compact) ? `${compact.slice(0, 2)}-${compact.slice(2)}` : compact;
};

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
  readonly businessName: string;
  readonly businessStreet: string;
  readonly businessPostalCode: string;
  readonly businessCity: string;
  readonly bankAccounts: ReadonlyArray<BankAccountDraft>;
  readonly settlementPeriod: SettlementPeriod;
  readonly defaultRate: LumpSumRate;
  readonly isVatPayer: boolean;
  readonly vatExemptionBasis: VatExemptionBasis;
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
  | "businessName"
  | "businessStreet"
  | "businessPostalCode"
  | "businessCity"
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
  businessName: profile?.businessName ?? "",
  businessStreet: profile?.businessAddress?.street ?? "",
  businessPostalCode: profile?.businessAddress?.postalCode ?? "",
  businessCity: profile?.businessAddress?.city ?? "",
  bankAccounts: (profile?.bankAccounts ?? []).map((account, id) => ({
    id,
    currency: account.currency,
    accountNumber: formatBankAccountNumber(account.accountNumber),
    swift: account.swift ?? "",
    bankName: account.bankName ?? "",
  })),
  settlementPeriod: profile?.settlementPeriod ?? "monthly",
  defaultRate: profile?.defaultRate ?? "12",
  isVatPayer: profile?.isVatPayer ?? true,
  vatExemptionBasis: profile?.vatExemptionBasis ?? "art113_1",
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

const isBusinessName = Schema.is(BusinessName);

const isStreet = Schema.is(Street);

const isCity = Schema.is(City);

const isSwiftCode = Schema.is(SwiftCode);

const isBankName = Schema.is(BankName);

const POLAND = CountryCode.make("PL");

const isPolishPostalCode = (value: string): value is PostalCode =>
  POLISH_POSTAL_CODE_PATTERN.test(value);

const bankAccountNumberError = (compact: string): string => {
  if (compact === "") return "Podaj numer rachunku albo usuń ten rachunek.";

  return BANK_ACCOUNT_NUMBER_PATTERN.test(compact)
    ? "Ten numer rachunku ma błędną sumę kontrolną. Sprawdź cyfry."
    : "Numer rachunku ma 26 cyfr. IBAN zaczyna się od kodu kraju, na przykład PL.";
};

interface ResolvedBankAccounts {
  readonly accounts: ReadonlyArray<BankAccount>;
  readonly errors: ReadonlyArray<BankAccountError>;
}

const resolveBankAccounts = (drafts: ReadonlyArray<BankAccountDraft>): ResolvedBankAccounts => {
  const accounts: Array<BankAccount> = [];
  const errors: Array<BankAccountError> = [];

  for (const { id, currency, ...typed } of drafts) {
    const compactNumber = typed.accountNumber.replace(/\s+/gu, "").toUpperCase();
    const accountNumber = Option.getOrUndefined(parseBankAccountNumber(compactNumber));
    const swift = tidySwiftCode(typed.swift);
    const bankName = typed.bankName.trim();

    if (accountNumber === undefined) {
      errors.push({ id, field: "accountNumber", message: bankAccountNumberError(compactNumber) });
    }

    if (swift !== "" && !isSwiftCode(swift)) {
      errors.push({
        id,
        field: "swift",
        message: "Kod SWIFT ma 8 albo 11 znaków, na przykład WBKPPLPP. Możesz zostawić pole puste.",
      });
    }

    if (bankName !== "" && !isBankName(bankName)) {
      errors.push({ id, field: "bankName", message: "Nazwa banku mieści najwyżej 100 znaków." });
    }

    if (accountNumber !== undefined) {
      accounts.push(
        new BankAccount({
          currency,
          accountNumber,
          swift: isSwiftCode(swift) ? swift : null,
          bankName: isBankName(bankName) ? bankName : null,
        }),
      );
    }
  }

  return { accounts, errors };
};

const nipError = (digits: string): string => {
  if (digits === "") return "Podaj NIP.";

  return /^\d{10}$/u.test(digits)
    ? "Ten NIP ma błędną sumę kontrolną. Sprawdź cyfry."
    : "NIP ma 10 cyfr.";
};

interface ResolvedTaxpayerProfileDraft {
  readonly input: TaxpayerProfileInput | undefined;
  readonly errors: ReadonlyMap<TaxpayerProfileField, string>;
  readonly bankAccountErrors: ReadonlyArray<BankAccountError>;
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
  const businessName = draft.businessName.trim();
  const street = draft.businessStreet.trim();
  const postalCode = tidyPostalCode(draft.businessPostalCode);
  const city = draft.businessCity.trim();
  const hasAddress = street !== "" || postalCode !== "" || city !== "";
  const bankAccounts = resolveBankAccounts(draft.bankAccounts);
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

  if (businessName !== "" && !isBusinessName(businessName)) {
    errors.set("businessName", "Nazwa firmy mieści najwyżej 256 znaków.");
  }

  if (hasAddress && !isStreet(street)) {
    errors.set(
      "businessStreet",
      street === ""
        ? "Podaj ulicę i numer albo wyczyść cały adres."
        : "Ulica i numer mieszczą najwyżej 200 znaków.",
    );
  }

  if (hasAddress && !isPolishPostalCode(postalCode)) {
    errors.set(
      "businessPostalCode",
      postalCode === ""
        ? "Podaj kod pocztowy albo wyczyść cały adres."
        : "Wpisz kod pocztowy w postaci 00-950.",
    );
  }

  if (hasAddress && !isCity(city)) {
    errors.set(
      "businessCity",
      city === ""
        ? "Podaj miejscowość albo wyczyść cały adres."
        : "Miejscowość mieści najwyżej 100 znaków.",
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
    bankAccounts.errors.length > 0 ||
    !isNip(nip) ||
    !isFirstName(firstName) ||
    !isLastName(lastName) ||
    !isIsoDate(draft.birthDate) ||
    !isTaxOfficeCode(draft.taxOfficeCode) ||
    !isAccidentRateBps(accidentRate)
  ) {
    return { input: undefined, errors, bankAccountErrors: bankAccounts.errors };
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
      businessName: isBusinessName(businessName) ? businessName : null,
      businessAddress:
        isStreet(street) && isPolishPostalCode(postalCode) && isCity(city)
          ? new PostalAddress({ countryCode: POLAND, street, postalCode, city })
          : null,
      bankAccounts: bankAccounts.accounts,
      vatExemptionBasis: draft.vatExemptionBasis,
    },
    errors,
    bankAccountErrors: bankAccounts.errors,
  };
};
