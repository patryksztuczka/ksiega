import { assert, describe, it } from "@effect/vitest";
import {
  MAX_BANK_ACCOUNTS,
  TaxpayerProfileInput,
  VatExemptionBasis,
} from "@ksiega/domain/accounting/taxpayer-profile";
import { Effect, Schema } from "effect";

const decodeProfile = Schema.decodeUnknownEffect(TaxpayerProfileInput);

const ACCOUNT_NUMBER = "61109010140000071219812874";

const CURRENCIES = ["PLN", "EUR", "USD", "GBP", "CHF", "CZK", "SEK", "NOK", "DKK", "HUF", "JPY"];

const accountIn = (currency: string) => ({
  currency,
  accountNumber: ACCOUNT_NUMBER,
  swift: null,
  bankName: null,
});

const profileWith = (patch: Partial<typeof TaxpayerProfileInput.Encoded> = {}) => ({
  nip: "5261040828",
  firstName: "Jan",
  lastName: "Kowalski",
  birthDate: "1990-05-15",
  taxOfficeCode: "1435",
  email: null,
  phone: null,
  isVatPayer: false,
  cashBasisPit: false,
  settlementPeriod: "monthly",
  defaultRate: "12",
  accidentRateBps: 167,
  healthCalcMethod: "progressive",
  priorYearRevenueGrosze: null,
  mainPkdCode: null,
  otherPkdCodes: [],
  businessName: null,
  businessAddress: null,
  bankAccounts: [],
  vatExemptionBasis: "art113_1",
  ...patch,
});

const refusal = (patch: Partial<typeof TaxpayerProfileInput.Encoded>) =>
  decodeProfile(profileWith(patch)).pipe(
    Effect.flip,
    Effect.map((error) => error.message),
  );

describe("TaxpayerProfileInput seller details", () => {
  it.effect("accepts a profile with no seller details", () =>
    Effect.gen(function* () {
      const profile = yield* decodeProfile(profileWith());

      assert.strictEqual(profile.businessName, null);
      assert.strictEqual(profile.businessAddress, null);
      assert.deepStrictEqual(profile.bankAccounts, []);
      assert.strictEqual(profile.vatExemptionBasis, "art113_1");
    }),
  );

  it.effect("accepts a business name, an address, one account per currency and a basis", () =>
    Effect.gen(function* () {
      const profile = yield* decodeProfile(
        profileWith({
          businessName: "Jan Kowalski Software",
          businessAddress: {
            countryCode: "PL",
            street: "ul. Prosta 12/3",
            postalCode: "00-950",
            city: "Warszawa",
          },
          bankAccounts: [accountIn("PLN"), accountIn("EUR")],
          vatExemptionBasis: "art113_9",
        }),
      );

      assert.strictEqual(profile.businessName, "Jan Kowalski Software");
      assert.strictEqual(profile.businessAddress?.postalCode, "00-950");
      assert.deepStrictEqual(
        profile.bankAccounts.map((account) => account.currency),
        ["PLN", "EUR"],
      );
      assert.strictEqual(profile.vatExemptionBasis, "art113_9");
    }),
  );

  it.effect("accepts the largest allowed number of bank accounts", () =>
    Effect.gen(function* () {
      const profile = yield* decodeProfile(
        profileWith({ bankAccounts: CURRENCIES.slice(0, MAX_BANK_ACCOUNTS).map(accountIn) }),
      );

      assert.strictEqual(profile.bankAccounts.length, MAX_BANK_ACCOUNTS);
    }),
  );

  it.effect("refuses more bank accounts than the limit", () =>
    Effect.gen(function* () {
      assert.include(
        yield* refusal({ bankAccounts: CURRENCIES.slice(0, MAX_BANK_ACCOUNTS + 1).map(accountIn) }),
        "at most 10 bank accounts",
      );
    }),
  );

  it.effect("refuses two bank accounts in one currency", () =>
    Effect.gen(function* () {
      assert.include(
        yield* refusal({ bankAccounts: [accountIn("PLN"), accountIn("EUR"), accountIn("PLN")] }),
        "one bank account per currency",
      );
    }),
  );

  it.effect("refuses an empty business name and one over 256 characters", () =>
    Effect.gen(function* () {
      assert.include(yield* refusal({ businessName: "" }), "businessName");
      assert.include(yield* refusal({ businessName: "N".repeat(257) }), "businessName");
    }),
  );

  it.effect("refuses an address with a Polish postal code in the wrong form", () =>
    Effect.gen(function* () {
      assert.include(
        yield* refusal({
          businessAddress: {
            countryCode: "PL",
            street: "ul. Prosta 12/3",
            postalCode: "00950",
            city: "Warszawa",
          },
        }),
        "A Polish postal code is written as 00-000",
      );
    }),
  );

  it.effect("refuses a VAT exemption basis outside art. 113 ust. 1 and ust. 9", () =>
    Effect.gen(function* () {
      const decodeBasis = Schema.decodeUnknownEffect(VatExemptionBasis);

      assert.strictEqual(yield* decodeBasis("art113_9"), "art113_9");
      assert.include((yield* decodeBasis("art43").pipe(Effect.flip)).message, "art113_1");
    }),
  );
});
