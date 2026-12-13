import { KsefConnectionStore } from "@ksiega/core/accounting";
import { KsefEnvironment } from "@ksiega/domain/accounting/ksef";
import { UserId } from "@ksiega/domain/identity/user";
import { Effect, Layer, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const KsefConnectionRow = Schema.Struct({
  environment: KsefEnvironment,
  encryptedToken: Schema.String,
  tokenIv: Schema.String,
  tokenHint: Schema.String,
  updatedAt: Schema.DateTimeUtcFromDate,
});

const UpsertKsefConnectionRow = Schema.Struct({
  ownerId: UserId,
  environment: KsefEnvironment,
  encryptedToken: Schema.String,
  tokenIv: Schema.String,
  tokenHint: Schema.String,
  updatedAt: Schema.DateTimeUtcFromDate,
});

export const KsefConnectionRepositoryLayer = Layer.effect(
  KsefConnectionStore,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    const findByOwner = SqlSchema.findOneOption({
      Request: UserId,
      Result: KsefConnectionRow,
      execute: (ownerId) => sql`
        select "environment", "encryptedToken", "tokenIv", "tokenHint", "updatedAt"
        from "ksef_connections"
        where "ownerId" = ${ownerId}
      `,
    });

    const upsertRow = SqlSchema.findOne({
      Request: UpsertKsefConnectionRow,
      Result: KsefConnectionRow,
      execute: (record) => sql`
        insert into "ksef_connections" ${sql.insert(record)}
        on conflict ("ownerId") do update set
          "environment" = excluded."environment",
          "encryptedToken" = excluded."encryptedToken",
          "tokenIv" = excluded."tokenIv",
          "tokenHint" = excluded."tokenHint",
          "updatedAt" = excluded."updatedAt"
        returning "environment", "encryptedToken", "tokenIv", "tokenHint", "updatedAt"
      `,
    });

    const deleteRow = SqlSchema.void({
      Request: UserId,
      execute: (ownerId) => sql`
        delete from "ksef_connections" where "ownerId" = ${ownerId}
      `,
    });

    return KsefConnectionStore.of({
      findByOwner: (ownerId) => findByOwner(ownerId).pipe(Effect.orDie),
      upsert: (record) => upsertRow(record).pipe(Effect.orDie),
      remove: (ownerId) => deleteRow(ownerId).pipe(Effect.orDie),
    });
  }),
);
