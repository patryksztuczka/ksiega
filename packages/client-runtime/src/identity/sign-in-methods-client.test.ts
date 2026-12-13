import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Predicate, Ref, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import { ApiOrigin } from "../api-origin/index.ts";
import { SignInMethodsClient, SignInMethodsRpcClientLayer } from "./sign-in-methods-client.ts";

const RequestEnvelope = Schema.fromJsonString(
  Schema.Struct({
    id: Schema.Union([Schema.String, Schema.Finite]),
    tag: Schema.String,
  }),
);

describe("SignInMethodsRpcClientLayer", () => {
  it.effect("reads the sign-in methods over RPC from the api origin", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<{ readonly url: string; readonly tag: string }>>(
        [],
      );

      const api = Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request, url) =>
          Effect.gen(function* () {
            const raw = Predicate.isTagged(request.body, "Uint8Array")
              ? new TextDecoder().decode(request.body.body).trim()
              : "";

            const envelope = yield* Schema.decodeEffect(RequestEnvelope)(raw).pipe(Effect.orDie);

            yield* Ref.update(calls, (seen) => [...seen, { url: url.href, tag: envelope.tag }]);

            const body = `{"_tag":"Exit","requestId":${JSON.stringify(envelope.id)},"exit":{"_tag":"Success","value":{"emailVerificationRequired":true,"socialProviders":["github"]}}}\n`;

            return HttpClientResponse.fromWeb(
              request,
              new Response(body, {
                status: 200,
                headers: { "content-type": "application/x-ndjson" },
              }),
            );
          }),
        ),
      );

      const methods = yield* SignInMethodsClient.use((client) => client.list).pipe(
        Effect.provide(
          SignInMethodsRpcClientLayer.pipe(
            Layer.provide([ApiOrigin.layer("http://api.test"), api]),
          ),
        ),
      );

      assert.deepStrictEqual(yield* Ref.get(calls), [
        { url: "http://api.test/api/rpc/", tag: "signInMethods" },
      ]);
      assert.deepStrictEqual(methods.socialProviders, ["github"]);
    }),
  );
});
