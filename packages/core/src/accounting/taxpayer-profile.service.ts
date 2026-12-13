import type {
  TaxpayerProfile,
  TaxpayerProfileInput,
} from "@ksiega/domain/accounting/taxpayer-profile";
import type { UserId } from "@ksiega/domain/identity/user";
import { Context, DateTime, Effect, Layer, Option } from "effect";

import { TaxpayerProfileStore } from "./taxpayer-profile.store.ts";

export interface TaxpayerProfileServiceApi {
  readonly get: (ownerId: UserId) => Effect.Effect<TaxpayerProfile | null>;
  readonly save: (ownerId: UserId, input: TaxpayerProfileInput) => Effect.Effect<TaxpayerProfile>;
}

export class TaxpayerProfileService extends Context.Service<
  TaxpayerProfileService,
  TaxpayerProfileServiceApi
>()("ksiega/core/accounting/TaxpayerProfileService", {
  make: Effect.gen(function* () {
    const store = yield* TaxpayerProfileStore;

    const get = Effect.fn("TaxpayerProfileService.get")(function* (ownerId: UserId) {
      const profile = yield* store.findByOwner(ownerId);

      return Option.getOrNull(profile);
    });

    const save = Effect.fn("TaxpayerProfileService.save")(function* (
      ownerId: UserId,
      profile: TaxpayerProfileInput,
    ) {
      const updatedAt = yield* DateTime.now;

      return yield* store.upsert({ ownerId, profile, updatedAt });
    });

    return { get, save };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
