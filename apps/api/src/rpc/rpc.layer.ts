import { RpcAuthenticationLayer } from "@ksiega/auth";
import { toRpcHandlers } from "@ksiega/capability";
import { AccountingRpcs } from "@ksiega/domain/accounting/accounting.contracts";
import { AppRpcs } from "@ksiega/domain/rpcs";
import { TodosRpcs } from "@ksiega/domain/todos/todos.contracts";
import { Layer } from "effect";
import { RpcSerialization, RpcServer } from "effect/rpc";

import { AccountingCapabilities } from "../capabilities/accounting.capabilities.ts";
import { TodosCapabilities } from "../capabilities/todos.capabilities.ts";
import { HealthRpcLayer } from "./health.rpc.ts";
import { SignInMethodsRpcLayer } from "./sign-in-methods.rpc.ts";

export const RpcLayer = RpcServer.layerHttp({
  group: AppRpcs,
  path: "/api/rpc",
  protocol: "http",
}).pipe(
  Layer.provide([
    HealthRpcLayer,
    SignInMethodsRpcLayer,
    toRpcHandlers(TodosRpcs, TodosCapabilities),
    toRpcHandlers(AccountingRpcs, AccountingCapabilities),
    RpcAuthenticationLayer,
    RpcSerialization.layerNdjson,
  ]),
);
