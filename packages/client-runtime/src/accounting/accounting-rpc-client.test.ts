import { assert, describe, it } from "@effect/vitest";
import { TaxYear } from "@ksiega/domain/accounting/zus-payment";
import { Effect, Layer, Ref } from "effect";
import { HttpClient, HttpClientError } from "effect/http";
import { AtomRegistry } from "effect/reactivity";

import { ApiOrigin } from "../api-origin/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { AccountingClient } from "./accounting-client.ts";
import { AccountingRpcClientLayer } from "./accounting-rpc-client.ts";

describe("AccountingRpcClientLayer", () => {
  it.effect(
    "calls /api/rpc on the api origin and fails with AccountingUnavailableError when unreachable",
    () =>
      Effect.gen(function* () {
        const urls = yield* Ref.make<ReadonlyArray<string>>([]);

        const unreachableHttp = Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make((request, url) =>
            Ref.update(urls, (seen) => [...seen, url.toString()]).pipe(
              Effect.andThen(
                Effect.fail(
                  new HttpClientError.HttpClientError({
                    reason: new HttpClientError.TransportError({
                      request,
                      cause: new Error("offline"),
                    }),
                  }),
                ),
              ),
            ),
          ),
        );

        const error = yield* AccountingClient.use((client) =>
          client.listRevenueEntries(TaxYear.make(2026)),
        ).pipe(
          Effect.provide(
            AccountingRpcClientLayer.pipe(
              Layer.provide(ApiOrigin.layer("http://api.test")),
              Layer.provide(unreachableHttp),
              Layer.provide(SessionExpiry.layer.pipe(Layer.provide(AtomRegistry.layer))),
            ),
          ),
          Effect.flip,
        );

        assert.strictEqual(error._tag, "AccountingUnavailableError");
        assert.deepStrictEqual(yield* Ref.get(urls), ["http://api.test/api/rpc/"]);
      }),
  );
});
