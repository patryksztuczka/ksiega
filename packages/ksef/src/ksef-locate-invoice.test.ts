import { assert, describe, it } from "@effect/vitest";
import { IsoDate } from "@ksiega/domain/accounting/money";
import { DocumentNumber, KsefNumber } from "@ksiega/domain/accounting/revenue-entry";
import { Effect, Option, Schema } from "effect";

import { answer, fakeKsef } from "./testing/fake-ksef.ts";
import type { FakeKsef } from "./testing/fake-ksef.ts";
import {
  against,
  callsTo,
  certificates,
  credentials,
  INVOICE_SHA256_FROM_OPENSSL,
  INVOICE_XML,
  missingPermissions,
  replyTo,
  signInRefused,
} from "./testing/fixtures.ts";

const INVOICE_NUMBER = DocumentNumber.make("FV/2026/12/001");

const KSEF_NUMBER = KsefNumber.make("5261040828-20261214-010080DD2B5E-26");

const OTHER_KSEF_NUMBER = KsefNumber.make("5261040828-20261214-0200A1B2C3D4-7F");

const ORIGINAL_SESSION_REFERENCE = "20261214-SO-2F14610000-242991F8C9-B4";

const OTHER_FILE_SHA256 = "mkht+3m5trnfxlTYhq3QFn74LkEO69MFNlsMAkCDSPA=";

const locate = (
  fake: FakeKsef,
  issueDate = "2026-12-10",
  originalSessionReference: string | null = null,
) =>
  against(fake, (gateway) =>
    gateway.locateInvoice({
      credentials,
      number: INVOICE_NUMBER,
      issueDate: IsoDate.make(issueDate),
      xml: INVOICE_XML,
      originalSessionReference,
    }),
  );

const locateInOriginalSession = (fake: FakeKsef) =>
  locate(fake, "2026-12-10", ORIGINAL_SESSION_REFERENCE);

const QUERY_METADATA = "POST /invoices/query/metadata";

const LIST_ORIGINAL_SESSION = `GET /sessions/${ORIGINAL_SESSION_REFERENCE}/invoices`;

const decodeMetadataQuery = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      subjectType: Schema.String,
      invoiceNumber: Schema.String,
      dateRange: Schema.Struct({
        dateType: Schema.String,
        from: Schema.String,
        to: Schema.String,
      }),
    }),
  ),
);

const heldInvoice = (ksefNumber: string, invoiceHash: string) => ({
  ksefNumber,
  invoiceNumber: INVOICE_NUMBER,
  invoiceHash,
});

const acceptedInSession = (ordinalNumber: number, invoiceHash: string, ksefNumber: string) => ({
  ordinalNumber,
  invoiceNumber: INVOICE_NUMBER,
  ksefNumber,
  referenceNumber: `20261214-EE-2F15D39000-242207E5C4-${String(ordinalNumber).padStart(2, "0")}`,
  invoiceHash,
  invoicingDate: "2026-12-14T09:58:00+00:00",
  status: { code: 200, description: "Sukces" },
});

const refusedInSession = (ordinalNumber: number, invoiceHash: string) => ({
  ordinalNumber,
  referenceNumber: `20261214-EE-2F20AD2000-242386DF86-${String(ordinalNumber).padStart(2, "0")}`,
  invoiceHash,
  invoicingDate: "2026-12-14T09:59:00+00:00",
  status: { code: 440, description: "Duplikat faktury" },
});

const noAccessToSession = answer(
  403,
  {
    title: "Forbidden",
    status: 403,
    detail: "Brak dostępu do wskazanego zasobu.",
    reasonCode: "insufficient-resource-access",
    timestamp: "2026-12-14T10:00:00+00:00",
  },
  { "content-type": "application/problem+json" },
);

describe("KsefHttpGateway.locateInvoice", () => {
  it.effect("finds the invoice KSeF holds under this number with these exact bytes", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        heldInvoices: [
          heldInvoice(OTHER_KSEF_NUMBER, OTHER_FILE_SHA256),
          heldInvoice(KSEF_NUMBER, INVOICE_SHA256_FROM_OPENSSL),
        ],
      });

      const found = yield* locate(fake);
      const queryCall = callsTo(fake, QUERY_METADATA)[0];

      assert.deepStrictEqual(found, Option.some(KSEF_NUMBER));
      assert.deepStrictEqual(decodeMetadataQuery(queryCall?.body), {
        subjectType: "Subject1",
        invoiceNumber: INVOICE_NUMBER,
        dateRange: {
          dateType: "Issue",
          from: "2026-12-09T00:00:00.000Z",
          to: "2026-12-11T23:59:59.000Z",
        },
      });
      assert.strictEqual(queryCall?.headers["x-error-format"], "problem-details");
    }),
  );

  it.effect("does not ask KSeF about issue dates later than now", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        heldInvoices: [heldInvoice(KSEF_NUMBER, INVOICE_SHA256_FROM_OPENSSL)],
      });

      const found = yield* locate(fake, "2026-12-14");

      assert.deepStrictEqual(found, Option.some(KSEF_NUMBER));
      assert.deepStrictEqual(
        decodeMetadataQuery(callsTo(fake, QUERY_METADATA)[0]?.body).dateRange,
        {
          dateType: "Issue",
          from: "2026-12-13T00:00:00.000Z",
          to: "2026-12-14T10:00:00.000Z",
        },
      );
    }),
  );

  it.effect("finds nothing when KSeF holds this number with different content", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        heldInvoices: [heldInvoice(OTHER_KSEF_NUMBER, OTHER_FILE_SHA256)],
      });

      assert.deepStrictEqual(yield* locate(fake), Option.none());
    }),
  );

  it.effect("finds nothing when KSeF holds no invoice with this number", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        heldInvoices: [
          {
            ksefNumber: KSEF_NUMBER,
            invoiceNumber: "FV/2026/12/002",
            invoiceHash: INVOICE_SHA256_FROM_OPENSSL,
          },
        ],
      });

      assert.deepStrictEqual(yield* locate(fake), Option.none());
    }),
  );

  it.effect("fails with an authentication error when KSeF refuses the sign-in", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({ certificates, override: signInRefused });
      const error = yield* locate(fake).pipe(Effect.flip);

      assert.strictEqual(error._tag, "KsefAuthenticationError");
    }),
  );

  it.effect("fails with advice on the token when the token may not read invoices", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        override: replyTo(QUERY_METADATA, missingPermissions),
      });

      const error = yield* locate(fake).pipe(Effect.flip);

      assert.strictEqual(error._tag, "KsefApiError");
      assert.match(error.reason, /InvoiceRead, InvoiceWrite/u);
    }),
  );
});

