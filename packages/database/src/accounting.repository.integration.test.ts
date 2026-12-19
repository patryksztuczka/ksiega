import { assert, describe, layer } from "@effect/vitest";
import {
  KsefConnectionStore,
  RevenueEntryStore,
  TaxpayerProfileStore,
  ZusPaymentStore,
  ZusPeriodStore,
} from "@ksiega/core/accounting";
import {
  BankAccount,
  BankAccountNumber,
  BankName,
  SwiftCode,
} from "@ksiega/domain/accounting/bank-account";
import {
  CurrencyCode,
  ExchangeRateScaled,
  Grosze,
  IsoDate,
  NonNegativeGrosze,
} from "@ksiega/domain/accounting/money";
import {
  City,
  CountryCode,
  PostalAddress,
  PostalCode,
  Street,
} from "@ksiega/domain/accounting/postal-address";
import {
  CounterpartyTaxId,
  DocumentNumber,
  EntryNotes,
  ForeignCurrencyBasis,
  KsefNumber,
} from "@ksiega/domain/accounting/revenue-entry";
import { TaxOfficeCode } from "@ksiega/domain/accounting/tax-offices";
import {
  AccidentRateBps,
  BusinessName,
  ContactEmail,
  FirstName,
  LastName,
  Nip,
  PkdCode,
} from "@ksiega/domain/accounting/taxpayer-profile";
import type { TaxpayerProfileInput } from "@ksiega/domain/accounting/taxpayer-profile";
import { CalendarMonth, TaxYear } from "@ksiega/domain/accounting/zus-payment";
import type { ZusPeriodInput } from "@ksiega/domain/accounting/zus-period";
import { UserId } from "@ksiega/domain/identity/user";
import { DateTime, Effect, Layer, Option } from "effect";
import { SqlClient } from "effect/sql";

import { AccountingRepositoryLayer } from "./index.ts";
import { PgTestLayer } from "./testing/pg-test.ts";

const alice = UserId.make("user-alice");

const bob = UserId.make("user-bob");

const carol = UserId.make("user-carol");

const dave = UserId.make("user-dave");

const now = DateTime.makeUnsafe("2026-12-13T12:00:00.000Z");

const seedUsers = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`
    insert into "users" ("id", "name", "email", "emailVerified")
    values ('user-alice', 'Alice', 'alice@example.com', true),
           ('user-bob', 'Bob', 'bob@example.com', true),
           ('user-carol', 'Carol', 'carol@example.com', true),
           ('user-dave', 'Dave', 'dave@example.com', true)
  `;
});

const carolProfile: TaxpayerProfileInput = {
  nip: Nip.make("5261040828"),
  firstName: FirstName.make("Karolina"),
  lastName: LastName.make("Wilk"),
  birthDate: IsoDate.make("1988-11-03"),
  taxOfficeCode: TaxOfficeCode.make("1435"),
  email: null,
  phone: null,
  isVatPayer: true,
  cashBasisPit: false,
  settlementPeriod: "monthly",
  defaultRate: "12",
  accidentRateBps: AccidentRateBps.make(167),
  healthCalcMethod: "progressive",
  priorYearRevenueGrosze: null,
  mainPkdCode: null,
  otherPkdCodes: [],
  businessName: null,
  businessAddress: null,
  bankAccounts: [],
  vatExemptionBasis: "art113_1",
};

const bankAccount = (
  currency: string,
  accountNumber: string,
  swift: string | null = null,
  bankName: string | null = null,
) =>
  new BankAccount({
    currency: CurrencyCode.make(currency),
    accountNumber: BankAccountNumber.make(accountNumber),
    swift: swift === null ? null : SwiftCode.make(swift),
    bankName: bankName === null ? null : BankName.make(bankName),
  });

const plnAccount = bankAccount("PLN", "61109010140000071219812874", null, "Santander");

const eurAccount = bankAccount("EUR", "PL27114020040000300201355387", "BREXPLPWMBK");

const usdAccount = bankAccount("USD", "DE89370400440532013000", "COBADEFFXXX", "Commerzbank");

const warsawAddress = new PostalAddress({
  countryCode: CountryCode.make("PL"),
  street: Street.make("ul. Prosta 12/3"),
  postalCode: PostalCode.make("00-950"),
  city: City.make("Warszawa"),
});

