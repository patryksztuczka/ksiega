import { TaxpayerProfileStore } from "@ksiega/core/accounting";
import {
  BankAccount,
  BankAccountNumber,
  BankName,
  SwiftCode,
} from "@ksiega/domain/accounting/bank-account";
import {
  CurrencyCode,
  IsoDate,
  LumpSumRate,
  NonNegativeGrosze,
} from "@ksiega/domain/accounting/money";
import {
  City,
  CountryCode,
  PostalAddress,
  PostalCode,
  Street,
} from "@ksiega/domain/accounting/postal-address";
import { TaxOfficeCode } from "@ksiega/domain/accounting/tax-offices";
import {
  AccidentRateBps,
  BusinessName,
  ContactEmail,
  ContactPhone,
  FirstName,
  HealthCalcMethod,
  LastName,
  Nip,
  PkdCode,
  SettlementPeriod,
  TaxpayerProfile,
  VatExemptionBasis,
} from "@ksiega/domain/accounting/taxpayer-profile";
import type { TaxpayerProfileInput } from "@ksiega/domain/accounting/taxpayer-profile";
import { UserId } from "@ksiega/domain/identity/user";
import { Effect, Layer, Option, Schema } from "effect";
import type { DateTime } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { NonNegativeGroszeFromSql } from "./sql-bigint.ts";

const TaxpayerProfileRow = Schema.Struct({
  nip: Nip,
  firstName: FirstName,
  lastName: LastName,
  birthDate: IsoDate,
  taxOfficeCode: TaxOfficeCode,
  email: Schema.NullOr(ContactEmail),
  phone: Schema.NullOr(ContactPhone),
  isVatPayer: Schema.Boolean,
  cashBasisPit: Schema.Boolean,
  settlementPeriod: SettlementPeriod,
  defaultRate: LumpSumRate,
  accidentRateBps: AccidentRateBps,
  healthCalcMethod: HealthCalcMethod,
  priorYearRevenueGrosze: Schema.NullOr(NonNegativeGroszeFromSql),
  mainPkdCode: Schema.NullOr(PkdCode),
  otherPkdCodes: Schema.Array(PkdCode),
  businessName: Schema.NullOr(BusinessName),
  businessCountryCode: Schema.NullOr(CountryCode),
  businessStreet: Schema.NullOr(Street),
  businessPostalCode: Schema.NullOr(PostalCode),
  businessCity: Schema.NullOr(City),
  vatExemptionBasis: VatExemptionBasis,
  bankAccounts: Schema.Array(BankAccount),
  updatedAt: Schema.DateTimeUtcFromDate,
});

const UpsertTaxpayerProfileRow = Schema.Struct({
  ownerId: UserId,
  nip: Nip,
  firstName: FirstName,
  lastName: LastName,
  birthDate: IsoDate,
  taxOfficeCode: TaxOfficeCode,
  email: Schema.NullOr(ContactEmail),
  phone: Schema.NullOr(ContactPhone),
  isVatPayer: Schema.Boolean,
  cashBasisPit: Schema.Boolean,
  settlementPeriod: SettlementPeriod,
  defaultRate: LumpSumRate,
  accidentRateBps: AccidentRateBps,
  healthCalcMethod: HealthCalcMethod,
  priorYearRevenueGrosze: Schema.NullOr(NonNegativeGrosze),
  mainPkdCode: Schema.NullOr(PkdCode),
  otherPkdCodes: Schema.Array(PkdCode),
  businessName: Schema.NullOr(BusinessName),
  businessCountryCode: Schema.NullOr(CountryCode),
  businessStreet: Schema.NullOr(Street),
  businessPostalCode: Schema.NullOr(PostalCode),
  businessCity: Schema.NullOr(City),
  vatExemptionBasis: VatExemptionBasis,
  updatedAt: Schema.DateTimeUtcFromDate,
});

const InsertBankAccountRow = Schema.Struct({
  ownerId: UserId,
  position: Schema.Int,
  currency: CurrencyCode,
  accountNumber: BankAccountNumber,
  swift: Schema.NullOr(SwiftCode),
  bankName: Schema.NullOr(BankName),
});

const toProfile = ({
  businessCountryCode,
  businessStreet,
  businessPostalCode,
  businessCity,
  ...row
}: typeof TaxpayerProfileRow.Type) =>
  new TaxpayerProfile({
    ...row,
    businessAddress:
      businessCountryCode !== null &&
      businessStreet !== null &&
      businessPostalCode !== null &&
      businessCity !== null
        ? new PostalAddress({
            countryCode: businessCountryCode,
            street: businessStreet,
            postalCode: businessPostalCode,
            city: businessCity,
          })
        : null,
  });

