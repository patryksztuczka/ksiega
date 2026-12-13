import type { SignInMethods } from "@ksiega/domain/identity/sign-in-methods";
import { SignInMethodsRpcs } from "@ksiega/domain/identity/sign-in-methods.rpcs";
import { Context, Effect, Layer } from "effect";
import type { Effect as EffectType } from "effect";
import { RpcClient } from "effect/rpc";

import { RpcProtocolLayer } from "../api-origin/index.ts";
import { SignInMethodsUnavailableError } from "./sign-in-methods-client.errors.ts";

export interface SignInMethodsClientApi {
  readonly list: EffectType.Effect<SignInMethods, SignInMethodsUnavailableError>;
}

export class SignInMethodsClient extends Context.Service<
  SignInMethodsClient,
  SignInMethodsClientApi
>()("ksiega/client-runtime/identity/SignInMethodsClient") {}

const unavailable = (error: { readonly message: string }) =>
  Effect.fail(new SignInMethodsUnavailableError({ reason: error.message }));

export const SignInMethodsRpcClientLayer = Layer.effect(
  SignInMethodsClient,
  Effect.gen(function* () {
    const client = yield* RpcClient.make(SignInMethodsRpcs);

    return SignInMethodsClient.of({
      list: client.signInMethods().pipe(Effect.catchTags({ RpcClientError: unavailable })),
    });
  }),
).pipe(Layer.provide(RpcProtocolLayer));
