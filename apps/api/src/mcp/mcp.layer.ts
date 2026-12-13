import { McpAuthenticationLayer } from "@ksiega/auth";
import { toToolkitHandlers } from "@ksiega/capability";
import { toCodeMode, toCodeModeHandlers } from "@ksiega/capability/code-mode";
import { CurrentUser } from "@ksiega/domain/identity/current-user";
import { TodosToolkit } from "@ksiega/domain/todos/todos.contracts";
import { Layer } from "effect";
import { McpProtocol, McpServer } from "effect/ai";

import { TodosCapabilities } from "../capabilities/todos.capabilities.ts";

const McpTransportLayer = McpServer.layerHttpRequestScoped({
  name: "ksiega",
  version: "1.0.0",
  path: "/api/mcp",
  protocols: [McpProtocol.v2026_07_28],
}).pipe(Layer.orDie, Layer.provide(McpAuthenticationLayer));

const TodosCodeMode = toCodeMode(TodosCapabilities);

export const McpLayer = Layer.mergeAll(
  McpServer.toolkit(TodosToolkit).pipe(
    Layer.provide(toToolkitHandlers(TodosToolkit, TodosCapabilities, [CurrentUser])),
  ),
  McpServer.toolkit(TodosCodeMode.toolkit).pipe(
    Layer.provide(toCodeModeHandlers(TodosCodeMode, [CurrentUser])),
  ),
).pipe(Layer.provide(McpTransportLayer));
