import type { Database as AuthDatabase } from "@alchemy.run/better-auth/Database";
import { Auth, SocialSignIn } from "@ksiega/auth";
import type { Sandbox } from "@ksiega/capability/code-mode";
import {
  BuyerService,
  InvoiceService,
  KsefImportService,
  RevenueLedgerService,
  TaxpayerProfileService,
  TaxSummaryService,
} from "@ksiega/core/accounting";
import { AccountingRepositoryLayer } from "@ksiega/database";
import { KsefHttpGateway, WebCryptoSecretCipher } from "@ksiega/ksef";
import { CloudflareEmailMailer, MailpitMailer } from "@ksiega/mail";
import type { CloudflareEmailBinding } from "@ksiega/mail";
import { NbpHttpClient } from "@ksiega/nbp";
import { Config, Effect, Layer, Option } from "effect";
import { FetchHttpClient, HttpMiddleware, HttpRouter, HttpServerRequest } from "effect/http";
import type { SqlClient } from "effect/sql";

import { McpLayer } from "./mcp/mcp.layer.ts";
import { RpcLayer } from "./rpc/rpc.layer.ts";

const AccountingServicesLayer = Layer.mergeAll(
  TaxpayerProfileService.layer,
  RevenueLedgerService.layer,
  TaxSummaryService.layer,
  KsefImportService.layer,
  BuyerService.layer,
  InvoiceService.layer,
).pipe(
  Layer.provide(AccountingRepositoryLayer),
  Layer.provide(NbpHttpClient.layer()),
  Layer.provide(KsefHttpGateway.layer()),
  Layer.provide(WebCryptoSecretCipher.layerConfig),
  Layer.provide(FetchHttpClient.layer),
);

export const AppLayer = (sandbox: Option.Option<Layer.Layer<Sandbox>>) =>
  Layer.mergeAll(RpcLayer, McpLayer(sandbox)).pipe(Layer.provide(AccountingServicesLayer));

const isAuthPath = (pathname: string) =>
  pathname === "/api/auth" ||
  pathname.startsWith("/api/auth/") ||
  pathname.startsWith("/.well-known/oauth-") ||
  pathname.startsWith("/.well-known/openid-configuration");

const MailTransport = Config.Literals(["mailpit", "cloudflare-email"], "MAIL_TRANSPORT");

const MailerLayer = Layer.unwrap(
  Effect.map(
    MailTransport,
    (transport) =>
      ({
        mailpit: MailpitMailer.layerConfig,
        "cloudflare-email": CloudflareEmailMailer.layerConfig,
      })[transport],
  ),
);

export const MailSendingDomain = Effect.gen(function* () {
  const transport = yield* MailTransport;

  return transport === "cloudflare-email"
    ? Option.some(yield* CloudflareEmailMailer.sendingDomainConfig)
    : Option.none();
});

export const AuthLayer = <E, R, DE, DR, BE, BR>(
  auth: Layer.Layer<Auth, E, R>,
  database: Layer.Layer<AuthDatabase, DE, DR>,
  emailBinding: Layer.Layer<CloudflareEmailBinding, BE, BR>,
) =>
  auth.pipe(
    Layer.provide(database),
    Layer.provide(MailerLayer.pipe(Layer.provide(emailBinding))),
    Layer.provide(SocialSignIn.layerConfig),
  );

export const ApiHandler = <E, R>(
  sql: Layer.Layer<SqlClient.SqlClient, E, R>,
  sandbox: Option.Option<Layer.Layer<Sandbox>>,
) =>
  Effect.gen(function* () {
    const auth = yield* Auth;

    const app = yield* HttpRouter.toHttpEffect(
      AppLayer(sandbox).pipe(Layer.provide(sql), Layer.provide(SocialSignIn.layerConfig)),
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
