import { Schema } from "effect";

export const CountryCode = Schema.Trimmed.check(Schema.isPattern(/^[A-Z]{2}$/)).pipe(
  Schema.brand("CountryCode"),
);

export type CountryCode = typeof CountryCode.Type;

export const Street = Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(200)).pipe(
  Schema.brand("Street"),
);

export type Street = typeof Street.Type;

export const PostalCode = Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(16)).pipe(
  Schema.brand("PostalCode"),
);

export type PostalCode = typeof PostalCode.Type;

export const City = Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(100)).pipe(
  Schema.brand("City"),
);

export type City = typeof City.Type;

export const POLISH_POSTAL_CODE_PATTERN = /^\d{2}-\d{3}$/;

const polishPostalCodeHasFiveDigits = Schema.makeFilter(
  ({ countryCode, postalCode }: { readonly countryCode: string; readonly postalCode: string }) =>
    countryCode !== "PL" || POLISH_POSTAL_CODE_PATTERN.test(postalCode),
  { message: "A Polish postal code is written as 00-000" },
);

export class PostalAddress extends Schema.Class<PostalAddress, { readonly brand: unique symbol }>(
  "PostalAddress",
)(
  Schema.Struct({
    countryCode: CountryCode,
    street: Street,
    postalCode: PostalCode,
    city: City,
  }).check(polishPostalCodeHasFiveDigits),
) {}
