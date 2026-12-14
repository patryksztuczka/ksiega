import { assert, describe, it } from "@effect/vitest";
import { parsePkdCode } from "@ksiega/domain/accounting/taxpayer-profile";
import { Option } from "effect";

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
