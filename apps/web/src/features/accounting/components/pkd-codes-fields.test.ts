import { MAX_OTHER_PKD_CODES, PkdCode } from "@ksiega/domain/accounting/taxpayer-profile";
import { describe, expect, it } from "vite-plus/test";

import { enterOtherPkdCodes } from "./pkd-codes-fields.ts";

const codes = (...values: ReadonlyArray<string>) => values.map((value) => PkdCode.make(value));

describe("enterOtherPkdCodes", () => {
  it("adds a typed code in its normal form", () => {
    expect(enterOtherPkdCodes(codes("62.02.Z"), null, "6311z")).toEqual({
      codes: ["62.02.Z", "63.11.Z"],
      draft: "",
      error: undefined,
    });
  });

  it("adds every code from a list separated by commas, spaces and new lines", () => {
    expect(enterOtherPkdCodes([], null, "62.02.Z, 6311Z 58.29.z\n62.09.Z;63.12.Z").codes).toEqual([
      "62.02.Z",
      "63.11.Z",
      "58.29.Z",
      "62.09.Z",
      "63.12.Z",
    ]);
  });

  it("skips a code that is already on the list", () => {
    expect(enterOtherPkdCodes(codes("62.02.Z"), null, "6202Z 62.02.Z")).toEqual({
      codes: ["62.02.Z"],
      draft: "",
      error: undefined,
    });
  });

  it("keeps what is not a PKD code in the draft and names it", () => {
    expect(enterOtherPkdCodes([], null, "62.02.Z, 62.1.Z")).toEqual({
      codes: ["62.02.Z"],
      draft: "62.1.Z",
      error: "„62.1.Z” nie jest kodem PKD. Wpisz kod w postaci 62.01.Z.",
    });

    expect(enterOtherPkdCodes([], null, "abc 6201").error).toBe(
      "To nie są kody PKD: abc, 6201. Wpisz każdy kod w postaci 62.01.Z.",
    );
  });

  it("refuses the main code", () => {
    expect(enterOtherPkdCodes([], PkdCode.make("62.01.Z"), "6201Z, 62.02.Z")).toEqual({
      codes: ["62.02.Z"],
      draft: "",
      error: "Kod 62.01.Z jest już głównym kodem PKD.",
    });
  });

  it("stops at the limit of other codes", () => {
    const full = Array.from({ length: MAX_OTHER_PKD_CODES }, (_, index) =>
      PkdCode.make(`${String(10 + Math.floor(index / 10))}.0${String(index % 10)}.Z`),
    );

    const entry = enterOtherPkdCodes(full, null, "99.00.Z");

    expect(entry.codes).toHaveLength(MAX_OTHER_PKD_CODES);
    expect(entry.error).toBe("Lista mieści najwyżej 100 pozostałych kodów PKD.");
  });
});
