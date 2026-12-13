import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Predicate, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { Atom, AtomRegistry } from "effect/reactivity";

import { AccountingRpcClientLayer, taxpayerProfile } from "../accounting/index.ts";
import { ApiOrigin } from "../api-origin/index.ts";
import { clientLayer } from "../atom-runtime/index.ts";
import { McpClientDirectoryLayer, SignInMethodsRpcClientLayer } from "../identity/index.ts";
import { onSessionExpired, sessionExpiries } from "./session-expiry.ts";

const RequestIdEnvelope = Schema.fromJsonString(
  Schema.Struct({ id: Schema.Union([Schema.String, Schema.Finite]) }),
);

const rpcAnswering = (exitJson: string) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) =>
      Effect.gen(function* () {
        const raw = Predicate.isTagged(request.body, "Uint8Array")
          ? new TextDecoder().decode(request.body.body).trim()
          : "";

        const { id } = yield* Schema.decodeEffect(RequestIdEnvelope)(raw).pipe(Effect.orDie);
        const body = `{"_tag":"Exit","requestId":${JSON.stringify(id)},"exit":${exitJson}}\n`;

        return HttpClientResponse.fromWeb(
          request,
          new Response(body, { status: 200, headers: { "content-type": "application/x-ndjson" } }),
        );
      }),
    ),
  );

const registryAnswering = (exitJson: string) =>
  Effect.acquireRelease(
    Effect.sync(() =>
      AtomRegistry.make({
        initialValues: [
          Atom.initialValue(
            clientLayer,
            Layer.mergeAll(
              AccountingRpcClientLayer,
              SignInMethodsRpcClientLayer,
              McpClientDirectoryLayer,
            ).pipe(Layer.provide([ApiOrigin.layer("http://api.test"), rpcAnswering(exitJson)])),
          ),
        ],
      }),
    ),
    (registry) => Effect.sync(() => registry.dispose()),
  );

const UNAUTHORIZED_EXIT =
  '{"_tag":"Failure","cause":[{"_tag":"Fail","error":{"_tag":"UnauthorizedError"}}]}';

describe("sessionExpiries", () => {
  it.effect("counts a session the api refused, whichever atom made the call", () =>
    Effect.gen(function* () {
      const registry = yield* registryAnswering(UNAUTHORIZED_EXIT);

      registry.mount(sessionExpiries);

      const error = yield* AtomRegistry.getResult(registry, taxpayerProfile).pipe(Effect.flip);

      assert.strictEqual(error._tag, "UnauthorizedError");
      assert.strictEqual(registry.get(sessionExpiries), 1);
    }),
  );

  it.effect("tells a watcher once per refused session", () =>
    Effect.gen(function* () {
      const registry = yield* registryAnswering(UNAUTHORIZED_EXIT);
      const heard: Array<true> = [];

      yield* Effect.acquireRelease(
        Effect.sync(() => onSessionExpired(registry, () => heard.push(true))),
        (unsubscribe) => Effect.sync(unsubscribe),
      );

      yield* AtomRegistry.getResult(registry, taxpayerProfile).pipe(Effect.flip);

      assert.deepStrictEqual(heard, [true]);
    }),
  );

  it.effect("stays put when the api answers", () =>
    Effect.gen(function* () {
      const registry = yield* registryAnswering('{"_tag":"Success","value":{"profile":null}}');

      yield* AtomRegistry.getResult(registry, taxpayerProfile);

      assert.strictEqual(registry.get(sessionExpiries), 0);
    }),
  );
});
