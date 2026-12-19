import {
  BuyerName,
  BuyerTaxIdentifier,
  countryOfEuVatNumber,
  EU_VAT_PREFIXES,
  EuVatNumber,
  isEuMemberState,
} from "@ksiega/domain/accounting/buyer";
import type { SaveBuyerInput } from "@ksiega/domain/accounting/buyer";
import type { InvoiceBuyerDraft } from "@ksiega/domain/accounting/invoice";
import {
  City,
  CountryCode,
  POLISH_POSTAL_CODE_PATTERN,
  PostalAddress,
  PostalCode,
  Street,
} from "@ksiega/domain/accounting/postal-address";
import { CounterpartyTaxId } from "@ksiega/domain/accounting/revenue-entry";
import { ContactEmail, Nip } from "@ksiega/domain/accounting/taxpayer-profile";
import { Schema } from "effect";

export type BuyerDetails = Omit<SaveBuyerInput, "id">;

export type BuyerIdentifierKind = BuyerTaxIdentifier["_tag"];

export interface BuyerForm {
  readonly identifierKind: BuyerIdentifierKind;
  readonly identifier: string;
  readonly name: string;
  readonly countryCode: string;
  readonly street: string;
  readonly postalCode: string;
  readonly city: string;
  readonly email: string;
}

export type BuyerFormField =
  | "identifier"
  | "name"
  | "countryCode"
  | "street"
  | "postalCode"
  | "city"
  | "email";

const POLAND = "PL";

export const emptyBuyerForm: BuyerForm = {
  identifierKind: "PolishNip",
  identifier: "",
  name: "",
  countryCode: POLAND,
  street: "",
  postalCode: "",
  city: "",
  email: "",
};

const isNip = Schema.is(Nip);

const isEuVatNumber = Schema.is(EuVatNumber);

const isCounterpartyTaxId = Schema.is(CounterpartyTaxId);

const isBuyerName = Schema.is(BuyerName);

const isCountryCode = Schema.is(CountryCode);

const isStreet = Schema.is(Street);

const isPostalCode = Schema.is(PostalCode);

const isCity = Schema.is(City);

const isContactEmail = Schema.is(ContactEmail);

const identifierTextOf = (taxIdentifier: BuyerTaxIdentifier | null): string =>
  taxIdentifier === null
    ? ""
    : BuyerTaxIdentifier.match(taxIdentifier, {
        PolishNip: ({ nip }) => nip,
        EuVat: ({ number }) => number,
        Foreign: ({ value }) => value,
        None: () => "",
      });

export const formOfBuyer = ({
  name,
  taxIdentifier,
  address,
  email,
}: InvoiceBuyerDraft): BuyerForm => ({
  identifierKind: taxIdentifier?._tag ?? emptyBuyerForm.identifierKind,
  identifier: identifierTextOf(taxIdentifier),
  name: name ?? "",
  countryCode: address?.countryCode ?? POLAND,
  street: address?.street ?? "",
  postalCode: address?.postalCode ?? "",
  city: address?.city ?? "",
  email: email ?? "",
});

const compactNip = (typed: string): string => typed.replace(/[\s-]+/gu, "");

const compactVatNumber = (typed: string): string => typed.replace(/[\s.-]+/gu, "").toUpperCase();

export const tidyBuyerPostalCode = ({ countryCode, postalCode }: BuyerForm): string => {
  const compact = postalCode.trim();

  return countryCode === POLAND && /^\d{5}$/u.test(compact)
    ? `${compact.slice(0, 2)}-${compact.slice(2)}`
    : compact;
};

const countryOfVatNumberTyped = (typed: string): string | undefined => {
  const number = compactVatNumber(typed);

  if (!isEuVatNumber(number)) return undefined;

  const country = countryOfEuVatNumber(number);

  return isEuMemberState(country) ? country : undefined;
};

export const buyerIdentifierEntry = (form: BuyerForm, identifier: string): BuyerForm => ({
  ...form,
  identifier,
  countryCode:
    form.identifierKind === "EuVat"
      ? (countryOfVatNumberTyped(identifier) ?? form.countryCode)
      : form.countryCode,
});

export const buyerIdentifierKindChange = (
  form: BuyerForm,
  identifierKind: BuyerIdentifierKind,
): BuyerForm => ({
  ...form,
  identifierKind,
  identifier: "",
  countryCode: identifierKind === "PolishNip" ? POLAND : form.countryCode,
});

const nipError = (digits: string): string => {
  if (digits === "") return "Podaj NIP nabywcy.";

  return /^\d{10}$/u.test(digits)
    ? "Ten NIP ma błędną sumę kontrolną. Sprawdź cyfry."
    : "NIP ma 10 cyfr.";
};

const GREECE = "GR";

