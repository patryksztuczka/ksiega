import { assert, describe, it } from "@effect/vitest";
import { KsefSubmissionStatus } from "@ksiega/core/accounting";
import { KsefNumber } from "@ksiega/domain/accounting/revenue-entry";
import { Effect } from "effect";
import type { Schema } from "effect";

import { FAKE_INVOICE_REFERENCE, FAKE_SESSION_REFERENCE, fakeKsef } from "./testing/fake-ksef.ts";
import type { FakeKsef } from "./testing/fake-ksef.ts";
import {
  against,
  badRequest,
  callsTo,
  certificates,
  credentials,
  INVOICE_SHA256_FROM_OPENSSL,
  replyTo,
  signInRefused,
} from "./testing/fixtures.ts";

const KSEF_NUMBER = KsefNumber.make("5261040828-20261214-010080DD2B5E-26");

const check = (fake: FakeKsef) =>
  against(fake, (gateway) =>
    gateway.checkSubmission({
      credentials,
      sessionReference: FAKE_SESSION_REFERENCE,
      invoiceReference: FAKE_INVOICE_REFERENCE,
    }),
  );

const READ_STATUS = `GET /sessions/${FAKE_SESSION_REFERENCE}/invoices/${FAKE_INVOICE_REFERENCE}`;

const statusResponse = (status: Schema.Json, ksefNumber: string | null = null): Schema.Json => ({
  ordinalNumber: 1,
  referenceNumber: FAKE_INVOICE_REFERENCE,
  invoiceHash: INVOICE_SHA256_FROM_OPENSSL,
  invoicingDate: "2026-12-14T10:00:05+00:00",
  ksefNumber,
  status,
});

describe("KsefHttpGateway.checkSubmission", () => {
  it.effect("reports an invoice KSeF has not finished with as processing", () =>
    Effect.gen(function* () {
      const taken = fakeKsef({
        certificates,
        invoiceStatus: statusResponse({
          code: 100,
          description: "Faktura przyjęta do dalszego przetwarzania",
        }),
      });

      const working = fakeKsef({
        certificates,
        invoiceStatus: statusResponse({ code: 150, description: "Trwa przetwarzanie" }),
      });

      assert.deepStrictEqual(yield* check(taken), KsefSubmissionStatus.Processing());
      assert.deepStrictEqual(yield* check(working), KsefSubmissionStatus.Processing());
      assert.strictEqual(
        callsTo(taken, READ_STATUS)[0]?.headers["x-error-format"],
        "problem-details",
      );
    }),
  );

  it.effect("reports an accepted invoice with its KSeF number", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        invoiceStatus: statusResponse({ code: 200, description: "Sukces" }, KSEF_NUMBER),
      });

      assert.deepStrictEqual(
        yield* check(fake),
        KsefSubmissionStatus.Accepted({ ksefNumber: KSEF_NUMBER }),
      );
    }),
  );

  it.effect("fails when KSeF reports success without a valid KSeF number", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        invoiceStatus: statusResponse({ code: 200, description: "Sukces" }),
      });

      const error = yield* check(fake).pipe(Effect.flip);

      assert.strictEqual(error._tag, "KsefApiError");
    }),
  );

  it.effect("reports a duplicate with the KSeF number and the session of the original", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        invoiceStatus: statusResponse({
          code: 440,
          description: "Duplikat faktury",
          details: [
            `Duplikat faktury. Faktura o numerze KSeF: ${KSEF_NUMBER} została już prawidłowo przesłana do systemu w sesji: 20261214-SO-2F14610000-242991F8C9-B4`,
          ],
          extensions: {
            originalSessionReferenceNumber: "20261214-SO-2F14610000-242991F8C9-B4",
            originalKsefNumber: KSEF_NUMBER,
          },
        }),
      });

      assert.deepStrictEqual(
        yield* check(fake),
        KsefSubmissionStatus.Duplicate({
          originalKsefNumber: KSEF_NUMBER,
          originalSessionReference: "20261214-SO-2F14610000-242991F8C9-B4",
        }),
      );
    }),
  );

  it.effect("reports a bare duplicate when KSeF does not name the original", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        invoiceStatus: statusResponse({ code: 440, description: "Duplikat faktury" }),
      });

      assert.deepStrictEqual(
        yield* check(fake),
        KsefSubmissionStatus.Duplicate({
          originalKsefNumber: null,
          originalSessionReference: null,
        }),
      );
    }),
  );

  it.effect("reports a rejected invoice with KSeF's description and details", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        invoiceStatus: statusResponse({
          code: 450,
          description: "Błąd weryfikacji semantyki dokumentu faktury",
          details: ["Pole P_1 nie może być późniejsze niż data przyjęcia dokumentu."],
        }),
      });

      assert.deepStrictEqual(
        yield* check(fake),
        KsefSubmissionStatus.Rejected({
          code: 450,
          reason:
            "KSeF odrzucił fakturę (kod 450): Błąd weryfikacji semantyki dokumentu faktury · Pole P_1 nie może być późniejsze niż data przyjęcia dokumentu.",
        }),
      );
    }),
  );

  it.effect("says the invoice can be sent again when KSeF cancelled its processing", () =>
    Effect.gen(function* () {
      for (const code of [405, 500, 550]) {
        const fake = fakeKsef({
          certificates,
          invoiceStatus: statusResponse({
            code,
            description: "Przetwarzanie anulowane z powodu błędu sesji",
          }),
        });

        const status = yield* check(fake);

        assert.deepStrictEqual(
          status,
          KsefSubmissionStatus.Rejected({
            code,
            reason: `KSeF nie przetworzył faktury (kod ${String(code)}): Przetwarzanie anulowane z powodu błędu sesji. KSeF nie przyjął tej faktury, można ją wysłać ponownie.`,
          }),
        );
      }
    }),
  );

  it.effect("says the token may not issue invoices when KSeF reports the permission scope", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        invoiceStatus: statusResponse({
          code: 410,
          description: "Nieprawidłowy zakres uprawnień",
        }),
      });

      const status = yield* check(fake);

      assert.strictEqual(status._tag, "Rejected");
      assert.match(
        KsefSubmissionStatus.$match(status, {
          Processing: () => "",
          Accepted: () => "",
          Duplicate: () => "",
          Rejected: ({ code, reason }) => `${String(code)} ${reason}`,
        }),
        /^410 .*nie ma uprawnienia do wystawiania faktur \(InvoiceWrite\)/u,
      );
    }),
  );

  it.effect("fails with an authentication error when KSeF refuses the sign-in", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({ certificates, override: signInRefused });
      const error = yield* check(fake).pipe(Effect.flip);

      assert.strictEqual(error._tag, "KsefAuthenticationError");
      assert.deepStrictEqual(callsTo(fake, READ_STATUS), []);
    }),
  );

  it.effect("fails with KSeF's code and details when the status cannot be read", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        override: replyTo(
          READ_STATUS,
          badRequest(21405, "Błąd walidacji danych wejściowych.", ["Nieznany numer referencyjny."]),
        ),
      });

      const error = yield* check(fake).pipe(Effect.flip);

      assert.strictEqual(error._tag, "KsefApiError");
      assert.include(
        error.reason,
        "(HTTP 400): 21405 · Błąd walidacji danych wejściowych. · Nieznany numer referencyjny.",
      );
    }),
  );
});
