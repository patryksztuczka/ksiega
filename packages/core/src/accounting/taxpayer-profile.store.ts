import type {
  TaxpayerProfile,
  TaxpayerProfileInput,
} from "@ksiega/domain/accounting/taxpayer-profile";
import type { UserId } from "@ksiega/domain/identity/user";
import { Context } from "effect";
import type { DateTime, Effect, Option } from "effect";

export interface UpsertTaxpayerProfile {
  readonly ownerId: UserId;
  readonly profile: TaxpayerProfileInput;
  readonly updatedAt: DateTime.Utc;
}

export interface TaxpayerProfileStoreApi {
  readonly findByOwner: (ownerId: UserId) => Effect.Effect<Option.Option<TaxpayerProfile>>;
  readonly upsert: (record: UpsertTaxpayerProfile) => Effect.Effect<TaxpayerProfile>;
}

export class TaxpayerProfileStore extends Context.Service<
  TaxpayerProfileStore,
  TaxpayerProfileStoreApi
>()("ksiega/core/accounting/TaxpayerProfileStore") {}
