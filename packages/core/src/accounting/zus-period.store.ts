import type { ZusPeriod, ZusPeriodInput } from "@ksiega/domain/accounting/zus-period";
import type { UserId } from "@ksiega/domain/identity/user";
import { Context } from "effect";
import type { Effect } from "effect";

export interface ZusPeriodStoreApi {
  readonly listByOwner: (ownerId: UserId) => Effect.Effect<ReadonlyArray<ZusPeriod>>;
  readonly replaceAll: (
    ownerId: UserId,
    periods: ReadonlyArray<ZusPeriodInput>,
  ) => Effect.Effect<ReadonlyArray<ZusPeriod>>;
}

export class ZusPeriodStore extends Context.Service<ZusPeriodStore, ZusPeriodStoreApi>()(
  "ksiega/core/accounting/ZusPeriodStore",
) {}
