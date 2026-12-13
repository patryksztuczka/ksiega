import { TaxpayerProfileStore } from "@ksiega/core/accounting";
import { IsoDate, LumpSumRate, NonNegativeGrosze } from "@ksiega/domain/accounting/money";
import { TaxOfficeCode } from "@ksiega/domain/accounting/tax-offices";
import {
  AccidentRateBps,
  ContactEmail,
  ContactPhone,
  FirstName,
  HealthCalcMethod,
  LastName,
  Nip,
  SettlementPeriod,
  TaxpayerProfile,
  ZusRegime,
} from "@ksiega/domain/accounting/taxpayer-profile";
import { UserId } from "@ksiega/domain/identity/user";
import { Effect, Layer, Option, Schema } from "effect";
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
  zusRegime: ZusRegime,
  voluntarySickness: Schema.Boolean,
  accidentRateBps: AccidentRateBps,
  customSocialBaseGrosze: Schema.NullOr(NonNegativeGroszeFromSql),
  healthCalcMethod: HealthCalcMethod,
  priorYearRevenueGrosze: Schema.NullOr(NonNegativeGroszeFromSql),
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
  zusRegime: ZusRegime,
  voluntarySickness: Schema.Boolean,
  accidentRateBps: AccidentRateBps,
  customSocialBaseGrosze: Schema.NullOr(NonNegativeGrosze),
  healthCalcMethod: HealthCalcMethod,
  priorYearRevenueGrosze: Schema.NullOr(NonNegativeGrosze),
  updatedAt: Schema.DateTimeUtcFromDate,
});

const toProfile = (row: typeof TaxpayerProfileRow.Type) => new TaxpayerProfile(row);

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
          "defaultRate", "zusRegime", "voluntarySickness", "accidentRateBps",
          "customSocialBaseGrosze", "healthCalcMethod", "priorYearRevenueGrosze", "updatedAt"
        from "taxpayer_profiles"
        where "ownerId" = ${ownerId}
      `,
    });

    const upsertProfile = SqlSchema.findOne({
      Request: UpsertTaxpayerProfileRow,
      Result: TaxpayerProfileRow,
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
          "zusRegime" = excluded."zusRegime",
          "voluntarySickness" = excluded."voluntarySickness",
          "accidentRateBps" = excluded."accidentRateBps",
          "customSocialBaseGrosze" = excluded."customSocialBaseGrosze",
          "healthCalcMethod" = excluded."healthCalcMethod",
          "priorYearRevenueGrosze" = excluded."priorYearRevenueGrosze",
          "updatedAt" = excluded."updatedAt"
        returning
          "nip", "firstName", "lastName", "birthDate", "taxOfficeCode",
          "email", "phone", "isVatPayer", "cashBasisPit", "settlementPeriod",
          "defaultRate", "zusRegime", "voluntarySickness", "accidentRateBps",
          "customSocialBaseGrosze", "healthCalcMethod", "priorYearRevenueGrosze", "updatedAt"
      `,
    });

    return TaxpayerProfileStore.of({
      findByOwner: (ownerId) =>
        findByOwner(ownerId).pipe(Effect.map(Option.map(toProfile)), Effect.orDie),
      upsert: ({ ownerId, profile, updatedAt }) =>
        upsertProfile({ ownerId, ...profile, updatedAt }).pipe(Effect.map(toProfile), Effect.orDie),
    });
  }),
);
