import { NodeServices } from "@effect/platform-node";
import { assert, describe, layer } from "@effect/vitest";
import { UserId } from "@ksiega/domain/identity/user";
import { Effect, Schema } from "effect";
import { Migrator, SqlClient, SqlSchema } from "effect/sql";

import { sqlFileMigrations } from "./sql-file-migrations.ts";
import { PgContainerLayer } from "./testing/pg-test.ts";

const migrateThrough = (lastId: number) =>
  Migrator.make({})({
    loader: Effect.map(sqlFileMigrations, (migrations) =>
      migrations.filter(([id]) => id <= lastId),
    ),
  }).pipe(Effect.provide(NodeServices.layer));

const CarriedPeriodRow = Schema.Struct({
  ownerId: UserId,
  regime: Schema.String,
  startDate: Schema.String,
  endDate: Schema.NullOr(Schema.String),
  voluntarySickness: Schema.Boolean,
  customSocialBaseGrosze: Schema.NullOr(Schema.String),
});

const ColumnRow = Schema.Struct({ columnName: Schema.String });

describe("migration 0004_zus_periods", () => {
  layer(PgContainerLayer)((it) => {
    it.effect("carries each profile's ZUS regime over as an open-ended ZUS Period", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;

        yield* migrateThrough(3);

        yield* sql`
          insert into "users" ("id", "name", "email", "emailVerified")
          values ('user-alice', 'Alice', 'alice@example.com', true)
        `;

        yield* sql`
          insert into "taxpayer_profiles" (
            "ownerId", "nip", "firstName", "lastName", "birthDate", "taxOfficeCode",
            "settlementPeriod", "defaultRate", "zusRegime", "voluntarySickness",
            "customSocialBaseGrosze", "updatedAt"
          ) values (
            'user-alice', '5261040828', 'Jan', 'Kowalski', '1990-05-15', '1435',
            'monthly', '12', 'maly_zus_plus', true, 250000, '2025-12-31T23:30:00Z'
          )
        `;

        yield* migrateThrough(4);

        const periods = yield* SqlSchema.findAll({
          Request: Schema.Void,
          Result: CarriedPeriodRow,
          execute: () => sql`
            select
              "ownerId", "regime", "startDate", "endDate", "voluntarySickness",
              "customSocialBaseGrosze"::text as "customSocialBaseGrosze"
            from "zus_periods"
          `,
        })(undefined);

        assert.deepStrictEqual(periods, [
          {
            ownerId: UserId.make("user-alice"),
            regime: "maly_zus_plus",
            startDate: "2025-01-01",
            endDate: null,
            voluntarySickness: true,
            customSocialBaseGrosze: "250000",
          },
        ]);

        const profileColumns = yield* SqlSchema.findAll({
          Request: Schema.Void,
          Result: ColumnRow,
          execute: () => sql`
            select "column_name" as "columnName" from "information_schema"."columns"
            where "table_name" = 'taxpayer_profiles'
              and "column_name" in ('zusRegime', 'voluntarySickness', 'customSocialBaseGrosze')
          `,
        })(undefined);

        assert.deepStrictEqual(profileColumns, []);
      }),
    );
  });
});
