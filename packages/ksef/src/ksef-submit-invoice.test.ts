import { assert, describe, it } from "@effect/vitest";
import { KsefSubmitOutcome } from "@ksiega/core/accounting";
import { Deferred, Effect, Fiber, Option, Schema } from "effect";
import { TestClock } from "effect/testing";

import {
  answer,
  FAKE_ACCESS_TOKEN,
  FAKE_INVOICE_REFERENCE,
  FAKE_SESSION_REFERENCE,
  fakeKsef,
  FakeKsefReply,
} from "./testing/fake-ksef.ts";
import type { FakeKsef } from "./testing/fake-ksef.ts";
import {
  against,
  badRequest,
  callsTo,
  certificateOf,
  certificates,
  credentials,
  generateRsaKeys,
  INVOICE_SHA256_FROM_OPENSSL,
  INVOICE_XML,
  KSEF_TOKEN,
  missingPermissions,
  replyTo,
  routeOf,
  sha256Base64,
  signInRefused,
  symmetricCertificate,
  symmetricKeys,
  tokenCertificate,
} from "./testing/fixtures.ts";

const INVOICE_BYTES = 228;

const INVOICE_BYTES_AFTER_PKCS7 = 240;

const submit = (fake: FakeKsef) =>
  against(fake, (gateway) => gateway.submitInvoice({ credentials, xml: INVOICE_XML }));

const OPEN_SESSION = "POST /sessions/online";

const SEND_INVOICE = `POST /sessions/online/${FAKE_SESSION_REFERENCE}/invoices`;

const CLOSE_SESSION = `POST /sessions/online/${FAKE_SESSION_REFERENCE}/close`;

const reasonOf = KsefSubmitOutcome.$match({
  Taken: () => "",
  Refused: ({ reason }) => reason,
  Unknown: ({ reason }) => reason,
});

const assertNoSecretIn = (reason: string): void => {
  assert.notInclude(reason, KSEF_TOKEN);
  assert.notInclude(reason, FAKE_ACCESS_TOKEN);
  assert.notInclude(reason, "<Faktura");
};

const PublicKeyId = Schema.String.pipe(Schema.brand("PublicKeyId"));

const decodeOpenSession = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      formCode: Schema.Struct({
        systemCode: Schema.String,
        schemaVersion: Schema.String,
        value: Schema.String,
      }),
      encryption: Schema.Struct({
        encryptedSymmetricKey: Schema.String,
        initializationVector: Schema.String,
        publicKeyId: Schema.optional(PublicKeyId),
      }),
    }),
  ),
);

const decodeSendInvoice = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      invoiceHash: Schema.String,
      invoiceSize: Schema.Int,
      encryptedInvoiceHash: Schema.String,
      encryptedInvoiceSize: Schema.Int,
      encryptedInvoiceContent: Schema.String,
      offlineMode: Schema.Boolean,
    }),
  ),
);

const unwrapSessionKey = (fake: FakeKsef, privateKey: CryptoKey) =>
  Effect.promise(async () => {
    const opened = decodeOpenSession(callsTo(fake, OPEN_SESSION)[0]?.body);

    const key = await globalThis.crypto.subtle.decrypt(
      { name: "RSA-OAEP" },
      privateKey,
      Buffer.from(opened.encryption.encryptedSymmetricKey, "base64"),
    );

    return {
      opened,
      key: Buffer.from(key),
      iv: Buffer.from(opened.encryption.initializationVector, "base64"),
    };
  });

const decryptAesCbc = (
  key: Buffer<ArrayBuffer>,
  iv: Buffer<ArrayBuffer>,
  data: Buffer<ArrayBuffer>,
) =>
  Effect.promise(async () => {
    const aesKey = await globalThis.crypto.subtle.importKey(
      "raw",
      key,
      { name: "AES-CBC" },
      false,
      ["decrypt"],
    );

    return Buffer.from(
      await globalThis.crypto.subtle.decrypt({ name: "AES-CBC", iv }, aesKey, data),
    );
  });

