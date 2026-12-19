import { KsefAuthenticationError } from "@ksiega/domain/accounting/accounting.errors";
import { Effect, Option } from "effect";

import { KsefEncryptionError } from "./ksef-gateway.errors.ts";

export const base64ToBytes = (encoded: string): Uint8Array<ArrayBuffer> => {
  const cleaned = encoded.replace(/\s+/gu, "");
  const binary = globalThis.atob(cleaned);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
};

export const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return globalThis.btoa(binary);
};

interface DerNode {
  readonly tag: number;
  readonly start: number;
  readonly contentStart: number;
  readonly end: number;
}

const readDerNode = (bytes: Uint8Array, offset: number): Option.Option<DerNode> => {
  if (offset + 2 > bytes.length) return Option.none();

  const tag = bytes[offset];
  const lengthByte = bytes[offset + 1];

  if (tag === undefined || lengthByte === undefined) return Option.none();

  if (lengthByte < 0x80) {
    const contentStart = offset + 2;
    const end = contentStart + lengthByte;

    return end <= bytes.length
      ? Option.some({ tag, start: offset, contentStart, end })
      : Option.none();
  }

  const lengthOctets = lengthByte & 0x7f;

  if (lengthOctets === 0 || lengthOctets > 4 || offset + 2 + lengthOctets > bytes.length) {
    return Option.none();
  }

  let length = 0;

  for (let index = 0; index < lengthOctets; index += 1) {
    const octet = bytes[offset + 2 + index];

    if (octet === undefined) return Option.none();

    length = (length << 8) | octet;
  }

  const contentStart = offset + 2 + lengthOctets;
  const end = contentStart + length;

  return end <= bytes.length
    ? Option.some({ tag, start: offset, contentStart, end })
    : Option.none();
};

export const extractSpkiFromX509Der = (
  certBytes: Uint8Array,
): Option.Option<Uint8Array<ArrayBuffer>> => {
  const certificate = readDerNode(certBytes, 0);

  if (Option.isNone(certificate) || certificate.value.tag !== 0x30) return Option.none();

  const tbs = readDerNode(certBytes, certificate.value.contentStart);

  if (Option.isNone(tbs) || tbs.value.tag !== 0x30) return Option.none();

  let cursor = tbs.value.contentStart;
  const first = readDerNode(certBytes, cursor);

  if (Option.isNone(first)) return Option.none();

  if (first.value.tag === 0xa0) {
    cursor = first.value.end;
  }

  for (let field = 0; field < 5; field += 1) {
    const node = readDerNode(certBytes, cursor);

    if (Option.isNone(node)) return Option.none();

    cursor = node.value.end;
  }

  const spki = readDerNode(certBytes, cursor);

  if (Option.isNone(spki) || spki.value.tag !== 0x30 || spki.value.end > tbs.value.end) {
    return Option.none();
  }

  const slice = certBytes.subarray(spki.value.start, spki.value.end);
  const copy = new Uint8Array(new ArrayBuffer(slice.byteLength));

  copy.set(slice);

  return Option.some(copy);
};

export const encryptWithCertificate = (
  certificateBase64: string,
  payload: Uint8Array<ArrayBuffer>,
): Effect.Effect<Uint8Array<ArrayBuffer>, KsefEncryptionError> =>
  Effect.gen(function* () {
    const certBytes = yield* Effect.try({
      try: () => base64ToBytes(certificateBase64),
      catch: () =>
        new KsefEncryptionError({
          reason: "Nieprawidłowe kodowanie Base64 certyfikatu publicznego KSeF.",
        }),
    });

    const spki = extractSpkiFromX509Der(certBytes);

    if (Option.isNone(spki)) {
      return yield* new KsefEncryptionError({
        reason: "Nie udało się odczytać klucza publicznego SPKI z certyfikatu X.509 KSeF.",
      });
    }

    const publicKey = yield* Effect.tryPromise({
      try: () =>
        globalThis.crypto.subtle.importKey(
          "spki",
          spki.value,
          { name: "RSA-OAEP", hash: "SHA-256" },
          false,
          ["encrypt"],
        ),
      catch: (cause) =>
        new KsefEncryptionError({
          reason: `Nie udało się zaimportować klucza RSA-OAEP z certyfikatu KSeF: ${String(cause)}`,
        }),
    });

    const encrypted = yield* Effect.tryPromise({
      try: () => globalThis.crypto.subtle.encrypt({ name: "RSA-OAEP" }, publicKey, payload),
      catch: (cause) =>
        new KsefEncryptionError({
          reason: `Szyfrowanie kluczem publicznym KSeF nie powiodło się: ${String(cause)}`,
        }),
    });

    return new Uint8Array(encrypted);
  });

export const encryptKsefTokenWithCertificate = (
  certificateBase64: string,
  token: string,
  timestampMs: number,
): Effect.Effect<string, KsefAuthenticationError> =>
  encryptWithCertificate(
    certificateBase64,
    new TextEncoder().encode(`${token}|${String(timestampMs)}`),
  ).pipe(
    Effect.map(bytesToBase64),
    Effect.mapError((error) => new KsefAuthenticationError({ reason: error.reason })),
  );
