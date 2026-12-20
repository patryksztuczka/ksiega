import { describe, expect, it } from "vite-plus/test";

import { accountNameOf, initialsOf } from "./account-name.ts";

describe("accountNameOf", () => {
  it("is the name of a User who has one", () => {
    expect(accountNameOf({ name: "Ana Kowalska", email: "ana@example.com" })).toBe("Ana Kowalska");
  });

  it("is the email of a User who signed in with a code and never gave a name", () => {
    expect(accountNameOf({ name: "", email: "ana@example.com" })).toBe("ana@example.com");
    expect(accountNameOf({ name: "  ", email: "ana@example.com" })).toBe("ana@example.com");
  });
});

describe("initialsOf", () => {
  it("takes the first letters of the first two words", () => {
    expect(initialsOf("Ana Maria Kowalska")).toBe("AM");
  });

  it("takes the first letter of an email", () => {
    expect(initialsOf("ana@example.com")).toBe("A");
  });
});