describe("KsefHttpGateway.submitInvoice", () => {
  it.effect("sends the invoice encrypted for KSeF in one online session and closes it", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({ certificates });
      const outcome = yield* submit(fake);

      assert.deepStrictEqual(
        outcome,
        KsefSubmitOutcome.Taken({
          sessionReference: FAKE_SESSION_REFERENCE,
          invoiceReference: FAKE_INVOICE_REFERENCE,
        }),
      );

      const { iv, key, opened } = yield* unwrapSessionKey(fake, symmetricKeys.privateKey);

      assert.deepStrictEqual(opened.formCode, {
        systemCode: "FA (3)",
        schemaVersion: "1-0E",
        value: "FA",
      });
      assert.strictEqual(opened.encryption.publicKeyId, symmetricCertificate.publicKeyId);
      assert.strictEqual(key.byteLength, 32);
      assert.strictEqual(iv.byteLength, 16);

      const sendCall = callsTo(fake, SEND_INVOICE)[0];
      const sent = decodeSendInvoice(sendCall?.body);
      const ciphertext = Buffer.from(sent.encryptedInvoiceContent, "base64");
      const decrypted = yield* decryptAesCbc(key, iv, ciphertext);

      assert.isTrue(decrypted.equals(Buffer.from(INVOICE_XML, "utf8")));
      assert.strictEqual(sent.invoiceHash, INVOICE_SHA256_FROM_OPENSSL);
      assert.strictEqual(sent.invoiceSize, INVOICE_BYTES);
      assert.strictEqual(sent.encryptedInvoiceSize, INVOICE_BYTES_AFTER_PKCS7);
      assert.strictEqual(ciphertext.byteLength, INVOICE_BYTES_AFTER_PKCS7);
      assert.strictEqual(
        sent.encryptedInvoiceHash,
        yield* Effect.promise(() => sha256Base64(ciphertext)),
      );
      assert.strictEqual(sent.offlineMode, false);

      for (const route of [OPEN_SESSION, SEND_INVOICE, CLOSE_SESSION]) {
        assert.strictEqual(callsTo(fake, route)[0]?.headers["x-error-format"], "problem-details");
      }
    }),
  );

  it.effect("uses a new key and IV for every session", () =>
    Effect.gen(function* () {
      const first = fakeKsef({ certificates });
      const second = fakeKsef({ certificates });

      yield* submit(first);
      yield* submit(second);

      const one = yield* unwrapSessionKey(first, symmetricKeys.privateKey);
      const two = yield* unwrapSessionKey(second, symmetricKeys.privateKey);

      assert.isFalse(one.key.equals(two.key));
      assert.isFalse(one.iv.equals(two.iv));
    }),
  );

  it.effect(
    "wraps the session key for the newest SymmetricKeyEncryption certificate in force",
    () =>
      Effect.gen(function* () {
        const [retiring, upcoming] = yield* Effect.promise(async () => {
          const retiringKeys = await generateRsaKeys();
          const upcomingKeys = await generateRsaKeys();

          return [
            await certificateOf(
              retiringKeys.publicKey,
              "SymmetricKeyEncryption",
              "2025-01-01T00:00:00+00:00",
            ),
            await certificateOf(
              upcomingKeys.publicKey,
              "SymmetricKeyEncryption",
              "2027-03-14T00:00:00+00:00",
            ),
          ] as const;
        });

        const fake = fakeKsef({
          certificates: [tokenCertificate, retiring, upcoming, symmetricCertificate],
        });

        const outcome = yield* submit(fake);
        const { key, opened } = yield* unwrapSessionKey(fake, symmetricKeys.privateKey);

        assert.strictEqual(outcome._tag, "Taken");
        assert.strictEqual(opened.encryption.publicKeyId, symmetricCertificate.publicKeyId);
        assert.strictEqual(key.byteLength, 32);
      }),
  );

  it.effect("omits publicKeyId when the certificate list does not give one", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates: [
          tokenCertificate,
          {
            certificate: symmetricCertificate.certificate,
            validFrom: symmetricCertificate.validFrom,
            validTo: symmetricCertificate.validTo,
            usage: symmetricCertificate.usage,
          },
        ],
      });

      const outcome = yield* submit(fake);

      assert.strictEqual(outcome._tag, "Taken");
      assert.notInclude(callsTo(fake, OPEN_SESSION)[0]?.body, "publicKeyId");
    }),
  );

  it.effect("is refused, with nothing sent, when KSeF refuses the sign-in", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({ certificates, override: signInRefused });
      const outcome = yield* submit(fake);

      assert.strictEqual(outcome._tag, "Refused");
      assert.include(reasonOf(outcome), "Token KSeF jest nieprawidłowy lub wygasł.");
      assertNoSecretIn(reasonOf(outcome));
      assert.deepStrictEqual(callsTo(fake, OPEN_SESSION), []);
      assert.deepStrictEqual(callsTo(fake, SEND_INVOICE), []);
    }),
  );

  it.effect("is refused, with advice on the token, when the token may not issue invoices", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({ certificates, override: replyTo(OPEN_SESSION, missingPermissions) });
      const outcome = yield* submit(fake);

      assert.strictEqual(outcome._tag, "Refused");
      assert.match(reasonOf(outcome), /Wygeneruj w KSeF nowy token/u);
      assert.match(reasonOf(outcome), /InvoiceRead, InvoiceWrite/u);
      assertNoSecretIn(reasonOf(outcome));
      assert.deepStrictEqual(callsTo(fake, SEND_INVOICE), []);
    }),
  );

  it.effect("is refused, naming the wait, when KSeF limits the requests", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        override: replyTo(
          OPEN_SESSION,
          answer(
            429,
            {
              title: "Too Many Requests",
              status: 429,
              detail: "Przekroczono limit 30 żądań na minutę. Spróbuj ponownie po 30 sekundach.",
            },
            { "content-type": "application/problem+json", "retry-after": "30" },
          ),
        ),
      });

      const outcome = yield* submit(fake);

      assert.strictEqual(outcome._tag, "Refused");
      assert.match(reasonOf(outcome), /Spróbuj ponownie za 30 s\./u);
      assert.deepStrictEqual(callsTo(fake, SEND_INVOICE), []);
    }),
  );

  it.effect("is refused, with nothing sent, when KSeF lists no key for invoices", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({ certificates: [tokenCertificate] });
      const outcome = yield* submit(fake);

      assert.strictEqual(outcome._tag, "Refused");
      assert.include(reasonOf(outcome), "SymmetricKeyEncryption");
      assert.deepStrictEqual(callsTo(fake, OPEN_SESSION), []);
      assert.deepStrictEqual(callsTo(fake, SEND_INVOICE), []);
    }),
  );

  it.effect("is refused, with KSeF's code and details, when the send call answers 4xx", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        override: replyTo(
          SEND_INVOICE,
          badRequest(21403, "Nieprawidłowy skrót pliku.", ["Skrót faktury jest niezgodny."]),
        ),
      });

      const outcome = yield* submit(fake);

      assert.strictEqual(outcome._tag, "Refused");
      assert.include(
        reasonOf(outcome),
        "(HTTP 400): 21403 · Nieprawidłowy skrót pliku. · Skrót faktury jest niezgodny.",
      );
      assertNoSecretIn(reasonOf(outcome));
      assert.isNotEmpty(callsTo(fake, CLOSE_SESSION));
    }),
  );

  it.effect("is unknown when the connection breaks during the send call", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        override: replyTo(SEND_INVOICE, FakeKsefReply.BrokenConnection()),
      });

      const outcome = yield* submit(fake);

      assert.strictEqual(outcome._tag, "Unknown");
      assertNoSecretIn(reasonOf(outcome));
      assert.strictEqual(callsTo(fake, SEND_INVOICE).length, 1);
    }),
  );

  it.effect("is unknown when the send call answers 5xx", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({ certificates, override: replyTo(SEND_INVOICE, answer(503)) });
      const outcome = yield* submit(fake);

      assert.strictEqual(outcome._tag, "Unknown");
      assert.include(reasonOf(outcome), "HTTP 503");
      assert.strictEqual(callsTo(fake, SEND_INVOICE).length, 1);
    }),
  );

  it.effect("is unknown when KSeF does not answer the send call in time", () =>
    Effect.gen(function* () {
      const sendReceived = Deferred.makeUnsafe<void>();

      const fake = fakeKsef({
        certificates,
        override: (call) => {
          if (routeOf(call) !== SEND_INVOICE) return Option.none();

          Deferred.doneUnsafe(sendReceived, Effect.void);

          return Option.some(FakeKsefReply.NoAnswer());
        },
      });

      const fiber = yield* Effect.forkChild(submit(fake));

      yield* Deferred.await(sendReceived);
      yield* TestClock.adjust("30 seconds");

      const outcome = yield* Fiber.join(fiber);

      assert.strictEqual(outcome._tag, "Unknown");
      assert.strictEqual(callsTo(fake, SEND_INVOICE).length, 1);
    }),
  );

  it.effect("is taken when only the close call fails", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({ certificates, override: replyTo(CLOSE_SESSION, answer(500)) });
      const outcome = yield* submit(fake);

      assert.deepStrictEqual(
        outcome,
        KsefSubmitOutcome.Taken({
          sessionReference: FAKE_SESSION_REFERENCE,
          invoiceReference: FAKE_INVOICE_REFERENCE,
        }),
      );
    }),
  );
});
