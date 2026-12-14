import { assert, layer } from "@effect/vitest";
import { Buyer, BuyerId, BuyerName } from "@ksiega/domain/accounting/buyer";
import type { SaveBuyerInput } from "@ksiega/domain/accounting/buyer";
import { IsoDate } from "@ksiega/domain/accounting/money";
import { UserId } from "@ksiega/domain/identity/user";
import { DateTime, Effect, Layer } from "effect";

import { BuyerService } from "./buyer.service.ts";
import { BuyerStore } from "./buyer.store.ts";
import { address, polishNip } from "./invoice.samples.ts";
import { InvoiceStore } from "./invoice.store.ts";

const alice = UserId.make("user-alice");

const acmeId = BuyerId.make("11111111-1111-4111-8111-111111111111");

const zetaId = BuyerId.make("22222222-2222-4222-8222-222222222222");

const input = (id: BuyerId, name: string): SaveBuyerInput => ({
  id,
  name: BuyerName.make(name),
  taxIdentifier: polishNip("1132191233"),
  address: address("PL", "ul. Długa 5", "31-147", "Kraków"),
  email: null,
});

const savedAt = DateTime.makeUnsafe("2026-12-01T09:00:00.000Z");

const acme = new Buyer({ ...input(acmeId, "Acme sp. z o.o."), updatedAt: savedAt });

const zeta = new Buyer({ ...input(zetaId, "Zeta S.A."), updatedAt: savedAt });

const BuyersSaved = Layer.mock(BuyerStore)({
  listByOwner: (ownerId) => Effect.succeed(ownerId === alice ? [acme, zeta] : []),
  upsert: ({ buyer, updatedAt }) => Effect.succeedSome(new Buyer({ ...buyer, updatedAt })),
  remove: () => Effect.succeed(true),
});

const AcmeInvoicedTwice = Layer.mock(InvoiceStore)({
  statsByBuyer: () =>
    Effect.succeed(
      new Map([[acmeId, { invoiceCount: 2, lastInvoiceDate: IsoDate.make("2026-12-02") }]]),
    ),
});

layer(BuyerService.layer.pipe(Layer.provide(BuyersSaved), Layer.provide(AcmeInvoicedTwice)))(
  "BuyerService",
  (it) => {
    it.effect("lists each Buyer with its number of sent invoices and the date of the last", () =>
      Effect.gen(function* () {
        const buyers = yield* BuyerService;

        assert.deepStrictEqual(yield* buyers.list(alice), [
          { buyer: acme, invoiceCount: 2, lastInvoiceDate: IsoDate.make("2026-12-02") },
          { buyer: zeta, invoiceCount: 0, lastInvoiceDate: null },
        ]);
      }),
    );

    it.effect("saves a Buyer with the time of the save", () =>
      Effect.gen(function* () {
        const buyers = yield* BuyerService;

        const saved = yield* buyers.save(alice, input(zetaId, "Zeta Group S.A."));

        assert.strictEqual(saved.name, "Zeta Group S.A.");
        assert.deepStrictEqual(saved.updatedAt, yield* DateTime.now);
      }),
    );

    it.effect("removes a Buyer", () =>
      Effect.gen(function* () {
        const buyers = yield* BuyerService;

        assert.isUndefined(yield* buyers.remove(alice, acmeId));
      }),
    );
  },
);

const BuyerOfAnotherOwner = Layer.mock(BuyerStore)({
  upsert: () => Effect.succeedNone,
  remove: () => Effect.succeed(false),
});

layer(
  BuyerService.layer.pipe(
    Layer.provide(BuyerOfAnotherOwner),
    Layer.provide(Layer.mock(InvoiceStore)({})),
  ),
)("BuyerService when the id is not the owner's Buyer", (it) => {
  it.effect("refuses to save with BuyerNotFoundError", () =>
    Effect.gen(function* () {
      const buyers = yield* BuyerService;

      const error = yield* buyers.save(alice, input(acmeId, "Hijacked")).pipe(Effect.flip);

      assert.strictEqual(error._tag, "BuyerNotFoundError");
      assert.strictEqual(error.id, acmeId);
    }),
  );

  it.effect("refuses to remove with BuyerNotFoundError", () =>
    Effect.gen(function* () {
      const buyers = yield* BuyerService;

      const error = yield* buyers.remove(alice, acmeId).pipe(Effect.flip);

      assert.strictEqual(error._tag, "BuyerNotFoundError");
      assert.strictEqual(error.id, acmeId);
    }),
  );
});