const zusPeriod = (
  regime: ZusPeriodInput["regime"],
  startDate: string,
  endDate: string | null,
): ZusPeriodInput => ({
  regime,
  startDate: IsoDate.make(startDate),
  endDate: endDate === null ? null : IsoDate.make(endDate),
  voluntarySickness: regime === "full",
  customSocialBaseGrosze: regime === "maly_zus_plus" ? NonNegativeGrosze.make(250_000) : null,
});

const AccountingStoresOnPostgres = AccountingRepositoryLayer.pipe(
  Layer.provideMerge(Layer.effectDiscard(seedUsers).pipe(Layer.provideMerge(PgTestLayer))),
);

describe("Accounting stores on Postgres", () => {
  layer(AccountingStoresOnPostgres)((it) => {
    it.effect("upserts taxpayer profile and isolates it by owner", () =>
      Effect.gen(function* () {
        const profiles = yield* TaxpayerProfileStore;

        const saved = yield* profiles.upsert({
          ownerId: alice,
          updatedAt: now,
          profile: {
            nip: Nip.make("5261040828"),
            firstName: FirstName.make("Jan"),
            lastName: LastName.make("Kowalski"),
            birthDate: IsoDate.make("1990-05-15"),
            taxOfficeCode: TaxOfficeCode.make("1435"),
            email: ContactEmail.make("jan@example.com"),
            phone: null,
            isVatPayer: true,
            cashBasisPit: false,
            settlementPeriod: "monthly",
            defaultRate: "12",
            accidentRateBps: AccidentRateBps.make(167),
            healthCalcMethod: "progressive",
            priorYearRevenueGrosze: NonNegativeGrosze.make(15_000_000),
            mainPkdCode: null,
            otherPkdCodes: [],
            businessName: null,
            businessAddress: null,
            bankAccounts: [],
            vatExemptionBasis: "art113_1",
          },
        });

        assert.strictEqual(saved.nip, "5261040828");
        assert.strictEqual(saved.priorYearRevenueGrosze, 15_000_000);
        assert.isTrue(Option.isNone(yield* profiles.findByOwner(bob)));

        const updated = yield* profiles.upsert({
          ownerId: alice,
          updatedAt: now,
          profile: {
            nip: Nip.make("5261040828"),
            firstName: FirstName.make("Jan"),
            lastName: LastName.make("Nowak"),
            birthDate: IsoDate.make("1990-05-15"),
            taxOfficeCode: TaxOfficeCode.make("1435"),
            email: null,
            phone: null,
            isVatPayer: false,
            cashBasisPit: true,
            settlementPeriod: "quarterly",
            defaultRate: "8.5",
            accidentRateBps: AccidentRateBps.make(167),
            healthCalcMethod: "simplified",
            priorYearRevenueGrosze: NonNegativeGrosze.make(5_000_000),
            mainPkdCode: null,
            otherPkdCodes: [],
            businessName: null,
            businessAddress: null,
            bankAccounts: [],
            vatExemptionBasis: "art113_1",
          },
        });

        assert.strictEqual(updated.lastName, "Nowak");
        assert.strictEqual(updated.settlementPeriod, "quarterly");
        assert.strictEqual(updated.cashBasisPit, true);
      }),
    );

    it.effect("stores the main PKD code and the other PKD codes in order, then clears them", () =>
      Effect.gen(function* () {
        const profiles = yield* TaxpayerProfileStore;

        const otherPkdCodes = ["62.02.Z", "63.11.Z", "58.29.Z"].map((code) => PkdCode.make(code));

        const saved = yield* profiles.upsert({
          ownerId: carol,
          updatedAt: now,
          profile: { ...carolProfile, mainPkdCode: PkdCode.make("62.01.Z"), otherPkdCodes },
        });

        assert.strictEqual(saved.mainPkdCode, "62.01.Z");
        assert.deepStrictEqual(saved.otherPkdCodes, otherPkdCodes);

        const found = Option.getOrThrow(yield* profiles.findByOwner(carol));

        assert.strictEqual(found.mainPkdCode, "62.01.Z");
        assert.deepStrictEqual(found.otherPkdCodes, otherPkdCodes);

        const cleared = yield* profiles.upsert({
          ownerId: carol,
          updatedAt: now,
          profile: carolProfile,
        });

        assert.strictEqual(cleared.mainPkdCode, null);
        assert.deepStrictEqual(cleared.otherPkdCodes, []);

        const foundCleared = Option.getOrThrow(yield* profiles.findByOwner(carol));

        assert.strictEqual(foundCleared.mainPkdCode, null);
        assert.deepStrictEqual(foundCleared.otherPkdCodes, []);
      }),
    );

    it.effect("reads a profile row written without PKD columns as having no PKD codes", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const profiles = yield* TaxpayerProfileStore;

        yield* sql`
          insert into "taxpayer_profiles" (
            "ownerId", "nip", "firstName", "lastName", "birthDate", "taxOfficeCode",
            "settlementPeriod", "defaultRate", "updatedAt"
          )
          values (
            ${dave}, '5261040828', 'Dawid', 'Lis', '1985-01-02', '1435',
            'monthly', '12', now()
          )
        `;

        const found = Option.getOrThrow(yield* profiles.findByOwner(dave));

        assert.strictEqual(found.mainPkdCode, null);
        assert.deepStrictEqual(found.otherPkdCodes, []);
        assert.strictEqual(found.businessName, null);
        assert.strictEqual(found.businessAddress, null);
        assert.deepStrictEqual(found.bankAccounts, []);
        assert.strictEqual(found.vatExemptionBasis, "art113_1");
      }),
    );

    it.effect("stores the seller's details, then replaces and clears them", () =>
      Effect.gen(function* () {
        const profiles = yield* TaxpayerProfileStore;

        const saved = yield* profiles.upsert({
          ownerId: carol,
          updatedAt: now,
          profile: {
            ...carolProfile,
            isVatPayer: false,
            businessName: BusinessName.make("Karolina Wilk Software"),
            businessAddress: warsawAddress,
            bankAccounts: [plnAccount, eurAccount],
            vatExemptionBasis: "art113_9",
          },
        });

        const found = Option.getOrThrow(yield* profiles.findByOwner(carol));

        for (const profile of [saved, found]) {
          assert.strictEqual(profile.businessName, "Karolina Wilk Software");
          assert.deepStrictEqual(profile.businessAddress, warsawAddress);
          assert.deepStrictEqual(profile.bankAccounts, [plnAccount, eurAccount]);
          assert.strictEqual(profile.vatExemptionBasis, "art113_9");
        }

        const krakowAddress = new PostalAddress({
          countryCode: CountryCode.make("PL"),
          street: Street.make("Rynek Główny 1"),
          postalCode: PostalCode.make("31-042"),
          city: City.make("Kraków"),
        });

        const movedPlnAccount = bankAccount("PLN", "27114020040000300201355387");

        yield* profiles.upsert({
          ownerId: carol,
          updatedAt: now,
          profile: {
            ...carolProfile,
            businessName: BusinessName.make("Wilk Studio"),
            businessAddress: krakowAddress,
            bankAccounts: [usdAccount, movedPlnAccount],
            vatExemptionBasis: "art113_9",
          },
        });

        const replaced = Option.getOrThrow(yield* profiles.findByOwner(carol));

        assert.strictEqual(replaced.businessName, "Wilk Studio");
        assert.deepStrictEqual(replaced.businessAddress, krakowAddress);
        assert.deepStrictEqual(replaced.bankAccounts, [usdAccount, movedPlnAccount]);

        const cleared = yield* profiles.upsert({
          ownerId: carol,
          updatedAt: now,
          profile: carolProfile,
        });

        const foundCleared = Option.getOrThrow(yield* profiles.findByOwner(carol));

        for (const profile of [cleared, foundCleared]) {
          assert.strictEqual(profile.businessName, null);
          assert.strictEqual(profile.businessAddress, null);
          assert.deepStrictEqual(profile.bankAccounts, []);
          assert.strictEqual(profile.vatExemptionBasis, "art113_1");
        }
      }),
    );

    it.effect("keeps each owner's bank accounts apart, even in the same currency", () =>
      Effect.gen(function* () {
        const profiles = yield* TaxpayerProfileStore;
        const bobAccount = bankAccount("PLN", "27114020040000300201355387");

        yield* profiles.upsert({
          ownerId: bob,
          updatedAt: now,
          profile: { ...carolProfile, bankAccounts: [bobAccount] },
        });
        yield* profiles.upsert({
          ownerId: carol,
          updatedAt: now,
          profile: { ...carolProfile, bankAccounts: [plnAccount, eurAccount] },
        });

        assert.deepStrictEqual(Option.getOrThrow(yield* profiles.findByOwner(bob)).bankAccounts, [
          bobAccount,
        ]);

        yield* profiles.upsert({ ownerId: carol, updatedAt: now, profile: carolProfile });

        assert.deepStrictEqual(Option.getOrThrow(yield* profiles.findByOwner(bob)).bankAccounts, [
          bobAccount,
        ]);
        assert.deepStrictEqual(
          Option.getOrThrow(yield* profiles.findByOwner(carol)).bankAccounts,
          [],
        );
      }),
    );

    it.effect("refuses a half-filled address and a second account in one currency", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const profiles = yield* TaxpayerProfileStore;

        yield* profiles.upsert({
          ownerId: carol,
          updatedAt: now,
          profile: { ...carolProfile, bankAccounts: [plnAccount] },
        });

        const halfAddress = yield* sql`
          update "taxpayer_profiles" set "businessCity" = 'Warszawa' where "ownerId" = ${carol}
        `.pipe(Effect.flip);

        const badPostalCode = yield* sql`
          update "taxpayer_profiles"
          set "businessCountryCode" = 'PL', "businessStreet" = 'ul. Prosta 1',
              "businessPostalCode" = '00950', "businessCity" = 'Warszawa'
          where "ownerId" = ${carol}
        `.pipe(Effect.flip);

        const secondPlnAccount = yield* sql`
          insert into "taxpayer_bank_accounts" ("ownerId", "currency", "position", "accountNumber")
          values (${carol}, 'PLN', 1, '27114020040000300201355387')
        `.pipe(Effect.flip);

        assert.strictEqual(halfAddress._tag, "SqlError");
        assert.strictEqual(badPostalCode._tag, "SqlError");
        assert.strictEqual(secondPlnAccount._tag, "SqlError");

        const found = Option.getOrThrow(yield* profiles.findByOwner(carol));

        assert.strictEqual(found.businessAddress, null);
        assert.deepStrictEqual(found.bankAccounts, [plnAccount]);
      }),
    );

    it.effect(
      "stores signed revenue entries with foreign currency basis and deduplicates KSeF numbers",
      () =>
        Effect.gen(function* () {
          const entries = yield* RevenueEntryStore;
          const ksef1 = KsefNumber.make("5261040828-20260131-ABCDEF-123456-AB");
          const ksef2 = KsefNumber.make("5261040828-20260215-ABCDEF-123456-CD");

          const inserted = yield* entries.insertMany([
            {
              ownerId: alice,
              createdAt: now,
              entry: {
                entryDate: IsoDate.make("2026-02-05"),
                revenueDate: IsoDate.make("2026-01-31"),
                documentNumber: DocumentNumber.make("FV/2026/01/001"),
                ksefNumber: ksef1,
                counterpartyCountryCode: CountryCode.make("DE"),
                counterpartyTaxId: CounterpartyTaxId.make("123456789"),
                amountGrosze: Grosze.make(447_880),
                lumpSumRate: "12",
                notes: EntryNotes.make("Projekt EU"),
                foreignCurrency: new ForeignCurrencyBasis({
                  currency: CurrencyCode.make("EUR"),
                  originalAmountMinor: Grosze.make(100_000),
                  exchangeRateScaled: ExchangeRateScaled.make(44_788),
                  exchangeRateTable: "241/A/NBP/2026",
                  exchangeRateDate: IsoDate.make("2026-01-30"),
                }),
              },
            },
            {
              ownerId: alice,
              createdAt: now,
              entry: {
                entryDate: IsoDate.make("2026-02-20"),
                revenueDate: IsoDate.make("2026-02-10"),
                documentNumber: DocumentNumber.make("FK/2026/02/001"),
                ksefNumber: null,
                counterpartyCountryCode: null,
                counterpartyTaxId: null,
                amountGrosze: Grosze.make(-50_000),
                lumpSumRate: "12",
                notes: null,
                foreignCurrency: null,
              },
            },
          ]);

          assert.strictEqual(inserted.length, 2);
          assert.strictEqual(inserted[0]?.foreignCurrency?.currency, "EUR");
          assert.strictEqual(inserted[1]?.amountGrosze, -50_000);

          const listed = yield* entries.listByOwnerAndYear(alice, TaxYear.make(2026));

          assert.strictEqual(listed.length, 2);
          assert.strictEqual(
            (yield* entries.listByOwnerAndYear(bob, TaxYear.make(2026))).length,
            0,
          );

          const existingKsef = yield* entries.listExistingKsefNumbers(alice, [ksef1, ksef2]);

          assert.isTrue(existingKsef.has(ksef1));
          assert.isFalse(existingKsef.has(ksef2));

          const entryId = inserted[0]?.id;

          assert.isDefined(entryId);

          const patched = yield* entries.update(alice, entryId, { lumpSumRate: "8.5" });

          assert.strictEqual(Option.getOrUndefined(patched)?.lumpSumRate, "8.5");
          assert.isFalse(yield* entries.remove(bob, entryId));
          assert.isTrue(yield* entries.remove(alice, entryId));
        }),
    );

    it.effect("stores ZUS payments and encrypted KSeF connections", () =>
      Effect.gen(function* () {
        const zus = yield* ZusPaymentStore;
        const ksef = yield* KsefConnectionStore;

        const payment = yield* zus.insert({
          ownerId: alice,
          createdAt: now,
          payment: {
            paymentDate: IsoDate.make("2026-02-20"),
            contributionYear: TaxYear.make(2026),
            contributionMonth: CalendarMonth.make(1),
            socialGrosze: NonNegativeGrosze.make(178_829),
            healthGrosze: NonNegativeGrosze.make(49_835),
            laborFundGrosze: NonNegativeGrosze.make(13_847),
            notes: null,
          },
        });

        const payments = yield* zus.listByOwnerForTaxYear(alice, TaxYear.make(2026));

        assert.strictEqual(payments.length, 1);
        assert.strictEqual(payments[0]?.socialGrosze, 178_829);
        assert.isTrue(yield* zus.remove(alice, payment.id));

        yield* ksef.upsert({
          ownerId: alice,
          environment: "test",
          encryptedToken: "ciphertext-base64",
          tokenIv: "iv-base64",
          tokenHint: "1234",
          updatedAt: now,
        });

        const stored = yield* ksef.findByOwner(alice);

        assert.strictEqual(Option.getOrUndefined(stored)?.environment, "test");
        assert.strictEqual(Option.getOrUndefined(stored)?.tokenHint, "1234");

        yield* ksef.remove(alice);
        assert.isTrue(Option.isNone(yield* ksef.findByOwner(alice)));
      }),
    );

    it.effect("replaces an owner's ZUS Periods and lists them by start date", () =>
      Effect.gen(function* () {
        const periods = yield* ZusPeriodStore;

        yield* periods.replaceAll(bob, [zusPeriod("full", "2020-01-01", null)]);

        const first = yield* periods.replaceAll(alice, [
          zusPeriod("full", "2024-11-01", null),
          zusPeriod("ulga_na_start", "2022-05-01", "2022-10-31"),
          zusPeriod("preferential", "2022-11-01", "2024-10-31"),
        ]);

        assert.deepStrictEqual(
          first.map(({ regime, startDate, endDate }): ReadonlyArray<string | null> => [
            regime,
            startDate,
            endDate,
          ]),
          [
            ["ulga_na_start", "2022-05-01", "2022-10-31"],
            ["preferential", "2022-11-01", "2024-10-31"],
            ["full", "2024-11-01", null],
          ],
        );
        assert.strictEqual(first[2]?.voluntarySickness, true);

        yield* periods.replaceAll(alice, [zusPeriod("maly_zus_plus", "2025-01-01", null)]);

        const replaced = yield* periods.listByOwner(alice);

        assert.deepStrictEqual(
          replaced.map(
            ({
              regime,
              startDate,
              customSocialBaseGrosze,
            }): ReadonlyArray<string | number | null> => [
              regime,
              startDate,
              customSocialBaseGrosze,
            ],
          ),
          [["maly_zus_plus", "2025-01-01", 250_000]],
        );

        assert.deepStrictEqual(
          (yield* periods.listByOwner(bob)).map(({ startDate }) => startDate),
          ["2020-01-01"],
        );

        yield* periods.replaceAll(alice, []);

        assert.strictEqual((yield* periods.listByOwner(alice)).length, 0);
      }),
    );
  });
});
