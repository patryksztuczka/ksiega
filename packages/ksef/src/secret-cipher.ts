import { SecretCipher } from "@ksiega/core/accounting";
import { KsefNotConfiguredError } from "@ksiega/domain/accounting/accounting.errors";
import { Config, Effect, Layer, Option, Redacted } from "effect";

import { base64ToBytes, bytesToBase64 } from "./x509-spki.ts";

const AES_KEY_BYTES = 32;

const AES_GCM_IV_BYTES = 12;

const importAesKey = (
  rawKeyBase64: Redacted.Redacted,
): Effect.Effect<CryptoKey, KsefNotConfiguredError> =>
  Effect.gen(function* () {
    const keyBytes = yield* Effect.try({
      try: () => base64ToBytes(Redacted.value(rawKeyBase64)),
      catch: () =>
        new KsefNotConfiguredError({
          reason: "Zmienna KSEF_ENCRYPTION_KEY nie jest poprawnym ciągiem Base64.",
        }),
    });

    if (keyBytes.byteLength !== AES_KEY_BYTES) {
      return yield* new KsefNotConfiguredError({
        reason:
          "Zmienna KSEF_ENCRYPTION_KEY musi mieć dokładnie 32 bajty w Base64 (wygeneruj: openssl rand -base64 32).",
      });
    }

    return yield* Effect.tryPromise({
      try: () =>
        globalThis.crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, [
          "encrypt",
          "decrypt",
        ]),
      catch: (cause) =>
        new KsefNotConfiguredError({
          reason: `Nie udało się zainicjalizować klucza szyfrującego KSeF: ${String(cause)}`,
        }),
    });
  });

const missingKeyError = () =>
  new KsefNotConfiguredError({
    reason:
      "Brak zmiennej środowiskowej KSEF_ENCRYPTION_KEY (32 bajty Base64). Ustaw ją w .env.local lub jako sekret Cloudflare Worker.",
  });

const layerWithKey = (keyOption: Option.Option<Redacted.Redacted>): Layer.Layer<SecretCipher> =>
  Layer.succeed(
    SecretCipher,
    SecretCipher.of({
      isConfigured: Option.isSome(keyOption),
      encrypt: (plaintext) =>
        Effect.gen(function* () {
          if (Option.isNone(keyOption)) {
            return yield* missingKeyError();
          }

          const key = yield* importAesKey(keyOption.value);
          const iv = new Uint8Array(new ArrayBuffer(AES_GCM_IV_BYTES));

          globalThis.crypto.getRandomValues(iv);

          const encoded = new TextEncoder().encode(Redacted.value(plaintext));

          const encrypted = yield* Effect.tryPromise({
            try: () => globalThis.crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded),
            catch: (cause) =>
              new KsefNotConfiguredError({
                reason: `Szyfrowanie tokena KSeF nie powiodło się: ${String(cause)}`,
              }),
          });

          return {
            ciphertext: bytesToBase64(new Uint8Array(encrypted)),
            iv: bytesToBase64(iv),
          };
        }),
      decrypt: (payload) =>
        Effect.gen(function* () {
          if (Option.isNone(keyOption)) {
            return yield* missingKeyError();
          }

          const key = yield* importAesKey(keyOption.value);

          const iv = yield* Effect.try({
            try: () => base64ToBytes(payload.iv),
            catch: () =>
              new KsefNotConfiguredError({
                reason: "Uszkodzony wektor IV zapisanego tokena KSeF.",
              }),
          });

          const ciphertext = yield* Effect.try({
            try: () => base64ToBytes(payload.ciphertext),
            catch: () =>
              new KsefNotConfiguredError({
                reason: "Uszkodzony szyfrogram zapisanego tokena KSeF.",
              }),
          });

          const decrypted = yield* Effect.tryPromise({
            try: () => globalThis.crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext),
            catch: () =>
              new KsefNotConfiguredError({
                reason:
                  "Nie udało się odszyfrować tokena KSeF. Sprawdź, czy KSEF_ENCRYPTION_KEY jest taki sam jak przy zapisie tokena.",
              }),
          });

          return Redacted.make(new TextDecoder().decode(decrypted));
        }),
    }),
  );

export const WebCryptoSecretCipher = {
  layer: layerWithKey,
  layerConfig: Layer.unwrap(
    Effect.map(Config.Redacted("KSEF_ENCRYPTION_KEY").pipe(Config.option), layerWithKey),
  ),
};
