import type { KsefCredentials, KsefGatewayApi } from "@ksiega/core/accounting";
import { KsefGateway } from "@ksiega/core/accounting";
import { Nip } from "@ksiega/domain/accounting/taxpayer-profile";
import { DateTime, Effect, Layer, Option, Redacted } from "effect";
import { TestClock } from "effect/testing";

import { KsefHttpGateway } from "../ksef-http-gateway.ts";
import { answer } from "./fake-ksef.ts";
import type { FakeKsef, FakeKsefCall, FakeKsefCertificate, FakeKsefReply } from "./fake-ksef.ts";
import { buildMinimalX509Der } from "./x509.ts";

export const INVOICE_XML =
  '<?xml version="1.0" encoding="UTF-8"?>\n<Faktura xmlns="http://crd.gov.pl/wzor/2025/06/25/13775/"><Fa><P_1>2026-12-14</P_1><P_2>FV/2026/12/001</P_2><P_7>Usługi programistyczne – zażółć gęślą jaźń</P_7></Fa></Faktura>\n';

export const INVOICE_SHA256_FROM_OPENSSL = "ZopQUfQteRCD3uXbXJIR8Dz2uj6A9tW/wLXHg3jJ+Co=";

export const KSEF_TOKEN = "sample-ksef-token";

export const credentials: KsefCredentials = {
  environment: "test",
  nip: Nip.make("5261040828"),
  token: Redacted.make(KSEF_TOKEN),
};

export const generateRsaKeys = () =>
  globalThis.crypto.subtle.generateKey(
    {
      name: "RSA-OAEP",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["encrypt", "decrypt"],
  );

export const sha256Base64 = async (bytes: Uint8Array<ArrayBuffer>): Promise<string> =>
  Buffer.from(await globalThis.crypto.subtle.digest("SHA-256", bytes)).toString("base64");

export const certificateOf = async (
  publicKey: CryptoKey,
  usage: string,
  validFrom = "2026-01-01T00:00:00+00:00",
): Promise<FakeKsefCertificate & { readonly publicKeyId: string }> => {
  const spki = new Uint8Array(await globalThis.crypto.subtle.exportKey("spki", publicKey));

  return {
    certificate: Buffer.from(buildMinimalX509Der(spki)).toString("base64"),
    publicKeyId: await sha256Base64(spki),
    validFrom,
    validTo: "2028-01-01T00:00:00+00:00",
    usage: [usage],
  };
};

export const symmetricKeys = await generateRsaKeys();

const tokenKeys = await generateRsaKeys();

export const tokenCertificate = await certificateOf(tokenKeys.publicKey, "KsefTokenEncryption");

export const symmetricCertificate = await certificateOf(
  symmetricKeys.publicKey,
  "SymmetricKeyEncryption",
);

export const certificates = [tokenCertificate, symmetricCertificate];

const NOW = DateTime.makeUnsafe("2026-12-14T10:00:00Z");

export const against = <A, E>(
  fake: FakeKsef,
  use: (gateway: KsefGatewayApi) => Effect.Effect<A, E>,
) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(DateTime.toEpochMillis(NOW));

    return yield* KsefGateway.use(use).pipe(
      Effect.provide(KsefHttpGateway.layer().pipe(Layer.provide(fake.layer))),
    );
  });

export const routeOf = (call: FakeKsefCall): string => `${call.method} ${call.path}`;

export const callsTo = (fake: FakeKsef, route: string): ReadonlyArray<FakeKsefCall> =>
  fake.calls.filter((call) => routeOf(call) === route);

export const replyTo =
  (route: string, reply: FakeKsefReply) =>
  (call: FakeKsefCall): Option.Option<FakeKsefReply> =>
    routeOf(call) === route ? Option.some(reply) : Option.none();

export const badRequest = (code: number, description: string, details: ReadonlyArray<string>) =>
  answer(
    400,
    {
      title: "Bad Request",
      status: 400,
      instance: "/v2/sessions/online",
      detail: "Żądanie jest nieprawidłowe.",
      errors: [{ code, description, details }],
      timestamp: "2026-12-14T10:00:00+00:00",
      traceId: "673843e023c432286660bc0501a3af44",
    },
    { "content-type": "application/problem+json" },
  );

export const missingPermissions = answer(
  403,
  {
    title: "Forbidden",
    status: 403,
    detail: "Brak wymaganych uprawnień do wykonania operacji w bieżącym kontekście.",
    reasonCode: "missing-permissions",
    security: {
      requiredAnyOfPermissions: ["InvoiceWrite", "PefInvoiceWrite", "EnforcementOperations"],
      presentPermissions: ["InvoiceRead"],
    },
    timestamp: "2026-12-14T10:00:00+00:00",
  },
  { "content-type": "application/problem+json" },
);

export const signInRefused = replyTo(
  "POST /auth/ksef-token",
  answer(
    401,
    {
      title: "Unauthorized",
      status: 401,
      detail: "Token KSeF jest nieprawidłowy lub wygasł.",
      timestamp: "2026-12-14T10:00:00+00:00",
    },
    { "content-type": "application/problem+json" },
  ),
);
