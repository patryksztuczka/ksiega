import { AccountingRpcClientLayer } from "@ksiega/client-runtime/accounting";
import { ApiOrigin } from "@ksiega/client-runtime/api-origin";
import { clientLayer } from "@ksiega/client-runtime/atom-runtime";
import type { ClientLayer } from "@ksiega/client-runtime/atom-runtime";
import {
  McpClientDirectoryLayer,
  SignInMethodsRpcClientLayer,
} from "@ksiega/client-runtime/identity";
import { Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { Atom } from "effect/reactivity";

const WebClientLayer: ClientLayer = Layer.mergeAll(
  AccountingRpcClientLayer,
  SignInMethodsRpcClientLayer,
  McpClientDirectoryLayer,
).pipe(
  Layer.provide(ApiOrigin.layer(globalThis.location.origin)),
  Layer.provide(FetchHttpClient.layer),
);

export const clientAtoms = [Atom.initialValue(clientLayer, WebClientLayer)];
