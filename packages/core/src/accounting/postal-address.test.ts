import { assert, describe, it } from "@effect/vitest";
import { PostalAddress } from "@ksiega/domain/accounting/postal-address";
import { Effect, Schema } from "effect";

const decodeAddress = Schema.decodeUnknownEffect(PostalAddress);

const address = (patch: Partial<typeof PostalAddress.Encoded> = {}) => ({
  countryCode: "PL",
  street: "ul. Prosta 12/3",
  postalCode: "00-950",
  city: "Warszawa",
  ...patch,
});

const refusal = (patch: Partial<typeof PostalAddress.Encoded>) =>
  decodeAddress(address(patch)).pipe(
    Effect.flip,
    Effect.map((error) => error.message),
  );

describe("PostalAddress", () => {
  it.effect("accepts a Polish address with a postal code written as 00-000", () =>
    Effect.gen(function* () {
      const decoded = yield* decodeAddress(address());

      assert.strictEqual(decoded.street, "ul. Prosta 12/3");
      assert.strictEqual(decoded.postalCode, "00-950");
      assert.strictEqual(decoded.city, "Warszawa");
    }),
  );

  it.effect("refuses a Polish postal code in any other form", () =>
    Effect.gen(function* () {
      for (const postalCode of ["00950", "00-95", "0-0950", "AB-123"]) {
        assert.include(
          yield* refusal({ postalCode }),
          "A Polish postal code is written as 00-000",
          postalCode,
        );
      }
    }),
  );

  it.effect("accepts a foreign postal code in the form its country uses", () =>
    Effect.gen(function* () {
      const german = yield* decodeAddress(address({ countryCode: "DE", postalCode: "10115" }));
      const british = yield* decodeAddress(address({ countryCode: "GB", postalCode: "SW1A 1AA" }));

      assert.strictEqual(german.postalCode, "10115");
      assert.strictEqual(british.postalCode, "SW1A 1AA");
    }),
  );

  it.effect("refuses an empty part and one that is too long", () =>
    Effect.gen(function* () {
      assert.include(yield* refusal({ street: "" }), "street");
      assert.include(yield* refusal({ street: "S".repeat(201) }), "street");
      assert.include(yield* refusal({ city: "" }), "city");
      assert.include(yield* refusal({ city: "C".repeat(101) }), "city");
      assert.include(
        yield* refusal({ countryCode: "DE", postalCode: "1".repeat(17) }),
        "postalCode",
      );
      assert.include(yield* refusal({ countryCode: "pl" }), "countryCode");
    }),
  );
});
