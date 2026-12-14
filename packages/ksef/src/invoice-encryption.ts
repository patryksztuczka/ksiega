import { Effect } from "effect";

import { KsefEncryptionError } from "./ksef-gateway.errors.ts";
import { bytesToBase64, encryptWithCertificate } from "./x509-spki.ts";

const AES_KEY_BYTES = 32;

const AES_CBC_IV_BYTES = 16;

export interface EncryptedInvoice {
  readonly encryptedSymmetricKey: string;
  readonly initializationVector: string;
  readonly invoiceHash: string;
  readonly invoiceSize: number;
  readonly encryptedInvoiceHash: string;
  readonly encryptedInvoiceSize: number;
  readonly encryptedInvoiceContent: string;
}

const randomBytes = (length: number): Uint8Array<ArrayBuffer> => {
  const bytes = new Uint8Array(new ArrayBuffer(length));

  globalThis.crypto.getRandomValues(bytes);

  return bytes;
};

const sha256Base64 = (bytes: Uint8Array<ArrayBuffer>): Effect.Effect<string, KsefEncryptionError> =>
  Effect.tryPromise({
    try: () => globalThis.crypto.subtle.digest("SHA-256", bytes),
    catch: (cause) =>
      new KsefEncryptionError({
        reason: `Nie udało się obliczyć skrótu SHA-256 faktury: ${String(cause)}`,
      }),
  }).pipe(Effect.map((digest) => bytesToBase64(new Uint8Array(digest))));

export const invoiceHashOf = (xml: string): Effect.Effect<string, KsefEncryptionError> =>
  sha256Base64(new TextEncoder().encode(xml));

export const encryptInvoice = (
  certificateBase64: string,
  xml: string,
): Effect.Effect<EncryptedInvoice, KsefEncryptionError> =>
  Effect.gen(function* () {
    const invoice = new TextEncoder().encode(xml);
    const rawKey = randomBytes(AES_KEY_BYTES);
    const iv = randomBytes(AES_CBC_IV_BYTES);

    const key = yield* Effect.tryPromise({
      try: () =>
        globalThis.crypto.subtle.importKey("raw", rawKey, { name: "AES-CBC" }, false, ["encrypt"]),
      catch: (cause) =>
        new KsefEncryptionError({
          reason: `Nie udało się przygotować klucza AES-256 do szyfrowania faktury: ${String(cause)}`,
        }),
    });

    const encrypted = yield* Effect.tryPromise({
      try: () => globalThis.crypto.subtle.encrypt({ name: "AES-CBC", iv }, key, invoice),
      catch: (cause) =>
        new KsefEncryptionError({
          reason: `Szyfrowanie faktury algorytmem AES-256-CBC nie powiodło się: ${String(cause)}`,
        }),
    }).pipe(Effect.map((buffer) => new Uint8Array(buffer)));

    const encryptedKey = yield* encryptWithCertificate(certificateBase64, rawKey);

    return {
      encryptedSymmetricKey: bytesToBase64(encryptedKey),
      initializationVector: bytesToBase64(iv),
      invoiceHash: yield* sha256Base64(invoice),
      invoiceSize: invoice.byteLength,
      encryptedInvoiceHash: yield* sha256Base64(encrypted),
      encryptedInvoiceSize: encrypted.byteLength,
      encryptedInvoiceContent: bytesToBase64(encrypted),
    };
  });
