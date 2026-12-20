import { McpAuthenticationLayer } from "@ksiega/auth";
import { toToolkitHandlers } from "@ksiega/capability";
import { toCodeMode, toCodeModeHandlers } from "@ksiega/capability/code-mode";
import type { Sandbox } from "@ksiega/capability/code-mode";
import { AccountingToolkit } from "@ksiega/domain/accounting/accounting.contracts";
import { CurrentUser } from "@ksiega/domain/identity/current-user";
import { Layer, Option } from "effect";
import { McpProtocol, McpServer } from "effect/ai";

import { AccountingCapabilities } from "../capabilities/accounting.capabilities.ts";

const McpTransportLayer = McpServer.layerHttpRequestScoped({
  name: "taxos",
  version: "1.0.0",
  path: "/api/mcp",
  protocols: [McpProtocol.v2026_07_28],
}).pipe(Layer.orDie, Layer.provide(McpAuthenticationLayer));

const AccountingCodeMode = toCodeMode(AccountingCapabilities);

const AccountingToolsLayer = McpServer.toolkit(AccountingToolkit).pipe(
  Layer.provide(toToolkitHandlers(AccountingToolkit, AccountingCapabilities, [CurrentUser])),
);

const CodeModeToolsLayer = McpServer.toolkit(AccountingCodeMode.toolkit).pipe(
  Layer.provide(toCodeModeHandlers(AccountingCodeMode, [CurrentUser])),
);

export const McpLayer = (sandbox: Option.Option<Layer.Layer<Sandbox>>) =>
  Option.match(sandbox, {
    onNone: () => AccountingToolsLayer,
    onSome: (layer) =>
      Layer.merge(AccountingToolsLayer, CodeModeToolsLayer.pipe(Layer.provide(layer))),
  }).pipe(Layer.provide(McpTransportLayer));
