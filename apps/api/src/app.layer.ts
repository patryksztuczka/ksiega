import type { Database as AuthDatabase } from "@alchemy.run/better-auth/Database";
import { Auth, SocialSignIn } from "@ksiega/auth";
import {
  KsefImportService,
  RevenueLedgerService,
  TaxpayerProfileService,
  TaxSummaryService,
} from "@ksiega/core/accounting";
import { TodosService } from "@ksiega/core/todos";
import { AccountingRepositoryLayer, TodoRepositoryLayer } from "@ksiega/database";
import { KsefHttpGateway, WebCryptoSecretCipher } from "@ksiega/ksef";
import { MailpitMailer } from "@ksiega/mail";
import { NbpHttpClient } from "@ksiega/nbp";
import { Config, Effect, Layer } from "effect";
import { FetchHttpClient, HttpMiddleware, HttpRouter, HttpServerRequest } from "effect/http";
import type { SqlClient } from "effect/sql";

import { McpLayer } from "./mcp/mcp.layer.ts";
import { RpcLayer } from "./rpc/rpc.layer.ts";

const AccountingServicesLayer = Layer.mergeAll(
  TaxpayerProfileService.layer,
  RevenueLedgerService.layer,
  TaxSummaryService.layer,
  KsefImportService.layer,
).pipe(
  Layer.provide(AccountingRepositoryLayer),
  Layer.provide(NbpHttpClient.layer()),
  Layer.provide(KsefHttpGateway.layer()),
  Layer.provide(WebCryptoSecretCipher.layerConfig),
  Layer.provide(FetchHttpClient.layer),
);

export const AppLayer = Layer.mergeAll(RpcLayer, McpLayer).pipe(
  Layer.provide(TodosService.layer),
  Layer.provide(TodoRepositoryLayer),
  Layer.provide(AccountingServicesLayer),
);

const isAuthPath = (pathname: string) =>
  pathname === "/api/auth" ||
  pathname.startsWith("/api/auth/") ||
  pathname.startsWith("/.well-known/oauth-") ||
  pathname.startsWith("/.well-known/openid-configuration");

const MailerLayer = Layer.unwrap(
  Effect.map(
    Config.Literals(["mailpit"], "MAIL_TRANSPORT"),
    (transport) => ({ mailpit: MailpitMailer.layerConfig })[transport],
  ),
);

export const AuthLayer = <E, R, DE, DR>(
  auth: Layer.Layer<Auth, E, R>,
  database: Layer.Layer<AuthDatabase, DE, DR>,
) =>
  auth.pipe(
    Layer.provide(database),
    Layer.provide(MailerLayer),
    Layer.provide(SocialSignIn.layerConfig),
  );

export const ApiHandler = <E, R>(sql: Layer.Layer<SqlClient.SqlClient, E, R>) =>
  Effect.gen(function* () {
    const auth = yield* Auth;

    const app = yield* HttpRouter.toHttpEffect(
      AppLayer.pipe(Layer.provide(sql), Layer.provide(SocialSignIn.layerConfig)),
    );

    return {
      fetch: HttpMiddleware.logger(
        Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest;
          const { pathname } = new URL(request.url, "http://localhost");

          return isAuthPath(pathname) ? yield* auth.handle : yield* app;
        }),
      ),
    };
  });
