import { Data, Effect, Layer, Option, Predicate, Schema } from "effect";
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http";
import type { Headers } from "effect/http";

export const FAKE_ACCESS_TOKEN = "jwt-access-token";

export const FAKE_SESSION_REFERENCE = "20261214-SO-2C3E6C8000-B675CF5D68-07";

export const FAKE_INVOICE_REFERENCE = "20261214-EE-319D7EE000-B67F415CDC-2C";

export interface FakeKsefCall {
  readonly method: string;
  readonly path: string;
  readonly query: string;
  readonly headers: Headers.Headers;
  readonly body: string;
}

export type FakeKsefReply = Data.TaggedEnum<{
  Answer: {
    readonly status: number;
    readonly body: Schema.Json;
    readonly headers: Readonly<Record<string, string>>;
  };
  BrokenConnection: {};
  NoAnswer: {};
}>;

export const FakeKsefReply = Data.taggedEnum<FakeKsefReply>();

export const answer = (
  status: number,
  body: Schema.Json = null,
  headers: Readonly<Record<string, string>> = {},
): FakeKsefReply => FakeKsefReply.Answer({ status, body, headers });

export interface FakeKsefCertificate {
  readonly certificate: string;
  readonly publicKeyId?: string;
  readonly validFrom: string;
  readonly validTo: string;
  readonly usage: ReadonlyArray<string>;
}

export interface FakeKsefHeldInvoice {
  readonly ksefNumber: string;
  readonly invoiceNumber: string;
  readonly invoiceHash: string;
}

export interface FakeKsefSession {
  readonly reference: string;
  readonly pages: ReadonlyArray<ReadonlyArray<Schema.Json>>;
}

export interface FakeKsefOptions {
  readonly certificates: ReadonlyArray<FakeKsefCertificate>;
  readonly invoiceStatus?: Schema.Json;
  readonly heldInvoices?: ReadonlyArray<FakeKsefHeldInvoice>;
  readonly originalSession?: FakeKsefSession;
  readonly override?: (call: FakeKsefCall) => Option.Option<FakeKsefReply>;
}

export interface FakeKsef {
  readonly layer: Layer.Layer<HttpClient.HttpClient>;
  readonly calls: ReadonlyArray<FakeKsefCall>;
}

const decodeInvoiceNumberFilter = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ invoiceNumber: Schema.String })),
);

const unauthorized = answer(401, {
  title: "Unauthorized",
  status: 401,
  detail: "Wymagane jest uwierzytelnienie.",
  timestamp: "2026-12-14T10:00:00+00:00",
});

const SESSION_INVOICES_ROUTE = /^GET \/sessions\/([^/]+)\/invoices$/u;

const CONTINUATION_TOKEN = /^page-(\d+)$/u;

const sessionNotFound = (reference: string): FakeKsefReply =>
  answer(
    400,
    {
      title: "Bad Request",
      status: 400,
      instance: `/v2/sessions/${reference}/invoices`,
      detail: "Żądanie jest nieprawidłowe.",
      errors: [
        {
          code: 21173,
          description: "Brak sesji o wskazanym numerze referencyjnym.",
          details: [`Sesja o numerze referencyjnym ${reference} nie została znaleziona.`],
        },
      ],
      timestamp: "2026-12-14T10:00:00+00:00",
    },
    { "content-type": "application/problem+json" },
  );

const sessionInvoicesReply = (
  session: FakeKsefSession | undefined,
  reference: string,
  call: FakeKsefCall,
): FakeKsefReply => {
  if (session?.reference !== reference) return sessionNotFound(reference);

  const token = CONTINUATION_TOKEN.exec(call.headers["x-continuation-token"] ?? "");
  const index = token === null ? 0 : Number(token[1]);

  return answer(200, {
    continuationToken: index + 1 < session.pages.length ? `page-${String(index + 1)}` : null,
    invoices: [...(session.pages[index] ?? [])],
  });
};

