import { assert, describe, it } from "@effect/vitest";
import { Auth, SocialSignIn } from "@ksiega/auth";
import {
  BuyerService,
  InvoiceService,
  KsefImportService,
  RevenueLedgerService,
  TaxpayerProfileService,
  TaxSummaryService,
} from "@ksiega/core/accounting";
import { TaxYear } from "@ksiega/domain/accounting/zus-payment";
import { AppRpcs } from "@ksiega/domain/rpcs";
import { Cause, Effect, Layer, Logger, Option, Predicate, Redacted } from "effect";
import { HttpClient, HttpClientResponse, HttpRouter, HttpServer } from "effect/http";
import { RpcClient, RpcSerialization } from "effect/rpc";

import { RpcLayer } from "./rpc.layer.ts";

interface LoggedError {
  readonly message: unknown;
  readonly cause: string;
}

const rpcClientFor = (
  sessionOf: typeof Auth.Service.sessionOf,
  logged: Array<LoggedError>,
  social = SocialSignIn.layer({ github: Option.none(), google: Option.none() }),
) =>
  Effect.gen(function* () {
    const capture = Logger.make(({ message, cause }) => {
      if (Cause.hasFails(cause) || Cause.hasDies(cause)) {
        logged.push({ message, cause: Cause.pretty(cause) });
      }
    });

    const { handler, dispose } = HttpRouter.toWebHandler(
      RpcLayer.pipe(
        Layer.provide(Layer.mock(TaxpayerProfileService)({ get: () => Effect.succeed(null) })),
        Layer.provide(Layer.mock(RevenueLedgerService)({ list: () => Effect.succeed([]) })),
        Layer.provide(Layer.mock(TaxSummaryService)({ listZusPayments: () => Effect.succeed([]) })),
        Layer.provide(
          Layer.mock(KsefImportService)({
            getConnection: () => Effect.succeed({ connection: null, encryptionConfigured: false }),
          }),
        ),
        Layer.provide(Layer.mock(BuyerService)({ list: () => Effect.succeed([]) })),
        Layer.provide(Layer.mock(InvoiceService)({ list: () => Effect.succeed([]) })),
        Layer.provide(social),
        Layer.provide(Layer.mock(Auth)({ sessionOf, mcpResourceServer: Option.none() })),
        Layer.provide(HttpServer.layerServices),
        Layer.provide(Logger.layer([capture])),
      ),
      { disableLogger: true },
    );

    yield* Effect.addFinalizer(() => Effect.promise(dispose));

    const httpClient = Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make((request, url) => {
        const init: RequestInit = Predicate.isTagged(request.body, "Uint8Array")
          ? {
              method: request.method,
              headers: request.headers,
              body: new Uint8Array(request.body.body),
            }
          : {
              method: request.method,
              headers: request.headers,
            };

        return Effect.promise(() => handler(new Request(url, init))).pipe(
          Effect.map((response) => HttpClientResponse.fromWeb(request, response)),
        );
      }),
    );

    const protocol = RpcClient.layerProtocolHttp({ url: "http://localhost/api/rpc" }).pipe(
      Layer.provide([httpClient, RpcSerialization.layerNdjson]),
    );

    return yield* RpcClient.make(AppRpcs).pipe(Effect.provide(protocol));
  });

describe("RpcLayer", () => {
  it.effect("answers healthCheck and signInMethods without a session", () =>
    Effect.gen(function* () {
      const logged: Array<LoggedError> = [];

      const client = yield* rpcClientFor(
        () => Effect.succeed(null),
        logged,
        SocialSignIn.layer({
          github: Option.some({ clientId: "id", clientSecret: Redacted.make("secret") }),
          google: Option.none(),
        }),
      );

      const health = yield* client.healthCheck();
      const methods = yield* client.signInMethods();

      assert.deepStrictEqual(health, { status: "ok" });
      assert.strictEqual(methods.emailVerificationRequired, true);
      assert.deepStrictEqual(methods.socialProviders, ["github"]);
      assert.deepStrictEqual(logged, []);
    }),
  );

  it.effect(
    "fails with AuthenticationUnavailableError and logs why when the session cannot be read",
    () =>
      Effect.gen(function* () {
        const logged: Array<LoggedError> = [];

        const client = yield* rpcClientFor(
          () => Effect.die(new Error("Failed to decrypt private key")),
          logged,
        );

        const error = yield* client
          .listRevenueEntries({ year: TaxYear.make(2026) })
          .pipe(Effect.flip);

        assert.strictEqual(error._tag, "AuthenticationUnavailableError");
        assert.strictEqual(logged.length, 1);
        assert.include(logged[0]?.cause ?? "", "Failed to decrypt private key");
      }),
  );

  it.effect("fails with UnauthorizedError and logs nothing when there is simply no session", () =>
    Effect.gen(function* () {
      const logged: Array<LoggedError> = [];
      const client = yield* rpcClientFor(() => Effect.succeed(null), logged);

      const error = yield* client
        .listRevenueEntries({ year: TaxYear.make(2026) })
        .pipe(Effect.flip);

      assert.strictEqual(error._tag, "UnauthorizedError");
      assert.deepStrictEqual(logged, []);
    }),
  );
});
