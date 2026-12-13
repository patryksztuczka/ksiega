import type {
  NewZusPayment,
  TaxYear,
  ZusPayment,
  ZusPaymentId,
} from "@ksiega/domain/accounting/zus-payment";
import type { UserId } from "@ksiega/domain/identity/user";
import { Context } from "effect";
import type { DateTime, Effect } from "effect";

export interface InsertZusPayment {
  readonly ownerId: UserId;
  readonly payment: NewZusPayment;
  readonly createdAt: DateTime.Utc;
}

export interface ZusPaymentStoreApi {
  readonly listByOwnerForTaxYear: (
    ownerId: UserId,
    year: TaxYear,
  ) => Effect.Effect<ReadonlyArray<ZusPayment>>;
  readonly insert: (record: InsertZusPayment) => Effect.Effect<ZusPayment>;
  readonly remove: (ownerId: UserId, id: ZusPaymentId) => Effect.Effect<boolean>;
}

export class ZusPaymentStore extends Context.Service<ZusPaymentStore, ZusPaymentStoreApi>()(
  "ksiega/core/accounting/ZusPaymentStore",
) {}
