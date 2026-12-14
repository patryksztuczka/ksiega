import { BuyerNotFoundError } from "@ksiega/domain/accounting/accounting.errors";
import type { Buyer, BuyerId, BuyerListing, SaveBuyerInput } from "@ksiega/domain/accounting/buyer";
import type { UserId } from "@ksiega/domain/identity/user";
import { Context, DateTime, Effect, Layer, Option } from "effect";

import { BuyerStore } from "./buyer.store.ts";
import { InvoiceStore } from "./invoice.store.ts";

const STORE_READS = 2;

export interface BuyerServiceApi {
  readonly list: (ownerId: UserId) => Effect.Effect<ReadonlyArray<BuyerListing>>;
  readonly save: (
    ownerId: UserId,
    input: SaveBuyerInput,
  ) => Effect.Effect<Buyer, BuyerNotFoundError>;
  readonly remove: (ownerId: UserId, id: BuyerId) => Effect.Effect<void, BuyerNotFoundError>;
}

export class BuyerService extends Context.Service<BuyerService, BuyerServiceApi>()(
  "ksiega/core/accounting/BuyerService",
  {
    make: Effect.gen(function* () {
      const buyers = yield* BuyerStore;
      const invoices = yield* InvoiceStore;

      const list = Effect.fn("BuyerService.list")(function* (ownerId: UserId) {
        const [saved, stats] = yield* Effect.all(
          [buyers.listByOwner(ownerId), invoices.statsByBuyer(ownerId)],
          { concurrency: STORE_READS },
        );

        return saved.map((buyer) => {
          const sent = stats.get(buyer.id);

          return {
            buyer,
            invoiceCount: sent?.invoiceCount ?? 0,
            lastInvoiceDate: sent?.lastInvoiceDate ?? null,
          };
        });
      });

      const save = Effect.fn("BuyerService.save")(function* (
        ownerId: UserId,
        input: SaveBuyerInput,
      ) {
        const updatedAt = yield* DateTime.now;
        const saved = yield* buyers.upsert({ ownerId, buyer: input, updatedAt });

        if (Option.isNone(saved)) {
          return yield* new BuyerNotFoundError({ id: input.id });
        }

        return saved.value;
      });

      const remove = Effect.fn("BuyerService.remove")(function* (ownerId: UserId, id: BuyerId) {
        const removed = yield* buyers.remove(ownerId, id);

        if (!removed) {
          return yield* new BuyerNotFoundError({ id });
        }
      });

      return { list, save, remove };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
