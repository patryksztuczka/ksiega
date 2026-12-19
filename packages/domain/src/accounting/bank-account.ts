import { Option, Schema } from "effect";

import { CurrencyCode } from "./money.ts";

const NRB_PATTERN = /^\d{26}$/;

const IBAN_PATTERN = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;

const LETTER_OFFSET = 55;

const ibanRemainder = (iban: string): number => {
  let remainder = 0;

  for (const character of `${iban.slice(4)}${iban.slice(0, 4)}`) {
    const code = character.codePointAt(0) ?? 0;
    const value = code >= 65 ? code - LETTER_OFFSET : Number(character);

    remainder = (remainder * (value > 9 ? 100 : 10) + value) % 97;
  }

  return remainder;
};

const isValidBankAccountNumber = (value: string): boolean => {
  const iban = NRB_PATTERN.test(value) ? `PL${value}` : value;

  return IBAN_PATTERN.test(iban) && ibanRemainder(iban) === 1;
};

export const BANK_ACCOUNT_NUMBER_PATTERN = /^(\d{26}|[A-Z]{2}\d{2}[A-Z0-9]{11,30})$/;

export const BankAccountNumber = Schema.String.check(
  Schema.isPattern(BANK_ACCOUNT_NUMBER_PATTERN),
  Schema.makeFilter(isValidBankAccountNumber, {
    message: "Invalid bank account number checksum",
  }),
).pipe(Schema.brand("BankAccountNumber"));

export type BankAccountNumber = typeof BankAccountNumber.Type;

const isBankAccountNumber = Schema.is(BankAccountNumber);

export const parseBankAccountNumber = (raw: string): Option.Option<BankAccountNumber> => {
  const compact = raw.replace(/\s+/gu, "").toUpperCase();

  return isBankAccountNumber(compact) ? Option.some(compact) : Option.none();
};

export const formatBankAccountNumber = (accountNumber: string): string => {
  const lead = NRB_PATTERN.test(accountNumber) ? 2 : 4;
  const groups = accountNumber.slice(lead).match(/.{1,4}/gu) ?? [];

  return [accountNumber.slice(0, lead), ...groups].join(" ");
};

export const SwiftCode = Schema.String.check(
  Schema.isPattern(/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/),
).pipe(Schema.brand("SwiftCode"));

export type SwiftCode = typeof SwiftCode.Type;

export const BankName = Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(100)).pipe(
  Schema.brand("BankName"),
);

export type BankName = typeof BankName.Type;

export class BankAccount extends Schema.Class<BankAccount, { readonly brand: unique symbol }>(
  "BankAccount",
)({
  currency: CurrencyCode,
  accountNumber: BankAccountNumber,
  swift: Schema.NullOr(SwiftCode),
  bankName: Schema.NullOr(BankName),
}) {}
