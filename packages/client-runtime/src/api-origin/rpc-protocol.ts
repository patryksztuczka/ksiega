import { Effect, Layer } from "effect";
import { RpcClient, RpcSerialization } from "effect/rpc";

import { ApiOrigin } from "./api-origin.ts";

export const RpcProtocolLayer = Layer.unwrap(
  Effect.gen(function* () {
    const { origin } = yield* ApiOrigin;

    return RpcClient.layerProtocolHttp({ url: new URL("/api/rpc", origin).href });
  }),
).pipe(Layer.provide(RpcSerialization.layerNdjson));
