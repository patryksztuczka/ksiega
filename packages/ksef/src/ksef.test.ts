import { assert, describe, it } from "@effect/vitest";
import { KsefGateway, SecretCipher } from "@ksiega/core/accounting";
import { IsoDate } from "@ksiega/domain/accounting/money";
import { Nip } from "@ksiega/domain/accounting/taxpayer-profile";
import { DateTime, Effect, Layer, Option, Predicate, Redacted, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { TestClock } from "effect/testing";

import { parseFaInvoiceXml } from "./fa3-parser.ts";
import { KsefHttpGateway } from "./ksef-http-gateway.ts";
import { WebCryptoSecretCipher } from "./secret-cipher.ts";
import { buildMinimalX509Der } from "./testing/x509.ts";
import {
  bytesToBase64,
  encryptKsefTokenWithCertificate,
  extractSpkiFromX509Der,
} from "./x509-spki.ts";

const makeTestAesKeyBase64 = (): string => {
  const raw = new Uint8Array(32);

  for (let index = 0; index < 32; index += 1) raw[index] = index + 1;

  return bytesToBase64(raw);
};

describe("WebCryptoSecretCipher", () => {
  it.effect("round-trips AES-256-GCM encryption and rejects missing keys", () =>
    Effect.gen(function* () {
      const key = Option.some(Redacted.make(makeTestAesKeyBase64()));
      const layer = WebCryptoSecretCipher.layer(key);

      const roundTripped = yield* SecretCipher.use((cipher) =>
        Effect.gen(function* () {
          assert.strictEqual(cipher.isConfigured, true);

          const encrypted = yield* cipher.encrypt(Redacted.make("ksef-secret-token-1234"));

          assert.notStrictEqual(encrypted.ciphertext, "ksef-secret-token-1234");

          const decrypted = yield* cipher.decrypt(encrypted);

          return Redacted.value(decrypted);
        }),
      ).pipe(Effect.provide(layer));

      assert.strictEqual(roundTripped, "ksef-secret-token-1234");

      const unconfiguredError = yield* SecretCipher.use((cipher) =>
        cipher.encrypt(Redacted.make("token")),
      ).pipe(Effect.provide(WebCryptoSecretCipher.layer(Option.none())), Effect.flip);

      assert.strictEqual(unconfiguredError._tag, "KsefNotConfiguredError");
    }),
  );
});

describe("X.509 SPKI extraction and RSA-OAEP encryption", () => {
  it.effect("extracts SPKI from a DER X.509 certificate and encrypts token|timestampMs", () =>
    Effect.gen(function* () {
      const keyPair = yield* Effect.promise(() =>
        globalThis.crypto.subtle.generateKey(
          {
            name: "RSA-OAEP",
            modulusLength: 2048,
            publicExponent: new Uint8Array([1, 0, 1]),
            hash: "SHA-256",
          },
          true,
          ["encrypt", "decrypt"],
        ),
      );

      const spkiBuffer = yield* Effect.promise(() =>
        globalThis.crypto.subtle.exportKey("spki", keyPair.publicKey),
      );

      const spkiBytes = new Uint8Array(spkiBuffer);
      const certDer = buildMinimalX509Der(spkiBytes);
      const extracted = extractSpkiFromX509Der(certDer);

      assert.strictEqual(Option.isSome(extracted), true);

      const encryptedBase64 = yield* encryptKsefTokenWithCertificate(
        bytesToBase64(certDer),
        "test-token-value",
        1797174485678,
      );

      const binary = globalThis.atob(encryptedBase64);
      const cipherBytes = new Uint8Array(binary.length);

      for (let index = 0; index < binary.length; index += 1) {
        cipherBytes[index] = binary.charCodeAt(index);
      }

      const decryptedBuffer = yield* Effect.promise(() =>
        globalThis.crypto.subtle.decrypt({ name: "RSA-OAEP" }, keyPair.privateKey, cipherBytes),
      );

      assert.strictEqual(
        new TextDecoder().decode(decryptedBuffer),
        "test-token-value|1797174485678",
      );
    }),
  );
});

describe("parseFaInvoiceXml", () => {
  it("extracts sale date, EU buyer identifier, and line descriptions from FA(3) XML", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Faktura xmlns="http://crd.gov.pl/wzor/2025/06/25/13775/">
  <Podmiot2>
    <DaneIdentyfikacyjne>
      <KodUE>DE</KodUE>
      <NrVatUE>123456789</NrVatUE>
    </DaneIdentyfikacyjne>
  </Podmiot2>
  <Fa>
    <KodWaluty>EUR</KodWaluty>
    <P_1>2026-03-02</P_1>
    <P_2>FV/2026/03/001</P_2>
    <P_6>2026-02-28</P_6>
    <FaWiersz>
      <P_7>Programowanie &amp; architektura</P_7>
      <P_11>2500.00</P_11>
    </FaWiersz>
    <FaWiersz>
      <P_7>Konsultacje IT</P_7>
      <P_11>500.50</P_11>
    </FaWiersz>
  </Fa>
</Faktura>`;

    const parsed = parseFaInvoiceXml(xml);

    assert.strictEqual(Option.getOrNull(parsed.saleDate), "2026-02-28");
    assert.strictEqual(Option.getOrNull(parsed.buyerCountryCode), "DE");
    assert.strictEqual(Option.getOrNull(parsed.buyerTaxId), "123456789");
    assert.strictEqual(parsed.lines.length, 2);
    assert.strictEqual(parsed.lines[0]?.name, "Programowanie & architektura");
    assert.strictEqual(parsed.lines[0]?.netGrosze, 250_000);
    assert.strictEqual(parsed.lines[1]?.netGrosze, 50_050);
  });
});

const decodeMetadataQuery = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({ dateRange: Schema.Struct({ from: Schema.String, to: Schema.String }) }),
  ),
);

const reasonWhenKsefAnswers = (
  status: number,
  body: Schema.Json,
  headers: Readonly<Record<string, string>>,
) =>
  KsefGateway.use((gateway) =>
    gateway.fetchSalesInvoices({
      credentials: {
        environment: "test",
        nip: Nip.make("5261040828"),
        token: Redacted.make("sample-ksef-token"),
      },
      dateFrom: IsoDate.make("2026-01-01"),
      dateTo: IsoDate.make("2026-01-31"),
    }),
  ).pipe(
    Effect.provide(
      KsefHttpGateway.layer().pipe(
        Layer.provide(
          Layer.succeed(
            HttpClient.HttpClient,
            HttpClient.make((request) =>
              Effect.succeed(
                HttpClientResponse.fromWeb(
                  request,
                  new Response(JSON.stringify(body), {
                    status,
                    headers: { "content-type": "application/json", ...headers },
                  }),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
    Effect.flip,
    Effect.map((failure) => failure.reason),
  );

describe("KsefHttpGateway", () => {
  it.effect(
    "authenticates with a KSeF token and fetches a year of Subject1 invoices in windows KSeF accepts",
    () =>
      Effect.gen(function* () {
        const keyPair = yield* Effect.promise(() =>
          globalThis.crypto.subtle.generateKey(
            {
              name: "RSA-OAEP",
              modulusLength: 2048,
              publicExponent: new Uint8Array([1, 0, 1]),
              hash: "SHA-256",
            },
            true,
            ["encrypt", "decrypt"],
          ),
        );

        const spkiBuffer = yield* Effect.promise(() =>
          globalThis.crypto.subtle.exportKey("spki", keyPair.publicKey),
        );

        const certBase64 = bytesToBase64(buildMinimalX509Der(new Uint8Array(spkiBuffer)));
        const ksefNum = "5261040828-20260131-ABCDEF-123456-AB";
        const requestedWindows: Array<string> = [];

        yield* TestClock.setTime(
          DateTime.toEpochMillis(DateTime.makeUnsafe("2026-12-13T12:00:00Z")),
        );

        const mockHttp = Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make((request, url) => {
            const path = url.pathname;

            if (path.endsWith("/security/public-key-certificates")) {
              return Effect.succeed(
                HttpClientResponse.fromWeb(
                  request,
                  new Response(
                    JSON.stringify([
                      {
                        certificate: certBase64,
                        validFrom: "2026-01-01T00:00:00Z",
                        validTo: "2028-01-01T00:00:00Z",
                        usage: ["KsefTokenEncryption"],
                      },
                    ]),
                    { status: 200, headers: { "content-type": "application/json" } },
                  ),
                ),
              );
            }

            if (path.endsWith("/auth/challenge")) {
              return Effect.succeed(
                HttpClientResponse.fromWeb(
                  request,
                  new Response(
                    JSON.stringify({
                      challenge: "20261213-CR-0000000000-0000000000-AA",
                      timestampMs: 1797174485678,
                    }),
                    { status: 200, headers: { "content-type": "application/json" } },
                  ),
                ),
              );
            }

            if (path.endsWith("/auth/ksef-token")) {
              return Effect.succeed(
                HttpClientResponse.fromWeb(
                  request,
                  new Response(
                    JSON.stringify({
                      referenceNumber: "ref-123",
                      authenticationToken: {
                        token: "temp-auth-token",
                        validUntil: "2026-12-13T16:00:00Z",
                      },
                    }),
                    { status: 202, headers: { "content-type": "application/json" } },
                  ),
                ),
              );
            }

            if (path.endsWith("/auth/ref-123")) {
              return Effect.succeed(
                HttpClientResponse.fromWeb(
                  request,
                  new Response(JSON.stringify({ status: { code: 200, description: "OK" } }), {
                    status: 200,
                    headers: { "content-type": "application/json" },
                  }),
                ),
              );
            }

            if (path.endsWith("/auth/token/redeem")) {
              return Effect.succeed(
                HttpClientResponse.fromWeb(
                  request,
                  new Response(
                    JSON.stringify({
                      accessToken: {
                        token: "jwt-access-token",
                        validUntil: "2026-12-13T16:30:00Z",
                      },
                    }),
                    { status: 200, headers: { "content-type": "application/json" } },
                  ),
                ),
              );
            }

            if (path.endsWith("/invoices/query/metadata")) {
              const body = Predicate.isTagged(request.body, "Uint8Array")
                ? decodeMetadataQuery(new TextDecoder().decode(request.body.body))
                : undefined;

              const from = Date.parse(body?.dateRange.from ?? "");
              const to = Date.parse(body?.dateRange.to ?? "");

              requestedWindows.push(`${body?.dateRange.from ?? ""}..${body?.dateRange.to ?? ""}`);

              if (!(to - from <= 100 * 86_400_000)) {
                return Effect.succeed(
                  HttpClientResponse.fromWeb(
                    request,
                    new Response(
                      JSON.stringify({
                        exception: {
                          exceptionDetailList: [
                            {
                              exceptionCode: 21405,
                              exceptionDescription: "Błąd walidacji danych wejściowych.",
                              details: ["Maksymalny dozwolony okres wynosi 100 dni."],
                            },
                          ],
                        },
                      }),
                      { status: 400, headers: { "content-type": "application/json" } },
                    ),
                  ),
                );
              }

              const issueDate = Date.parse("2026-02-01T00:00:00Z");

              return Effect.succeed(
                HttpClientResponse.fromWeb(
                  request,
                  new Response(
                    JSON.stringify({
                      hasMore: false,
                      isTruncated: false,
                      invoices: (issueDate >= from && issueDate <= to ? [0] : []).map(() => ({
                        ksefNumber: ksefNum,
                        invoiceNumber: "FV/2026/01/001",
                        issueDate: "2026-02-01",
                        invoiceType: "Vat",
                        currency: "PLN",
                        netAmount: 10000,
                        grossAmount: 12300,
                        vatAmount: 2300,
                        buyer: {
                          name: "Acme Sp. z o.o.",
                          identifier: { type: "Nip", value: "5252344078" },
                        },
                      })),
                    }),
                    { status: 200, headers: { "content-type": "application/json" } },
                  ),
                ),
              );
            }

            if (path.endsWith(`/invoices/ksef/${ksefNum}`)) {
              return Effect.succeed(
                HttpClientResponse.fromWeb(
                  request,
                  new Response(
                    `<Faktura><Podmiot2><DaneIdentyfikacyjne><NIP>5252344078</NIP></DaneIdentyfikacyjne></Podmiot2><Fa><P_6>2026-01-31</P_6><FaWiersz><P_7>Software development</P_7><P_11>10000.00</P_11></FaWiersz></Fa></Faktura>`,
                    { status: 200, headers: { "content-type": "application/xml" } },
                  ),
                ),
              );
            }

            return Effect.succeed(
              HttpClientResponse.fromWeb(request, new Response("Not Found", { status: 404 })),
            );
          }),
        );

        const invoices = yield* KsefGateway.use((gateway) =>
          gateway.fetchSalesInvoices({
            credentials: {
              environment: "test",
              nip: Nip.make("5261040828"),
              token: Redacted.make("sample-ksef-token"),
            },
            dateFrom: IsoDate.make("2026-01-01"),
            dateTo: IsoDate.make("2026-12-31"),
          }),
        ).pipe(Effect.provide(KsefHttpGateway.layer().pipe(Layer.provide(mockHttp))));

        assert.deepStrictEqual(requestedWindows, [
          "2026-01-01T00:00:00.000Z..2026-03-31T23:59:59.000Z",
          "2026-04-01T00:00:00.000Z..2026-06-29T23:59:59.000Z",
          "2026-06-30T00:00:00.000Z..2026-09-27T23:59:59.000Z",
          "2026-09-28T00:00:00.000Z..2026-12-13T12:00:00.000Z",
        ]);
        assert.strictEqual(invoices.length, 1);
        assert.strictEqual(invoices[0]?.ksefNumber, ksefNum);
        assert.strictEqual(invoices[0]?.revenueDate, "2026-01-31");
        assert.strictEqual(invoices[0]?.netMinor, 1_000_000);
        assert.strictEqual(invoices[0]?.lines[0]?.name, "Software development");
      }),
  );

  it.effect("puts the exception KSeF returns with an error status into the failure reason", () =>
    Effect.gen(function* () {
      const reason = yield* reasonWhenKsefAnswers(
        400,
        {
          exception: {
            exceptionDetailList: [
              {
                exceptionCode: 21405,
                exceptionDescription: "Błąd walidacji danych wejściowych.",
                details: ["Pole contextIdentifier jest wymagane."],
              },
            ],
          },
        },
        {},
      );

      assert.strictEqual(
        reason,
        "Nie udało się pobrać certyfikatów publicznych KSeF (HTTP 400): 21405 · Błąd walidacji danych wejściowych. · Pole contextIdentifier jest wymagane.",
      );
    }),
  );

  it.effect("puts the errors of a problem-details answer into the failure reason", () =>
    Effect.gen(function* () {
      const reason = yield* reasonWhenKsefAnswers(
        400,
        {
          title: "Bad Request",
          status: 400,
          detail: "Żądanie jest nieprawidłowe.",
          errors: [
            {
              code: 21405,
              description: "Błąd walidacji danych wejściowych.",
              details: ["Wskazany kod formularza nie jest wspierany."],
            },
          ],
        },
        { "content-type": "application/problem+json" },
      );

      assert.strictEqual(
        reason,
        "Nie udało się pobrać certyfikatów publicznych KSeF (HTTP 400): 21405 · Błąd walidacji danych wejściowych. · Wskazany kod formularza nie jest wspierany.",
      );
    }),
  );

  it.effect("tells the user to generate a new token when the token lacks a permission", () =>
    Effect.gen(function* () {
      const reason = yield* reasonWhenKsefAnswers(
        403,
        {
          title: "Forbidden",
          status: 403,
          detail: "Brak wymaganych uprawnień do wykonania operacji w bieżącym kontekście.",
          reasonCode: "missing-permissions",
          security: {
            requiredAnyOfPermissions: ["InvoiceRead"],
            presentPermissions: ["CredentialsRead"],
          },
        },
        { "content-type": "application/problem+json" },
      );

      assert.match(reason, /Wygeneruj w KSeF nowy token/u);
      assert.match(reason, /InvoiceRead, InvoiceWrite/u);
    }),
  );

  it.effect("names the wait KSeF asks for when it limits the requests", () =>
    Effect.gen(function* () {
      const reason = yield* reasonWhenKsefAnswers(
        429,
        {
          title: "Too Many Requests",
          status: 429,
          detail: "Przekroczono limit 20 żądań na minutę. Spróbuj ponownie po 30 sekundach.",
        },
        { "content-type": "application/problem+json", "retry-after": "30" },
      );

      assert.match(reason, /\(HTTP 429\).*Spróbuj ponownie za 30 s\./u);
    }),
  );
});
