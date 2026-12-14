import { assert, describe, it } from "@effect/vitest";
import { Invoice, InvoiceId } from "@ksiega/domain/accounting/invoice";
import type { InvoiceDraftContent } from "@ksiega/domain/accounting/invoice";
import { CurrencyCode } from "@ksiega/domain/accounting/money";
import { DateTime, Deferred, Effect, Layer, Ref } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";

import { clientLayer } from "../atom-runtime/index.ts";
import { McpClientDirectory, SignInMethodsClient } from "../identity/index.ts";
import { AccountingClient } from "./accounting-client.ts";
import { saveInvoiceDraft } from "./accounting.atoms.ts";

const emptyContent: InvoiceDraftContent = {
  number: null,
  issueDate: null,
  saleDate: null,
  paymentDueDate: null,
  lumpSumRate: null,
  vatTreatment: null,
  currency: CurrencyCode.make("PLN"),
  buyerId: null,
  buyer: { name: null, taxIdentifier: null, address: null, email: null },
  items: [],
  notes: null,
  paidOn: null,
};

const slowDraft = InvoiceId.make("11111111-1111-4111-8111-111111111111");

const quickDraft = InvoiceId.make("22222222-2222-4222-8222-222222222222");

describe("saveInvoiceDraft", () => {
  it.effect("lets a slow save of one draft finish while another draft is saved", () =>
    Effect.gen(function* () {
      const saved = yield* Ref.make<ReadonlyArray<InvoiceId>>([]);
      const slowSaveMayFinish = yield* Deferred.make<void>();

      const layer = Layer.mergeAll(
        Layer.mock(AccountingClient, {
          saveInvoiceDraft: (id, content) =>
            (id === slowDraft ? Deferred.await(slowSaveMayFinish) : Effect.void).pipe(
              Effect.andThen(Ref.update(saved, (ids) => [...ids, id])),
              Effect.as(
                Invoice.cases.Draft.make({
                  id,
                  revision: 1,
                  content,
                  rejection: null,
                  updatedAt: DateTime.makeUnsafe("2026-12-14T10:00:00Z"),
                }),
              ),
            ),
        }),
        Layer.mock(SignInMethodsClient, {}),
        Layer.mock(McpClientDirectory, {}),
      );

      const registry = AtomRegistry.make({
        initialValues: [Atom.initialValue(clientLayer, layer)],
      });

      registry.set(saveInvoiceDraft(slowDraft), { content: emptyContent, delayMs: 0 });
      registry.set(saveInvoiceDraft(quickDraft), { content: emptyContent, delayMs: 0 });

      yield* AtomRegistry.getResult(registry, saveInvoiceDraft(quickDraft), {
        suspendOnWaiting: true,
      });
      yield* Deferred.succeed(slowSaveMayFinish, undefined);
      yield* AtomRegistry.getResult(registry, saveInvoiceDraft(slowDraft), {
        suspendOnWaiting: true,
      });

      assert.deepStrictEqual(yield* Ref.get(saved), [quickDraft, slowDraft]);
    }),
  );
});
