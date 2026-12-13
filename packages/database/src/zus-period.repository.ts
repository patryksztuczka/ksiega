import { ZusPeriodStore } from "@ksiega/core/accounting";
import { IsoDate, NonNegativeGrosze } from "@ksiega/domain/accounting/money";
import { ZusPeriod, ZusRegime } from "@ksiega/domain/accounting/zus-period";
import { UserId } from "@ksiega/domain/identity/user";
import { Effect, Layer, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { NonNegativeGroszeFromSql } from "./sql-bigint.ts";

const ZusPeriodRow = Schema.Struct({
  regime: ZusRegime,
  startDate: IsoDate,
  endDate: Schema.NullOr(IsoDate),
  voluntarySickness: Schema.Boolean,
  customSocialBaseGrosze: Schema.NullOr(NonNegativeGroszeFromSql),
});

const InsertZusPeriodRow = Schema.Struct({
  ownerId: UserId,
  regime: ZusRegime,
  startDate: IsoDate,
  endDate: Schema.NullOr(IsoDate),
  voluntarySickness: Schema.Boolean,
  customSocialBaseGrosze: Schema.NullOr(NonNegativeGrosze),
});

const toZusPeriod = (row: typeof ZusPeriodRow.Type) => new ZusPeriod(row);

export const ZusPeriodRepositoryLayer = Layer.effect(
  ZusPeriodStore,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    const findByOwner = SqlSchema.findAll({
      Request: UserId,
      Result: ZusPeriodRow,
      execute: (ownerId) => sql`
        select "regime", "startDate", "endDate", "voluntarySickness", "customSocialBaseGrosze"
        from "zus_periods"
        where "ownerId" = ${ownerId}
        order by "startDate"
      `,
    });

    const deleteByOwner = SqlSchema.void({
      Request: UserId,
      execute: (ownerId) => sql`delete from "zus_periods" where "ownerId" = ${ownerId}`,
    });

    const insertRows = SqlSchema.void({
      Request: Schema.Array(InsertZusPeriodRow),
      execute: (rows) => sql`insert into "zus_periods" ${sql.insert(rows)}`,
    });

    const listByOwner = (ownerId: UserId) =>
      findByOwner(ownerId).pipe(Effect.map((rows) => rows.map(toZusPeriod)));

    return ZusPeriodStore.of({
      listByOwner: (ownerId) => listByOwner(ownerId).pipe(Effect.orDie),
      replaceAll: (ownerId, periods) =>
        Effect.gen(function* () {
          yield* deleteByOwner(ownerId);

          if (periods.length > 0) {
            yield* insertRows(periods.map((period) => ({ ownerId, ...period })));
          }

          return yield* listByOwner(ownerId);
        }).pipe(sql.withTransaction, Effect.orDie),
    });
  }),
);
