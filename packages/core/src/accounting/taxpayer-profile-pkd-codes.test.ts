import { assert, describe, it } from "@effect/vitest";
import {
  MAX_OTHER_PKD_CODES,
  parsePkdCode,
  TaxpayerProfileInput,
} from "@ksiega/domain/accounting/taxpayer-profile";
import { Effect, Option, Schema } from "effect";

const decodeProfile = Schema.decodeUnknownEffect(TaxpayerProfileInput);

const profileWith = (mainPkdCode: string | null, otherPkdCodes: ReadonlyArray<string>) => ({
  nip: "5261040828",
  firstName: "Jan",
  lastName: "Kowalski",
  birthDate: "1990-05-15",
  taxOfficeCode: "1435",
  email: null,
  phone: null,
  isVatPayer: true,
  cashBasisPit: false,
  settlementPeriod: "monthly",
  defaultRate: "12",
  accidentRateBps: 167,
  healthCalcMethod: "progressive",
  priorYearRevenueGrosze: null,
  mainPkdCode,
  otherPkdCodes,
  businessName: null,
  businessAddress: null,
  bankAccounts: [],
  vatExemptionBasis: "art113_1",
});

const distinctPkdCodes = (count: number): ReadonlyArray<string> =>
  Array.from(
    { length: count },
    (_, index) => `${String(10 + Math.floor(index / 10))}.0${String(index % 10)}.Z`,
  );

const refusal = (mainPkdCode: string | null, otherPkdCodes: ReadonlyArray<string>) =>
  decodeProfile(profileWith(mainPkdCode, otherPkdCodes)).pipe(
    Effect.flip,
    Effect.map((error) => error.message),
  );

describe("parsePkdCode", () => {
  it("keeps a code already written with dots", () => {
    assert.deepStrictEqual(parsePkdCode("62.01.Z"), Option.some("62.01.Z"));
  });

  it("adds the dots and the capital letter to a code typed without them", () => {
    assert.deepStrictEqual(parsePkdCode("6201z"), Option.some("62.01.Z"));
    assert.deepStrictEqual(parsePkdCode("  62.01z "), Option.some("62.01.Z"));
  });

  it("refuses text that is not a PKD code", () => {
    for (const raw of ["", "62.01", "62.1.Z", "62.01.ZZ", "6201", "AB.CD.E", "62,01,Z"]) {
      assert.isTrue(Option.isNone(parsePkdCode(raw)), raw);
    }
  });
});

describe("TaxpayerProfileInput PKD codes", () => {
  it.effect("accepts a main code with other distinct codes", () =>
    Effect.gen(function* () {
      const profile = yield* decodeProfile(profileWith("62.01.Z", ["62.02.Z", "63.11.Z"]));

      assert.strictEqual(profile.mainPkdCode, "62.01.Z");
      assert.deepStrictEqual<ReadonlyArray<string>>(profile.otherPkdCodes, ["62.02.Z", "63.11.Z"]);
    }),
  );

  it.effect("accepts a profile with no PKD codes at all", () =>
    Effect.gen(function* () {
      const profile = yield* decodeProfile(profileWith(null, []));

      assert.strictEqual(profile.mainPkdCode, null);
      assert.deepStrictEqual(profile.otherPkdCodes, []);
    }),
  );

  it.effect("accepts the largest allowed list of other codes", () =>
    Effect.gen(function* () {
      const profile = yield* decodeProfile(
        profileWith("62.01.Z", distinctPkdCodes(MAX_OTHER_PKD_CODES)),
      );

      assert.strictEqual(profile.otherPkdCodes.length, MAX_OTHER_PKD_CODES);
    }),
  );

  it.effect("refuses a code that is not normalised", () =>
    Effect.gen(function* () {
      assert.include(yield* refusal("6201Z", []), "mainPkdCode");
      assert.include(yield* refusal("62.01.Z", ["62.02.z"]), "otherPkdCodes");
    }),
  );

  it.effect("refuses a repeated other code", () =>
    Effect.gen(function* () {
      assert.include(
        yield* refusal("62.01.Z", ["62.02.Z", "62.02.Z"]),
        "The other PKD codes must not repeat",
      );
    }),
  );

  it.effect("refuses the main code listed among the other codes", () =>
    Effect.gen(function* () {
      assert.include(
        yield* refusal("62.01.Z", ["62.02.Z", "62.01.Z"]),
        "The main PKD code must not be listed among the other PKD codes",
      );
    }),
  );

  it.effect("refuses other codes without a main code", () =>
    Effect.gen(function* () {
      assert.include(yield* refusal(null, ["62.02.Z"]), "Other PKD codes need a main PKD code");
    }),
  );

  it.effect("refuses more other codes than the limit", () =>
    Effect.gen(function* () {
      assert.include(
        yield* refusal("62.01.Z", distinctPkdCodes(MAX_OTHER_PKD_CODES + 1)),
        "at most 100 other PKD codes",
      );
    }),
  );
});
