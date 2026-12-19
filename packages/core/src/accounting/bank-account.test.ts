import { assert, describe, it } from "@effect/vitest";
import {
  BankAccount,
  formatBankAccountNumber,
  parseBankAccountNumber,
} from "@ksiega/domain/accounting/bank-account";
import { Effect, Option, Schema } from "effect";

const decodeAccount = Schema.decodeUnknownEffect(BankAccount);

const account = (patch: Partial<typeof BankAccount.Encoded> = {}) => ({
  currency: "PLN",
  accountNumber: "61109010140000071219812874",
  swift: null,
  bankName: null,
  ...patch,
});

const refusal = (patch: Partial<typeof BankAccount.Encoded>) =>
  decodeAccount(account(patch)).pipe(
    Effect.flip,
    Effect.map((error) => error.message),
  );

describe("parseBankAccountNumber", () => {
  it("reads a Polish account number typed in groups", () => {
    assert.deepStrictEqual(
      parseBankAccountNumber(" 61 1090 1014 0000 0712 1981 2874 "),
      Option.some("61109010140000071219812874"),
    );
  });

  it("reads an IBAN typed in lower case with spaces", () => {
    assert.deepStrictEqual(
      parseBankAccountNumber("pl61 1090 1014 0000 0712 1981 2874"),
      Option.some("PL61109010140000071219812874"),
    );
    assert.deepStrictEqual(
      parseBankAccountNumber("de89 3704 0044 0532 0130 00"),
      Option.some("DE89370400440532013000"),
    );
    assert.deepStrictEqual(
      parseBankAccountNumber("GB82 WEST 1234 5698 7654 32"),
      Option.some("GB82WEST12345698765432"),
    );
  });

  it("refuses a number with a wrong check digit", () => {
    for (const raw of [
      "61109010140000071219812875",
      "PL61109010140000071219812875",
      "DE89370400440532013001",
      "GB82WEST12345698765433",
    ]) {
      assert.isTrue(Option.isNone(parseBankAccountNumber(raw)), raw);
    }
  });

  it("refuses text that is not an account number", () => {
    for (const raw of [
      "",
      "6110901014000007121981287",
      "611090101400000712198128741",
      "PL",
      "abc",
    ]) {
      assert.isTrue(Option.isNone(parseBankAccountNumber(raw)), raw);
    }
  });
});

describe("formatBankAccountNumber", () => {
  it("groups a Polish account number as two check digits and fours", () => {
    assert.strictEqual(
      formatBankAccountNumber("61109010140000071219812874"),
      "61 1090 1014 0000 0712 1981 2874",
    );
  });

  it("groups an IBAN in fours from the country code", () => {
    assert.strictEqual(
      formatBankAccountNumber("PL61109010140000071219812874"),
      "PL61 1090 1014 0000 0712 1981 2874",
    );
    assert.strictEqual(
      formatBankAccountNumber("DE89370400440532013000"),
      "DE89 3704 0044 0532 0130 00",
    );
  });
});

describe("BankAccount", () => {
  it.effect("accepts an account with only a currency and a number", () =>
    Effect.gen(function* () {
      const decoded = yield* decodeAccount(account());

      assert.strictEqual(decoded.accountNumber, "61109010140000071219812874");
      assert.strictEqual(decoded.swift, null);
      assert.strictEqual(decoded.bankName, null);
    }),
  );

  it.effect("accepts a SWIFT code of 8 or 11 characters and a bank name", () =>
    Effect.gen(function* () {
      const short = yield* decodeAccount(account({ swift: "WBKPPLPP", bankName: "Santander" }));
      const long = yield* decodeAccount(account({ swift: "DEUTDEFF500" }));

      assert.strictEqual(short.swift, "WBKPPLPP");
      assert.strictEqual(short.bankName, "Santander");
      assert.strictEqual(long.swift, "DEUTDEFF500");
    }),
  );

  it.effect("refuses an account number that is not normalised", () =>
    Effect.gen(function* () {
      assert.include(
        yield* refusal({ accountNumber: "61 1090 1014 0000 0712 1981 2874" }),
        "accountNumber",
      );
      assert.include(
        yield* refusal({ accountNumber: "pl61109010140000071219812874" }),
        "accountNumber",
      );
    }),
  );

  it.effect("refuses an account number with a wrong check digit", () =>
    Effect.gen(function* () {
      assert.include(
        yield* refusal({ accountNumber: "61109010140000071219812875" }),
        "Invalid bank account number checksum",
      );
    }),
  );

  it.effect("refuses a SWIFT code of the wrong length or case", () =>
    Effect.gen(function* () {
      for (const swift of ["WBKPPL", "WBKPPLPPX", "wbkpplpp", "1BKPPLPP"]) {
        assert.include(yield* refusal({ swift }), "swift", swift);
      }
    }),
  );

  it.effect("refuses an empty bank name and one over 100 characters", () =>
    Effect.gen(function* () {
      assert.include(yield* refusal({ bankName: "" }), "bankName");
      assert.include(yield* refusal({ bankName: "B".repeat(101) }), "bankName");
    }),
  );
});