const signInReply = (route: string): Option.Option<FakeKsefReply> => {
  if (route === "POST /auth/challenge") {
    return Option.some(
      answer(200, {
        challenge: "20261214-CR-0000000000-0000000000-AA",
        timestampMs: 1797242400000,
      }),
    );
  }

  if (route === "POST /auth/ksef-token") {
    return Option.some(
      answer(202, {
        referenceNumber: "auth-reference",
        authenticationToken: { token: "temp-auth-token", validUntil: "2026-12-14T11:00:00Z" },
      }),
    );
  }

  if (route === "GET /auth/auth-reference") {
    return Option.some(answer(200, { status: { code: 200, description: "OK" } }));
  }

  if (route === "POST /auth/token/redeem") {
    return Option.some(
      answer(200, {
        accessToken: { token: FAKE_ACCESS_TOKEN, validUntil: "2026-12-14T10:30:00Z" },
      }),
    );
  }

  return Option.none();
};

const reply = (options: FakeKsefOptions, call: FakeKsefCall): FakeKsefReply => {
  const route = `${call.method} ${call.path}`;

  if (route === "GET /security/public-key-certificates") {
    return answer(
      200,
      options.certificates.map((certificate) => ({ ...certificate })),
    );
  }

  const signIn = signInReply(route);

  if (Option.isSome(signIn)) return signIn.value;

  if (call.headers["authorization"] !== `Bearer ${FAKE_ACCESS_TOKEN}`) return unauthorized;

  if (route === "POST /sessions/online") {
    return answer(201, {
      referenceNumber: FAKE_SESSION_REFERENCE,
      validUntil: "2026-12-14T22:00:00+00:00",
    });
  }

  if (route === `POST /sessions/online/${FAKE_SESSION_REFERENCE}/invoices`) {
    return answer(202, { referenceNumber: FAKE_INVOICE_REFERENCE });
  }

  if (route === `POST /sessions/online/${FAKE_SESSION_REFERENCE}/close`) {
    return answer(204);
  }

  if (
    route === `GET /sessions/${FAKE_SESSION_REFERENCE}/invoices/${FAKE_INVOICE_REFERENCE}` &&
    options.invoiceStatus !== undefined
  ) {
    return answer(200, options.invoiceStatus);
  }

  const sessionInvoices = SESSION_INVOICES_ROUTE.exec(route);

  if (sessionInvoices !== null) {
    return sessionInvoicesReply(options.originalSession, sessionInvoices[1] ?? "", call);
  }

  if (route === "POST /invoices/query/metadata") {
    const filter = decodeInvoiceNumberFilter(call.body);

    return answer(200, {
      hasMore: false,
      isTruncated: false,
      invoices: (options.heldInvoices ?? [])
        .filter(
          (invoice) =>
            Option.isNone(filter) || invoice.invoiceNumber === filter.value.invoiceNumber,
        )
        .map((invoice) => ({ ...invoice })),
    });
  }

  return answer(404);
};

export const fakeKsef = (options: FakeKsefOptions): FakeKsef => {
  const calls: Array<FakeKsefCall> = [];

  const layer = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) => {
      const call = {
        method: request.method,
        path: url.pathname.replace(/^\/v2/u, ""),
        query: url.search,
        headers: request.headers,
        body: Predicate.isTagged(request.body, "Uint8Array")
          ? new TextDecoder().decode(request.body.body)
          : "",
      };

      calls.push(call);

      const overridden = options.override?.(call) ?? Option.none();

      return FakeKsefReply.$match(
        Option.getOrElse(overridden, () => reply(options, call)),
        {
          Answer: ({ body, headers, status }) =>
            Effect.succeed(
              HttpClientResponse.fromWeb(
                request,
                new Response(body === null ? null : JSON.stringify(body), {
                  status,
                  headers: { "content-type": "application/json", ...headers },
                }),
              ),
            ),
          BrokenConnection: () =>
            Effect.fail(
              new HttpClientError.HttpClientError({
                reason: new HttpClientError.TransportError({
                  request,
                  description: "connection reset",
                }),
              }),
            ),
          NoAnswer: () => Effect.never,
        },
      );
    }),
  );

  return { layer, calls };
};