const euVatNumberError = (number: string): string => {
  const prefix = /^[A-Z]{2}/u.exec(number)?.[0];

  if (prefix === undefined) {
    return "Numer VAT UE zaczyna się od dwóch liter kraju, na przykład DE123456789.";
  }

  if (prefix === GREECE) {
    return "Grecki numer VAT UE zaczyna się od liter EL, na przykład EL123456789.";
  }

  return EU_VAT_PREFIXES.includes(prefix)
    ? "Po literach kraju numer VAT UE ma od 2 do 12 znaków, na przykład DE123456789."
    : `Litery ${prefix} nie oznaczają kraju Unii. Dla firmy spoza Unii wybierz „Inny numer”.`;
};

interface ResolvedIdentifier {
  readonly taxIdentifier: BuyerTaxIdentifier | undefined;
  readonly error: string | undefined;
}

const accepted = (taxIdentifier: BuyerTaxIdentifier): ResolvedIdentifier => ({
  taxIdentifier,
  error: undefined,
});

const refused = (error: string): ResolvedIdentifier => ({ taxIdentifier: undefined, error });

const IDENTIFIER_READERS = {
  PolishNip: (typed) => {
    const nip = compactNip(typed);

    return isNip(nip)
      ? accepted(BuyerTaxIdentifier.cases.PolishNip.make({ nip }))
      : refused(nipError(nip));
  },
  EuVat: (typed) => {
    const number = compactVatNumber(typed);

    if (number === "") return refused("Podaj numer VAT UE nabywcy.");

    if (!isEuVatNumber(number)) return refused(euVatNumberError(number));

    return countryOfEuVatNumber(number) === POLAND
      ? refused("Dla polskiej firmy wybierz NIP.")
      : accepted(BuyerTaxIdentifier.cases.EuVat.make({ number }));
  },
  Foreign: (typed) => {
    const value = typed.trim();

    if (value === "") return refused("Podaj numer podatkowy nabywcy albo wybierz „Bez numeru”.");

    return isCounterpartyTaxId(value)
      ? accepted(BuyerTaxIdentifier.cases.Foreign.make({ value }))
      : refused("Numer mieści najwyżej 50 znaków.");
  },
  None: () => accepted(BuyerTaxIdentifier.cases.None.make({})),
} satisfies Record<BuyerIdentifierKind, (typed: string) => ResolvedIdentifier>;

interface ResolvedBuyerForm {
  readonly buyer: BuyerDetails | undefined;
  readonly errors: ReadonlyMap<BuyerFormField, string>;
}

export const resolveBuyerForm = (form: BuyerForm): ResolvedBuyerForm => {
  const errors = new Map<BuyerFormField, string>();

  const { taxIdentifier, error: identifierError } = IDENTIFIER_READERS[form.identifierKind](
    form.identifier,
  );

  const name = form.name.trim();
  const { countryCode } = form;
  const street = form.street.trim();
  const postalCode = tidyBuyerPostalCode(form);
  const city = form.city.trim();
  const email = form.email.trim();

  const postalCodeFits =
    isPostalCode(postalCode) &&
    (countryCode !== POLAND || POLISH_POSTAL_CODE_PATTERN.test(postalCode));

  if (identifierError !== undefined) errors.set("identifier", identifierError);

  if (!isBuyerName(name)) {
    errors.set("name", name === "" ? "Podaj nazwę nabywcy." : "Nazwa mieści najwyżej 512 znaków.");
  }

  if (!isCountryCode(countryCode)) errors.set("countryCode", "Wybierz kraj.");

  if (!isStreet(street)) {
    errors.set(
      "street",
      street === "" ? "Podaj ulicę i numer." : "Ulica i numer mieszczą najwyżej 200 znaków.",
    );
  }

  if (!postalCodeFits) {
    errors.set(
      "postalCode",
      postalCode === ""
        ? "Podaj kod pocztowy."
        : countryCode === POLAND
          ? "Wpisz kod pocztowy w postaci 00-950."
          : "Kod pocztowy mieści najwyżej 16 znaków.",
    );
  }

  if (!isCity(city)) {
    errors.set(
      "city",
      city === "" ? "Podaj miejscowość." : "Miejscowość mieści najwyżej 100 znaków.",
    );
  }

  if (email !== "" && !isContactEmail(email)) {
    errors.set("email", "Wpisz adres w postaci jan@example.com albo zostaw pole puste.");
  }

  if (
    errors.size > 0 ||
    taxIdentifier === undefined ||
    !isBuyerName(name) ||
    !isCountryCode(countryCode) ||
    !isStreet(street) ||
    !isPostalCode(postalCode) ||
    !isCity(city)
  ) {
    return { buyer: undefined, errors };
  }

  return {
    buyer: {
      name,
      taxIdentifier,
      address: new PostalAddress({ countryCode, street, postalCode, city }),
      email: isContactEmail(email) ? email : null,
    },
    errors,
  };
};
