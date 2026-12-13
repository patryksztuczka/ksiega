import type { KsefEnvironment } from "@ksiega/domain/accounting/ksef";
import type { UserId } from "@ksiega/domain/identity/user";
import { Context } from "effect";
import type { DateTime, Effect, Option } from "effect";

export interface StoredKsefConnection {
  readonly environment: KsefEnvironment;
  readonly encryptedToken: string;
  readonly tokenIv: string;
  readonly tokenHint: string;
  readonly updatedAt: DateTime.Utc;
}

export interface UpsertKsefConnection {
  readonly ownerId: UserId;
  readonly environment: KsefEnvironment;
  readonly encryptedToken: string;
  readonly tokenIv: string;
  readonly tokenHint: string;
  readonly updatedAt: DateTime.Utc;
}

export interface KsefConnectionStoreApi {
  readonly findByOwner: (ownerId: UserId) => Effect.Effect<Option.Option<StoredKsefConnection>>;
  readonly upsert: (record: UpsertKsefConnection) => Effect.Effect<StoredKsefConnection>;
  readonly remove: (ownerId: UserId) => Effect.Effect<void>;
}

export class KsefConnectionStore extends Context.Service<
  KsefConnectionStore,
  KsefConnectionStoreApi
>()("ksiega/core/accounting/KsefConnectionStore") {}
