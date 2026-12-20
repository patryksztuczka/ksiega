import { m } from "../../../paraglide/messages.js";
import type { AuthFailure } from "../api/auth-client.ts";
import { isMcpRequestExpired } from "../mcp-client-request.ts";

const TOO_MANY_REQUESTS = 429;

type SignInFailureKind =
  | "invalidEmail"
  | "invalidCode"
  | "expiredCode"
  | "tooManyAttempts"
  | "tooManyRequests"
  | "codeNotSent"
  | "mcpRequestExpired"
  | "other";

export interface SignInFailure {
  readonly kind: SignInFailureKind;
  readonly message: string;
  readonly nextToField: boolean;
}

const FIELD_FAILURES = new Map<string, { kind: SignInFailureKind; message: () => string }>([
  ["INVALID_EMAIL", { kind: "invalidEmail", message: m.auth_email_invalid }],
  ["INVALID_OTP", { kind: "invalidCode", message: m.auth_code_invalid }],
  ["OTP_EXPIRED", { kind: "expiredCode", message: m.auth_code_expired }],
  ["TOO_MANY_ATTEMPTS", { kind: "tooManyAttempts", message: m.auth_code_too_many_attempts }],
  ["SIGN_IN_CODE_NOT_SENT", { kind: "codeNotSent", message: m.auth_code_not_sent }],
]);

export const signInFailure = (failure: AuthFailure, forMcpClient: boolean): SignInFailure => {
  if (failure.status === TOO_MANY_REQUESTS) {
    return { kind: "tooManyRequests", message: m.auth_too_many_requests(), nextToField: true };
  }

  if (forMcpClient && isMcpRequestExpired(failure.code)) {
    return { kind: "mcpRequestExpired", message: m.auth_mcp_request_expired(), nextToField: false };
  }

  const known = failure.code === undefined ? undefined : FIELD_FAILURES.get(failure.code);

  return known === undefined
    ? { kind: "other", message: m.auth_failed({ reason: failure.message }), nextToField: false }
    : { kind: known.kind, message: known.message(), nextToField: true };
};
