import type { KsefNotConfiguredError } from "@ksiega/domain/accounting/accounting.errors";
import { Context } from "effect";
import type { Effect, Redacted } from "effect";

export interface EncryptedPayload {
  readonly ciphertext: string;
  readonly iv: string;
}

export interface SecretCipherApi {
  readonly isConfigured: boolean;
  readonly encrypt: (
    plaintext: Redacted.Redacted,
  ) => Effect.Effect<EncryptedPayload, KsefNotConfiguredError>;
  readonly decrypt: (
    payload: EncryptedPayload,
  ) => Effect.Effect<Redacted.Redacted, KsefNotConfiguredError>;
}

export class SecretCipher extends Context.Service<SecretCipher, SecretCipherApi>()(
  "ksiega/core/accounting/SecretCipher",
) {}
