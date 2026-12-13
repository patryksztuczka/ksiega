import { Schema } from "effect";
import { RpcMiddleware } from "effect/rpc";

import { AuthenticationUnavailableError, UnauthorizedError } from "./authentication.errors.ts";
import type { CurrentUser } from "./current-user.ts";

export class RpcAuthentication extends RpcMiddleware.Service<
  RpcAuthentication,
  { provides: CurrentUser }
>()("ksiega/domain/identity/RpcAuthentication", {
  error: Schema.Union([UnauthorizedError, AuthenticationUnavailableError]),
}) {}
