import { assert, describe, it } from "@effect/vitest";
import { IsoDate } from "@ksiega/domain/accounting/money";
import { DocumentNumber, KsefNumber } from "@ksiega/domain/accounting/revenue-entry";
import { Effect, Option, Schema } from "effect";

import { fakeKsef } from "./testing/fake-ksef.ts";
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

const locate = (fake: FakeKsef, issueDate = "2026-12-10") =>
  against(fake, (gateway) =>
    gateway.locateInvoice({
      credentials,
      number: INVOICE_NUMBER,
      issueDate: IsoDate.make(issueDate),
      xml: INVOICE_XML,
    }),
  );

const QUERY_METADATA = "POST /invoices/query/metadata";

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

describe("KsefHttpGateway.locateInvoice", () => {
  it.effect("finds the invoice KSeF holds under this number with these exact bytes", () =>
    Effect.gen(function* () {
      const fake = fakeKsef({
        certificates,
        heldInvoices: [
          heldInvoice(OTHER_KSEF_NUMBER, "mkht+3m5trnfxlTYhq3QFn74LkEO69MFNlsMAkCDSPA="),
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
        heldInvoices: [
          heldInvoice(OTHER_KSEF_NUMBER, "mkht+3m5trnfxlTYhq3QFn74LkEO69MFNlsMAkCDSPA="),
        ],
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
