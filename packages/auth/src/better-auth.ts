import { BetterAuth } from "@alchemy.run/better-auth";
import { mcp } from "@better-auth/mcp";
import { Mailer, signInCode } from "@ksiega/core/mail";
import type { MailerApi } from "@ksiega/core/mail";
import { User, UserId } from "@ksiega/domain/identity/user";
import { RuntimeContext } from "alchemy";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { getDpopJktFromPayload, verifyJwsAccessToken } from "better-auth/oauth2";
import { emailOTP, jwt } from "better-auth/plugins";
import { Config, Context, Effect, Layer, Option, Redacted, Schema } from "effect";
import type { Headers } from "effect/http";

import {
  AccessTokenUserNotFoundError,
  AccessTokenVerificationUnavailableError,
  InvalidAccessTokenError,
  SenderConstrainedAccessTokenError,
} from "./access-token.errors.ts";
import type { AccessTokenError } from "./access-token.errors.ts";
import { SocialSignIn } from "./social-sign-in.ts";
import type { OAuthCredentials } from "./social-sign-in.ts";

const providerOptions = (credentials: Option.Option<OAuthCredentials>) =>
  Option.match(credentials, {
    onNone: () => ({ enabled: false, clientId: "", clientSecret: "" }),
    onSome: ({ clientId, clientSecret }) => ({
      enabled: true,
      clientId,
      clientSecret: Redacted.value(clientSecret),
    }),
  });

const SIGN_IN_CODE_MINUTES = 10;

const CLIENT_ADDRESS_HEADERS = ["cf-connecting-ip", "x-forwarded-for"];

const SIGN_IN_CODE_NOT_SENT = {
  code: "SIGN_IN_CODE_NOT_SENT",
  message: "The sign-in code could not be sent to this address",
};

const PASSWORD_PATHS = [
  "/change-password",
  "/request-password-reset",
  "/reset-password",
  "/email-otp/request-password-reset",
  "/email-otp/reset-password",
  "/forget-password/email-otp",
];

const trustedOriginsFrom = (value: string) =>
  value
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin !== "");

const MCP_PATH = "/api/mcp";

const mcpPlugins = (resource: string) => [
  jwt({ schema: { jwks: { modelName: "jwks" } } }),
  mcp({
    loginPage: "/sign-in",
    consentPage: "/oauth/consent",
    resource,
    allowDynamicClientRegistration: true,
    allowUnauthenticatedClientRegistration: true,
    clientRegistrationDefaultApplicationType: "infer",
    schema: {
      oauthClient: { modelName: "oauthClients" },
      oauthResource: { modelName: "oauthResources" },
      oauthClientResource: { modelName: "oauthClientResources" },
      oauthRefreshToken: { modelName: "oauthRefreshTokens" },
      oauthAccessToken: { modelName: "oauthAccessTokens" },
      oauthConsent: { modelName: "oauthConsents" },
      oauthClientAssertion: { modelName: "oauthClientAssertions" },
    },
  }),
];

const AccessTokenSubject = Schema.Struct({ sub: Schema.String });

export interface McpResourceServerApi {
  readonly resource: string;
  readonly accessTokenUserOf: (token: string) => Effect.Effect<User, AccessTokenError>;
}

