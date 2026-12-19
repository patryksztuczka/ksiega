import type { Buyer, BuyerId, SaveBuyerInput } from "@ksiega/domain/accounting/buyer";
import type { UserId } from "@ksiega/domain/identity/user";
import { Context } from "effect";
import type { DateTime, Effect, Option } from "effect";

export interface UpsertBuyer {
  readonly ownerId: UserId;
  readonly buyer: SaveBuyerInput;
  readonly updatedAt: DateTime.Utc;
}

export interface BuyerStoreApi {
  readonly listByOwner: (ownerId: UserId) => Effect.Effect<ReadonlyArray<Buyer>>;
  readonly upsert: (record: UpsertBuyer) => Effect.Effect<Option.Option<Buyer>>;
  readonly remove: (ownerId: UserId, id: BuyerId) => Effect.Effect<boolean>;
}

export class BuyerStore extends Context.Service<BuyerStore, BuyerStoreApi>()(
  "ksiega/core/accounting/BuyerStore",
) {}
