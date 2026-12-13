import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { PgClient } from "@effect/sql-pg";
import { Config, Console, Effect, Layer, Redacted } from "effect";
import { Migrator } from "effect/sql";

import { sqlFileMigrations } from "./sql-file-migrations.ts";

const LOCAL_DATABASE_URL = "postgres://postgres:postgres@localhost:5432/app";

const DatabaseLayer = PgClient.layerConfig({
  url: Config.Redacted("DATABASE_URL").pipe(Config.withDefault(Redacted.make(LOCAL_DATABASE_URL))),
});

const program = Effect.gen(function* () {
  const applied = yield* Migrator.make({})({ loader: sqlFileMigrations });

  if (applied.length === 0) {
    yield* Console.log("Database is up to date.");

    return;
  }

  for (const [id, name] of applied) {
    yield* Console.log(`Applied ${String(id).padStart(4, "0")}_${name}`);
  }
});

program.pipe(
  Effect.provide(Layer.mergeAll(DatabaseLayer, NodeServices.layer)),
  NodeRuntime.runMain,
);