describe("KsefHttpGateway.locateInvoice with the session KSeF named in its duplicate answer", () => {
  it.effect("finds the invoice in that session while the metadata index does not list it yet", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        heldInvoices: [],
        originalSession: {
          reference: ORIGINAL_SESSION_REFERENCE,
          pages: [[acceptedInSession(1, INVOICE_SHA256_FROM_OPENSSL, KSEF_NUMBER)]],
        },
      });

      const found = yield* locateInOriginalSession(fake);
      const listCall = callsTo(fake, LIST_ORIGINAL_SESSION)[0];

      assert.deepStrictEqual(found, Option.some(KSEF_NUMBER));
      assert.strictEqual(listCall?.query, "?pageSize=1000");
      assert.strictEqual(listCall?.headers["x-error-format"], "problem-details");
      assert.strictEqual(listCall?.headers["x-continuation-token"], undefined);
      assert.deepStrictEqual(callsTo(fake, QUERY_METADATA), []);
    }),
  );

  it.effect("follows the continuation token to the page that lists the invoice", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        originalSession: {
          reference: ORIGINAL_SESSION_REFERENCE,
          pages: [
            [acceptedInSession(1, OTHER_FILE_SHA256, OTHER_KSEF_NUMBER)],
            [acceptedInSession(2, INVOICE_SHA256_FROM_OPENSSL, KSEF_NUMBER)],
            [acceptedInSession(3, OTHER_FILE_SHA256, OTHER_KSEF_NUMBER)],
          ],
        },
      });

      const found = yield* locateInOriginalSession(fake);

      assert.deepStrictEqual(found, Option.some(KSEF_NUMBER));
      assert.deepStrictEqual(
        callsTo(fake, LIST_ORIGINAL_SESSION).map((call) => call.headers["x-continuation-token"]),
        [undefined, "page-1"],
      );
    }),
  );

  it.effect("finds nothing when that session accepted another file under this number", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        heldInvoices: [heldInvoice(KSEF_NUMBER, INVOICE_SHA256_FROM_OPENSSL)],
        originalSession: {
          reference: ORIGINAL_SESSION_REFERENCE,
          pages: [
            [
              acceptedInSession(1, OTHER_FILE_SHA256, OTHER_KSEF_NUMBER),
              refusedInSession(2, INVOICE_SHA256_FROM_OPENSSL),
            ],
          ],
        },
      });

      assert.deepStrictEqual(yield* locateInOriginalSession(fake), Option.none());
      assert.deepStrictEqual(callsTo(fake, QUERY_METADATA), []);
    }),
  );

  it.effect("finds nothing when the session belongs to someone else or does not exist", () =>
    Effect.gen(function* () {
      const forbidden = fakeKsef({
        certificates,
        override: replyTo(LIST_ORIGINAL_SESSION, noAccessToSession),
      });

      const unknown = fakeKsef({ certificates });

      const missing = fakeKsef({
        certificates,
        override: replyTo(LIST_ORIGINAL_SESSION, answer(404)),
      });

      assert.deepStrictEqual(yield* locateInOriginalSession(forbidden), Option.none());
      assert.deepStrictEqual(yield* locateInOriginalSession(unknown), Option.none());
      assert.deepStrictEqual(yield* locateInOriginalSession(missing), Option.none());
      assert.strictEqual(callsTo(unknown, LIST_ORIGINAL_SESSION).length, 1);
    }),
  );

  it.effect("fails with advice on the token when the token may not read sessions", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        override: replyTo(LIST_ORIGINAL_SESSION, missingPermissions),
      });

      const error = yield* locateInOriginalSession(fake).pipe(Effect.flip);

      assert.strictEqual(error._tag, "KsefApiError");
      assert.match(error.reason, /InvoiceRead, InvoiceWrite/u);
    }),
  );

  it.effect("fails when KSeF does not answer for the session, so the invoice is not reopened", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        override: replyTo(LIST_ORIGINAL_SESSION, answer(500)),
      });

      const error = yield* locateInOriginalSession(fake).pipe(Effect.flip);

      assert.strictEqual(error._tag, "KsefApiError");
      assert.include(error.reason, "(HTTP 500)");
    }),
  );

  it.effect("fails when the session's copy of the file carries no valid KSeF number", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        originalSession: {
          reference: ORIGINAL_SESSION_REFERENCE,
          pages: [[acceptedInSession(1, INVOICE_SHA256_FROM_OPENSSL, "not-a-ksef-number")]],
        },
      });

      const error = yield* locateInOriginalSession(fake).pipe(Effect.flip);

      assert.strictEqual(error._tag, "KsefApiError");
    }),
  );
});
