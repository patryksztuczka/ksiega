import { enabledProviders, SocialSignIn } from "@ksiega/auth";
import { SignInMethods } from "@ksiega/domain/identity/sign-in-methods";
import { SignInMethodsRpcs } from "@ksiega/domain/identity/sign-in-methods.rpcs";
import { Effect, Layer } from "effect";

export const SignInMethodsRpcLayer = Layer.unwrap(
  SocialSignIn.use((social) => {
    const methods = new SignInMethods({
      emailVerificationRequired: true,
      socialProviders: enabledProviders(social),
    });

    return Effect.succeed(
      SignInMethodsRpcs.toLayer({
        signInMethods: () => Effect.succeed(methods),
      }),
    );
  }),
);
