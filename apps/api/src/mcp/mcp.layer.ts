import { McpAuthenticationLayer } from "@ksiega/auth";
import { toToolkitHandlers } from "@ksiega/capability";
import { toCodeMode, toCodeModeHandlers } from "@ksiega/capability/code-mode";
import { AccountingToolkit } from "@ksiega/domain/accounting/accounting.contracts";
import { CurrentUser } from "@ksiega/domain/identity/current-user";
import { Layer } from "effect";
import { McpProtocol, McpServer } from "effect/ai";

import { AccountingCapabilities } from "../capabilities/accounting.capabilities.ts";

const McpTransportLayer = McpServer.layerHttpRequestScoped({
  name: "ksiega",
  version: "1.0.0",
  path: "/api/mcp",
  protocols: [McpProtocol.v2026_07_28],
}).pipe(Layer.orDie, Layer.provide(McpAuthenticationLayer));

const AccountingCodeMode = toCodeMode(AccountingCapabilities);

export const McpLayer = Layer.mergeAll(
  McpServer.toolkit(AccountingToolkit).pipe(
    Layer.provide(toToolkitHandlers(AccountingToolkit, AccountingCapabilities, [CurrentUser])),
  ),
  McpServer.toolkit(AccountingCodeMode.toolkit).pipe(
    Layer.provide(toCodeModeHandlers(AccountingCodeMode, [CurrentUser])),
  ),
).pipe(Layer.provide(McpTransportLayer));
