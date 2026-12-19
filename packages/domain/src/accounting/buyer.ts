import { Schema } from "effect";

import { IsoDate } from "./money.ts";
import { PostalAddress } from "./postal-address.ts";
import { CounterpartyTaxId } from "./revenue-entry.ts";
import { ContactEmail, Nip } from "./taxpayer-profile.ts";

export const BuyerId = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("BuyerId"));

export type BuyerId = typeof BuyerId.Type;

export const BuyerName = Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(512)).pipe(
  Schema.brand("BuyerName"),
);

export type BuyerName = typeof BuyerName.Type;

export const EU_VAT_PREFIXES: ReadonlyArray<string> = [
  "AT",
  "BE",
  "BG",
  "CY",
  "CZ",
  "DE",
  "DK",
  "EE",
  "EL",
  "ES",
  "FI",
  "FR",
  "HR",
  "HU",
  "IE",
  "IT",
  "LT",
  "LU",
  "LV",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SE",
  "SI",
  "SK",
  "XI",
];

const GREEK_VAT_PREFIX = "EL";

const NORTHERN_IRELAND_VAT_PREFIX = "XI";

const countryOfEuVatPrefix = (prefix: string): string =>
  prefix === GREEK_VAT_PREFIX ? "GR" : prefix;

const EU_MEMBER_STATES: ReadonlySet<string> = new Set(
  EU_VAT_PREFIXES.flatMap((prefix) =>
    prefix === NORTHERN_IRELAND_VAT_PREFIX ? [] : [countryOfEuVatPrefix(prefix)],
  ),
);

export const EuVatNumber = Schema.String.check(
  Schema.isPattern(new RegExp(`^(?:${EU_VAT_PREFIXES.join("|")})[0-9A-Z+*]{2,12}$`)),
).pipe(Schema.brand("EuVatNumber"));

export type EuVatNumber = typeof EuVatNumber.Type;

export const BuyerTaxIdentifier = Schema.TaggedUnion({
  PolishNip: { nip: Nip },
  EuVat: { number: EuVatNumber },
  Foreign: { value: CounterpartyTaxId },
  None: {},
});

export type BuyerTaxIdentifier = typeof BuyerTaxIdentifier.Type;

export const BuyerFields = {
  name: BuyerName,
  taxIdentifier: BuyerTaxIdentifier,
  address: PostalAddress,
  email: Schema.NullOr(ContactEmail),
} as const;

export class Buyer extends Schema.Class<Buyer, { readonly brand: unique symbol }>("Buyer")({
  id: BuyerId,
  ...BuyerFields,
  updatedAt: Schema.DateTimeUtcFromString,
}) {}

export const SaveBuyerInput = Schema.Struct({ id: BuyerId, ...BuyerFields });

export type SaveBuyerInput = typeof SaveBuyerInput.Type;

export const BuyerListing = Schema.Struct({
  buyer: Buyer,
  invoiceCount: Schema.Int,
  lastInvoiceDate: Schema.NullOr(IsoDate),
});

export type BuyerListing = typeof BuyerListing.Type;

export const isEuMemberState = (countryCode: string): boolean => EU_MEMBER_STATES.has(countryCode);

export const countryOfEuVatNumber = (number: EuVatNumber): string =>
  countryOfEuVatPrefix(number.slice(0, 2));