const makeAuth = Effect.fnUntraced(function* () {
  const baseURL = yield* Config.String("AUTH_BASE_URL").pipe(Config.option);
  const trustedOrigins = yield* Config.String("AUTH_TRUSTED_ORIGINS").pipe(Config.withDefault(""));
  const environment = yield* Config.String("APP_ENV").pipe(Config.withDefault("development"));
  const social = yield* SocialSignIn;
  const mailer: MailerApi = yield* Mailer;
  const context = yield* Effect.context<never>();
  const deliveries = new WeakMap<Request, Promise<boolean>>();

  const sendSignInCode = (email: string, code: string) =>
    mailer
      .send({
        to: { email, name: "" },
        ...signInCode({ code, validMinutes: SIGN_IN_CODE_MINUTES }),
      })
      .pipe(
        Effect.tapError((error) =>
          Effect.logError("account mail failed").pipe(Effect.annotateLogs("reason", error.reason)),
        ),
        Effect.isSuccess,
      );

  const signInWithCode = emailOTP({
    expiresIn: SIGN_IN_CODE_MINUTES * 60,
    storeOTP: "hashed",
    sendVerificationOTP: async ({ email, otp, type }, endpoint) => {
      if (type !== "sign-in") return;

      // BRIDGE: better-auth takes a Promise from its mail callback and answers without waiting for it
      const delivery = Effect.runPromiseWith(context)(sendSignInCode(email, otp));

      if (endpoint?.request !== undefined) deliveries.set(endpoint.request, delivery);

      await delivery;
    },
  });

  const refuseUndeliveredCode = createAuthMiddleware(async (endpoint) => {
    const delivery = endpoint.request === undefined ? undefined : deliveries.get(endpoint.request);

    if (delivery !== undefined && !(await delivery)) {
      throw APIError.from("SERVICE_UNAVAILABLE", SIGN_IN_CODE_NOT_SENT);
    }
  });

  const mcpResource = Option.map(baseURL, (origin) => new URL(MCP_PATH, origin).href);

  const betterAuth = yield* BetterAuth({
    basePath: "/api/auth",
    baseURL: Option.getOrUndefined(baseURL),
    trustedOrigins: trustedOriginsFrom(trustedOrigins),
    disabledPaths: ["/token", ...PASSWORD_PATHS],
    advanced: { ipAddress: { ipAddressHeaders: CLIENT_ADDRESS_HEADERS } },
    rateLimit: { enabled: environment === "production" },
    hooks: { after: refuseUndeliveredCode },
    plugins: [
      signInWithCode,
      ...Option.match(mcpResource, { onNone: () => [], onSome: mcpPlugins }),
    ],
    user: { modelName: "users" },
    session: { modelName: "sessions" },
    account: { modelName: "accounts" },
    verification: { modelName: "verifications" },
    socialProviders: {
      github: providerOptions(social.github),
      google: providerOptions(social.google),
    },
  });

  const accessTokenUserOf = (resource: string) =>
    Effect.fn("Auth.accessTokenUserOf")(function* (token: string) {
      const instance = yield* betterAuth.auth;

      const context = yield* Effect.tryPromise({
        try: () => instance.$context,
        catch: (cause) =>
          new AccessTokenVerificationUnavailableError({ operation: "readIssuer", cause }),
      });

      const keys = yield* betterAuth.api
        .getJwks()
        .pipe(
          Effect.mapError(
            (cause) =>
              new AccessTokenVerificationUnavailableError({ operation: "readKeys", cause }),
          ),
        );

      const claims = yield* Effect.tryPromise({
        try: () =>
          verifyJwsAccessToken(token, {
            jwksFetch: () => Promise.resolve(keys),
            verifyOptions: {
              issuer: context.baseURL,
              audience: resource,
              requiredClaims: ["azp"],
            },
          }),
        catch: (cause) => new InvalidAccessTokenError({ cause }),
      });

      if (getDpopJktFromPayload(claims) !== undefined) {
        return yield* new SenderConstrainedAccessTokenError();
      }

      const { sub } = yield* Schema.decodeUnknownEffect(AccessTokenSubject)(claims).pipe(
        Effect.mapError((cause) => new InvalidAccessTokenError({ cause })),
      );

      const user = yield* Effect.tryPromise({
        try: () => context.internalAdapter.findUserById(sub),
        catch: (cause) =>
          new AccessTokenVerificationUnavailableError({ operation: "findUser", cause }),
      });

      if (user === null) {
        return yield* new AccessTokenUserNotFoundError({ userId: UserId.make(sub) });
      }

      return new User({ id: UserId.make(user.id), name: user.name, email: user.email });
    }, Effect.provide(RuntimeContext.phantom));

  const mcpResourceServer = Option.map(mcpResource, (resource): McpResourceServerApi => ({
    resource,
    accessTokenUserOf: accessTokenUserOf(resource),
  }));

  return {
    handle: betterAuth.fetch.pipe(Effect.provide(RuntimeContext.phantom)),
    mcpResourceServer,
    sessionOf: (headers: Headers.Headers) =>
      betterAuth
        .getSession(new globalThis.Headers(Object.entries(headers)))
        .pipe(Effect.provide(RuntimeContext.phantom)),
  };
});

export class Auth extends Context.Service<Auth, Effect.Success<ReturnType<typeof makeAuth>>>()(
  "ksiega/auth/Auth",
) {
  static readonly layer = Layer.effect(this, makeAuth());
}
