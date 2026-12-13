import { Rpc, RpcGroup } from "effect/rpc";

import { SignInMethods } from "./sign-in-methods.ts";

export class SignInMethodsRpcs extends RpcGroup.make(
  Rpc.make("signInMethods", {
    success: SignInMethods,
  }),
) {}
