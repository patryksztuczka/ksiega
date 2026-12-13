import { assert, describe, it } from "@effect/vitest";
import { NbpRateProvider } from "@ksiega/core/accounting";
import { CurrencyCode, IsoDate } from "@ksiega/domain/accounting/money";
import { Effect, Layer, Ref } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import { NbpHttpClient } from "./nbp-http-client.ts";

describe("NbpHttpClient", () => {
  it.effect("picks the latest published Table A rate strictly preceding revenueDate", () =>
    Effect.gen(function* () {
      const requestedUrls = yield* Ref.make<ReadonlyArray<string>>([]);

      const mockHttp = Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request, url) =>
          Ref.update(requestedUrls, (urls) => [...urls, url.toString()]).pipe(
            Effect.as(
              HttpClientResponse.fromWeb(
                request,
                new Response(
                  JSON.stringify({
                    table: "A",
                    currency: "euro",
                    code: "EUR",
                    rates: [
                      { no: "240/A/NBP/2026", effectiveDate: "2026-12-10", mid: 4.4515 },
                      { no: "241/A/NBP/2026", effectiveDate: "2026-12-11", mid: 4.4788 },
                    ],
                  }),
                  { status: 200, headers: { "content-type": "application/json" } },
                ),
              ),
            ),
          ),
        ),
      );

      const quote = yield* NbpRateProvider.use((provider) =>
        provider.getPrecedingBusinessDayRate(CurrencyCode.make("EUR"), IsoDate.make("2026-12-13")),
      ).pipe(Effect.provide(NbpHttpClient.layer().pipe(Layer.provide(mockHttp))));

      assert.strictEqual(quote.exchangeRateScaled, 44_788);
      assert.strictEqual(quote.tableNumber, "241/A/NBP/2026");
      assert.strictEqual(quote.effectiveDate, "2026-12-11");
      assert.deepStrictEqual(yield* Ref.get(requestedUrls), [
        "https://api.nbp.pl/api/exchangerates/rates/a/eur/2026-11-29/2026-12-12/?format=json",
      ]);
    }),
  );

  it.effect("returns NbpRateUnavailableError on HTTP 404 without retrying", () =>
    Effect.gen(function* () {
      const mockHttp = Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request) =>
          Effect.succeed(
            HttpClientResponse.fromWeb(request, new Response("Not Found", { status: 404 })),
          ),
        ),
      );

      const error = yield* NbpRateProvider.use((provider) =>
        provider.getPrecedingBusinessDayRate(CurrencyCode.make("XYZ"), IsoDate.make("2026-12-13")),
      ).pipe(Effect.provide(NbpHttpClient.layer().pipe(Layer.provide(mockHttp))), Effect.flip);

      assert.strictEqual(error._tag, "NbpRateUnavailableError");
      assert.include(error.reason, "404");
    }),
  );
});
