import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import type { SocialProvider } from "@ksiega/domain/identity/sign-in-methods";
import { emailOTPClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { Schema } from "effect";

const client = createAuthClient({
  basePath: "/api/auth",
  disableDefaultFetchPlugins: true,
  plugins: [emailOTPClient(), oauthProviderClient()],
});

export const authClient = { useSession: client.useSession, signOut: client.signOut };

export interface AuthFailure {
  readonly ok: false;
  readonly status: number;
  readonly code: string | undefined;
  readonly message: string;
}

export type AuthOutcome = { readonly ok: true } | AuthFailure;

export type RedirectOutcome = { readonly ok: true; readonly url: string | undefined } | AuthFailure;

export interface AuthGateway {
  readonly isSignedIn: () => Promise<boolean>;
  readonly sendSignInCode: (email: string) => Promise<AuthOutcome>;
  readonly signInWithCode: (email: string, code: string) => Promise<RedirectOutcome>;
  readonly signInSocial: (
    provider: SocialProvider,
    callbackURL: string,
  ) => Promise<RedirectOutcome>;
  readonly answerConsent: (allow: boolean) => Promise<RedirectOutcome>;
  readonly followRedirect: (url: string) => void;
}

interface BetterAuthError {
  readonly status: number;
  readonly statusText: string;
  readonly code?: string | undefined;
  readonly message?: string | undefined;
  readonly error?: string | undefined;
  readonly error_description?: string | undefined;
}

const failure = (error: BetterAuthError): AuthFailure => ({
  ok: false,
  status: error.status,
  code: error.code ?? error.error,
  message: error.message ?? error.error_description ?? error.statusText,
});

const outcome = (result: { readonly error: BetterAuthError | null }): AuthOutcome =>
  result.error === null ? { ok: true } : failure(result.error);

const isRedirect = Schema.is(Schema.Struct({ redirect: Schema.Literal(true), url: Schema.String }));

const redirectOutcome = (result: {
  readonly data: unknown;
  readonly error: BetterAuthError | null;
}): RedirectOutcome => {
  if (result.error !== null) return failure(result.error);

  return { ok: true, url: isRedirect(result.data) ? result.data.url : undefined };
};

const UNSAFE_SCHEMES = new Set(["javascript:", "data:", "vbscript:"]);

const followRedirect = (url: string) => {
  const target = URL.parse(url, globalThis.location.href);

  if (target === null || UNSAFE_SCHEMES.has(target.protocol)) return;

  globalThis.location.assign(target.href);
};

export const betterAuthGateway: AuthGateway = {
  isSignedIn: async () => (await client.getSession()).data !== null,
  sendSignInCode: async (email) =>
    outcome(await client.emailOtp.sendVerificationOtp({ email, type: "sign-in" })),
  signInWithCode: async (email, code) =>
    redirectOutcome(await client.signIn.emailOtp({ email, otp: code })),
  signInSocial: async (provider, callbackURL) =>
    redirectOutcome(await client.signIn.social({ provider, callbackURL })),
  answerConsent: async (allow) => redirectOutcome(await client.oauth2.consent({ accept: allow })),
  followRedirect,
};
