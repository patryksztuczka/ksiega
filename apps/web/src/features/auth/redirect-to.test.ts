import { describe, expect, it } from "vite-plus/test";

import { safeRedirectTo, signInPath } from "./redirect-to.ts";

describe("safeRedirectTo", () => {
  it("keeps a same-origin path with its query and hash", () => {
    expect(safeRedirectTo("/ewidencja?rok=2026#top")).toBe("/ewidencja?rok=2026#top");
  });

  it("falls back to the ledger page when there is no target", () => {
    expect(safeRedirectTo(null)).toBe("/ewidencja");
    expect(safeRedirectTo(undefined)).toBe("/ewidencja");
    expect(safeRedirectTo("")).toBe("/ewidencja");
  });

  it("refuses targets that leave the app", () => {
    for (const target of [
      "https://evil.example/steal",
      "//evil.example/steal",
      "/\\evil.example",
      "javascript:alert(1)",
      "ewidencja",
    ]) {
      expect(safeRedirectTo(target)).toBe("/ewidencja");
    }
  });
});

describe("signInPath", () => {
  it("carries the page the user wanted", () => {
    expect(signInPath("/ewidencja?rok=2026")).toBe("/sign-in?redirectTo=%2Fewidencja%3Frok%3D2026");
  });

  it("marks an expired session", () => {
    expect(signInPath("/ewidencja", true)).toBe("/sign-in?redirectTo=%2Fewidencja&expired=1");
  });
});