const toProfileRow = (
  ownerId: UserId,
  { businessAddress, bankAccounts: _bankAccounts, ...profile }: TaxpayerProfileInput,
  updatedAt: DateTime.Utc,
): typeof UpsertTaxpayerProfileRow.Type => ({
  ownerId,
  ...profile,
  businessCountryCode: businessAddress?.countryCode ?? null,
  businessStreet: businessAddress?.street ?? null,
  businessPostalCode: businessAddress?.postalCode ?? null,
  businessCity: businessAddress?.city ?? null,
  updatedAt,
});

export const TaxpayerProfileRepositoryLayer = Layer.effect(
  TaxpayerProfileStore,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    const findByOwner = SqlSchema.findOneOption({
      Request: UserId,
      Result: TaxpayerProfileRow,
      execute: (ownerId) => sql`
        select
          "nip", "firstName", "lastName", "birthDate", "taxOfficeCode",
          "email", "phone", "isVatPayer", "cashBasisPit", "settlementPeriod",
          "defaultRate", "accidentRateBps", "healthCalcMethod", "priorYearRevenueGrosze",
          "mainPkdCode", "otherPkdCodes", "businessName", "businessCountryCode",
          "businessStreet", "businessPostalCode", "businessCity", "vatExemptionBasis",
          coalesce(
            (
              select json_agg(
                json_build_object(
                  'currency', "account"."currency",
                  'accountNumber', "account"."accountNumber",
                  'swift', "account"."swift",
                  'bankName', "account"."bankName"
                )
                order by "account"."position"
              )
              from "taxpayer_bank_accounts" as "account"
              where "account"."ownerId" = "taxpayer_profiles"."ownerId"
            ),
            '[]'::json
          ) as "bankAccounts",
          "updatedAt"
        from "taxpayer_profiles"
        where "ownerId" = ${ownerId}
      `,
    });

    const upsertProfile = SqlSchema.void({
      Request: UpsertTaxpayerProfileRow,
      execute: (record) => sql`
        insert into "taxpayer_profiles" ${sql.insert(record)}
        on conflict ("ownerId") do update set
          "nip" = excluded."nip",
          "firstName" = excluded."firstName",
          "lastName" = excluded."lastName",
          "birthDate" = excluded."birthDate",
          "taxOfficeCode" = excluded."taxOfficeCode",
          "email" = excluded."email",
          "phone" = excluded."phone",
          "isVatPayer" = excluded."isVatPayer",
          "cashBasisPit" = excluded."cashBasisPit",
          "settlementPeriod" = excluded."settlementPeriod",
          "defaultRate" = excluded."defaultRate",
          "accidentRateBps" = excluded."accidentRateBps",
          "healthCalcMethod" = excluded."healthCalcMethod",
          "priorYearRevenueGrosze" = excluded."priorYearRevenueGrosze",
          "mainPkdCode" = excluded."mainPkdCode",
          "otherPkdCodes" = excluded."otherPkdCodes",
          "businessName" = excluded."businessName",
          "businessCountryCode" = excluded."businessCountryCode",
          "businessStreet" = excluded."businessStreet",
          "businessPostalCode" = excluded."businessPostalCode",
          "businessCity" = excluded."businessCity",
          "vatExemptionBasis" = excluded."vatExemptionBasis",
          "updatedAt" = excluded."updatedAt"
      `,
    });

    const deleteBankAccounts = SqlSchema.void({
      Request: UserId,
      execute: (ownerId) => sql`delete from "taxpayer_bank_accounts" where "ownerId" = ${ownerId}`,
    });

    const insertBankAccounts = SqlSchema.void({
      Request: Schema.Array(InsertBankAccountRow),
      execute: (rows) => sql`insert into "taxpayer_bank_accounts" ${sql.insert(rows)}`,
    });

    return TaxpayerProfileStore.of({
      findByOwner: (ownerId) =>
        findByOwner(ownerId).pipe(Effect.map(Option.map(toProfile)), Effect.orDie),
      upsert: ({ ownerId, profile, updatedAt }) =>
        Effect.gen(function* () {
          yield* upsertProfile(toProfileRow(ownerId, profile, updatedAt));
          yield* deleteBankAccounts(ownerId);

          if (profile.bankAccounts.length > 0) {
            yield* insertBankAccounts(
              profile.bankAccounts.map((account, position) => ({
                ownerId,
                position,
                currency: account.currency,
                accountNumber: account.accountNumber,
                swift: account.swift,
                bankName: account.bankName,
              })),
            );
          }

          return yield* findByOwner(ownerId).pipe(Effect.map(Option.map(toProfile)));
        }).pipe(sql.withTransaction, Effect.flatMap(Effect.fromOption), Effect.orDie),
    });
  }),
);
