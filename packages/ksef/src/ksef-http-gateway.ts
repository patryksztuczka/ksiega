import { KsefGateway } from "@ksiega/core/accounting";
import type { KsefRemoteInvoice } from "@ksiega/core/accounting";
import { KsefApiError, KsefAuthenticationError } from "@ksiega/domain/accounting/accounting.errors";
import type { KsefEnvironment } from "@ksiega/domain/accounting/ksef";
import { CurrencyCode, Grosze, IsoDate } from "@ksiega/domain/accounting/money";
import {
  CounterpartyTaxId,
  CountryCode,
  DocumentNumber,
  KsefNumber,
} from "@ksiega/domain/accounting/revenue-entry";
import {
  Cause,
  Duration,
  Effect,
  Layer,
  Match,
  Option,
  Predicate,
  Redacted,
  Schedule,
  Schema,
} from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import type { HttpClientError } from "effect/http";

import { parseFaInvoiceXml } from "./fa3-parser.ts";
import { KsefAuthPendingError } from "./ksef-gateway.errors.ts";
import { encryptKsefTokenWithCertificate } from "./x509-spki.ts";

const KSEF_BASE_URLS: Readonly<Record<KsefEnvironment, string>> = {
  test: "https://api-test.ksef.mf.gov.pl/v2",
  demo: "https://api-demo.ksef.mf.gov.pl/v2",
  prod: "https://api.ksef.mf.gov.pl/v2",
};

const XML_FETCH_CONCURRENCY = 4;

const MAX_METADATA_PAGES = 20;

const PAGE_SIZE = 100;

const PublicKeyCertificate = Schema.Struct({
  certificate: Schema.String,
  validFrom: Schema.String,
  validTo: Schema.String,
  usage: Schema.Array(Schema.String),
});

const PublicKeyCertificatesResponse = Schema.Array(PublicKeyCertificate);

const AuthChallengeResponse = Schema.Struct({
  challenge: Schema.String,
  timestampMs: Schema.Finite,
});

const AuthKsefTokenResponse = Schema.Struct({
  referenceNumber: Schema.String,
  authenticationToken: Schema.Struct({
    token: Schema.String,
    validUntil: Schema.String,
  }),
});

const AuthStatusResponse = Schema.Struct({
  status: Schema.Struct({
    code: Schema.Int,
    description: Schema.String,
  }),
});

const TokenRedeemResponse = Schema.Struct({
  accessToken: Schema.Struct({
    token: Schema.String,
    validUntil: Schema.String,
  }),
});

const InvoiceMetadataItem = Schema.Struct({
  ksefNumber: KsefNumber,
  invoiceNumber: DocumentNumber,
  issueDate: IsoDate,
  invoiceType: Schema.String,
  currency: CurrencyCode,
  netAmount: Schema.Finite,
  grossAmount: Schema.Finite,
  vatAmount: Schema.Finite,
  buyer: Schema.Struct({
    name: Schema.optional(Schema.NullOr(Schema.String)),
    identifier: Schema.Struct({
      type: Schema.Literals(["Nip", "VatUe", "Other", "None"]),
      value: Schema.optional(Schema.NullOr(Schema.String)),
    }),
  }),
});

const InvoiceMetadataPageResponse = Schema.Struct({
  hasMore: Schema.Boolean,
  invoices: Schema.Array(InvoiceMetadataItem),
});

const formatHttpFailure = (
  prefix: string,
  cause: HttpClientError.HttpClientError | Schema.SchemaError | Cause.TimeoutError,
): string =>
  Predicate.isTagged(cause, "HttpClientError") &&
  Predicate.isTagged(cause.reason, "StatusCodeError")
    ? `${prefix} (HTTP ${String(cause.reason.response.status)})`
    : `${prefix}: ${Cause.pretty(Cause.fail(cause))}`;

const toMinorUnits = (amount: number): Grosze => Grosze.make(Math.round(amount * 100));

interface BuyerIdentity {
  readonly countryCode: CountryCode | null;
  readonly taxId: CounterpartyTaxId | null;
}

const metadataBuyerCountryAndId = (
  buyer: (typeof InvoiceMetadataItem.Type)["buyer"],
): BuyerIdentity => {
  const rawValue = buyer.identifier.value?.trim() ?? "";

  if (rawValue === "" || buyer.identifier.type === "None") {
    return { countryCode: null, taxId: null };
  }

  return Match.value(buyer.identifier.type).pipe(
    Match.when("Nip", () => ({
      countryCode: CountryCode.make("PL"),
      taxId: CounterpartyTaxId.make(rawValue.slice(0, 50)),
    })),
    Match.when("VatUe", () => {
      const prefix = rawValue.slice(0, 2).toUpperCase();
      const hasPrefix = /^[A-Z]{2}$/u.test(prefix);

      return {
        countryCode: hasPrefix ? CountryCode.make(prefix) : null,
        taxId: CounterpartyTaxId.make((hasPrefix ? rawValue.slice(2) : rawValue).slice(0, 50)),
      };
    }),
    Match.when("Other", () => ({
      countryCode: null,
      taxId: CounterpartyTaxId.make(rawValue.slice(0, 50)),
    })),
    Match.exhaustive,
  );
};

export interface KsefHttpGatewayOptions {
  readonly baseUrls?: Readonly<Record<KsefEnvironment, string>>;
}

export const KsefHttpGateway = {
  layer: (options: KsefHttpGatewayOptions = {}) =>
    Layer.effect(
      KsefGateway,
      Effect.gen(function* () {
        const http = yield* HttpClient.HttpClient;
        const baseUrls = options.baseUrls ?? KSEF_BASE_URLS;

        const authenticate = (
          baseUrl: string,
          nip: string,
          token: Redacted.Redacted,
        ): Effect.Effect<Redacted.Redacted, KsefAuthenticationError> =>
          Effect.gen(function* () {
            const certificates = yield* http
              .execute(
                HttpClientRequest.get(`${baseUrl}/security/public-key-certificates`).pipe(
                  HttpClientRequest.acceptJson,
                ),
              )
              .pipe(
                Effect.flatMap(HttpClientResponse.filterStatusOk),
                Effect.flatMap(HttpClientResponse.schemaBodyJson(PublicKeyCertificatesResponse)),
                Effect.timeout(Duration.seconds(15)),
                Effect.mapError(
                  (cause) =>
                    new KsefAuthenticationError({
                      reason: formatHttpFailure(
                        "Nie udało się pobrać certyfikatów publicznych KSeF",
                        cause,
                      ),
                    }),
                ),
              );

            const tokenCert = certificates.find((cert) =>
              cert.usage.includes("KsefTokenEncryption"),
            );

            if (tokenCert === undefined) {
              return yield* new KsefAuthenticationError({
                reason: "KSeF nie zwrócił aktywnego certyfikatu KsefTokenEncryption.",
              });
            }

            const challenge = yield* http
              .execute(
                HttpClientRequest.post(`${baseUrl}/auth/challenge`).pipe(
                  HttpClientRequest.acceptJson,
                ),
              )
              .pipe(
                Effect.flatMap(HttpClientResponse.filterStatusOk),
                Effect.flatMap(HttpClientResponse.schemaBodyJson(AuthChallengeResponse)),
                Effect.timeout(Duration.seconds(15)),
                Effect.mapError(
                  (cause) =>
                    new KsefAuthenticationError({
                      reason: formatHttpFailure(
                        "Nie udało się pobrać wyzwania KSeF (/auth/challenge)",
                        cause,
                      ),
                    }),
                ),
              );

            const encryptedToken = yield* encryptKsefTokenWithCertificate(
              tokenCert.certificate,
              Redacted.value(token),
              challenge.timestampMs,
            );

            const authInit = yield* http
              .execute(
                HttpClientRequest.post(`${baseUrl}/auth/ksef-token`).pipe(
                  HttpClientRequest.acceptJson,
                  HttpClientRequest.bodyJsonUnsafe({
                    challenge: challenge.challenge,
                    contextIdentifier: { type: "Nip", value: nip },
                    encryptedToken,
                  }),
                ),
              )
              .pipe(
                Effect.flatMap(HttpClientResponse.filterStatusOk),
                Effect.flatMap(HttpClientResponse.schemaBodyJson(AuthKsefTokenResponse)),
                Effect.timeout(Duration.seconds(15)),
                Effect.mapError(
                  (cause) =>
                    new KsefAuthenticationError({
                      reason: formatHttpFailure(
                        "Uwierzytelnianie tokenem KSeF zostało odrzucone",
                        cause,
                      ),
                    }),
                ),
              );

            const checkAuthStatus = http
              .execute(
                HttpClientRequest.get(`${baseUrl}/auth/${authInit.referenceNumber}`).pipe(
                  HttpClientRequest.acceptJson,
                  HttpClientRequest.bearerToken(authInit.authenticationToken.token),
                ),
              )
              .pipe(
                Effect.flatMap(HttpClientResponse.filterStatusOk),
                Effect.flatMap(HttpClientResponse.schemaBodyJson(AuthStatusResponse)),
                Effect.timeout(Duration.seconds(15)),
                Effect.mapError(
                  (cause) =>
                    new KsefAuthenticationError({
                      reason: formatHttpFailure(
                        "Błąd sprawdzania statusu uwierzytelnienia KSeF",
                        cause,
                      ),
                    }),
                ),
                Effect.flatMap(
                  (
                    statusResponse,
                  ): Effect.Effect<void, KsefAuthPendingError | KsefAuthenticationError> => {
                    if (statusResponse.status.code === 200) {
                      return Effect.void;
                    }

                    if (statusResponse.status.code === 100) {
                      return Effect.fail(
                        new KsefAuthPendingError({ code: statusResponse.status.code }),
                      );
                    }

                    return Effect.fail(
                      new KsefAuthenticationError({
                        reason: `KSeF odrzucił logowanie (kod ${String(statusResponse.status.code)}): ${statusResponse.status.description}`,
                      }),
                    );
                  },
                ),
              );

            yield* checkAuthStatus.pipe(
              Effect.retry({
                schedule: Schedule.spaced(Duration.millis(500)),
                times: 20,
                while: (error) => Predicate.isTagged(error, "KsefAuthPendingError"),
              }),
              Effect.catchTag("KsefAuthPendingError", () =>
                Effect.fail(
                  new KsefAuthenticationError({
                    reason: "Przekroczono czas oczekiwania na potwierdzenie sesji KSeF.",
                  }),
                ),
              ),
            );

            const redeemed = yield* http
              .execute(
                HttpClientRequest.post(`${baseUrl}/auth/token/redeem`).pipe(
                  HttpClientRequest.acceptJson,
                  HttpClientRequest.bearerToken(authInit.authenticationToken.token),
                ),
              )
              .pipe(
                Effect.flatMap(HttpClientResponse.filterStatusOk),
                Effect.flatMap(HttpClientResponse.schemaBodyJson(TokenRedeemResponse)),
                Effect.timeout(Duration.seconds(15)),
                Effect.mapError(
                  (cause) =>
                    new KsefAuthenticationError({
                      reason: formatHttpFailure(
                        "Nie udało się wymienić tokena operacyjnego KSeF na JWT",
                        cause,
                      ),
                    }),
                ),
              );

            return Redacted.make(redeemed.accessToken.token);
          });

        return KsefGateway.of({
          fetchSalesInvoices: (request) =>
            Effect.gen(function* () {
              const baseUrl = baseUrls[request.environment].replace(/\/$/u, "");
              const accessToken = yield* authenticate(baseUrl, request.nip, request.token);
              const collected: Array<typeof InvoiceMetadataItem.Type> = [];

              for (let pageOffset = 0; pageOffset < MAX_METADATA_PAGES; pageOffset += 1) {
                const page = yield* http
                  .execute(
                    HttpClientRequest.post(
                      `${baseUrl}/invoices/query/metadata?sortOrder=Asc&pageOffset=${String(pageOffset)}&pageSize=${String(PAGE_SIZE)}`,
                    ).pipe(
                      HttpClientRequest.acceptJson,
                      HttpClientRequest.bearerToken(Redacted.value(accessToken)),
                      HttpClientRequest.bodyJsonUnsafe({
                        subjectType: "Subject1",
                        dateRange: {
                          dateType: "Issue",
                          from: `${request.dateFrom}T00:00:00Z`,
                          to: `${request.dateTo}T23:59:59Z`,
                        },
                      }),
                    ),
                  )
                  .pipe(
                    Effect.flatMap(HttpClientResponse.filterStatusOk),
                    Effect.flatMap(HttpClientResponse.schemaBodyJson(InvoiceMetadataPageResponse)),
                    Effect.timeout(Duration.seconds(20)),
                    Effect.mapError(
                      (cause) =>
                        new KsefApiError({
                          reason: formatHttpFailure(
                            "Nie udało się pobrać listy faktur z KSeF",
                            cause,
                          ),
                        }),
                    ),
                  );

                collected.push(...page.invoices);

                if (!page.hasMore) break;
              }

              return yield* Effect.forEach(
                collected,
                (item): Effect.Effect<KsefRemoteInvoice> =>
                  http
                    .execute(
                      HttpClientRequest.get(`${baseUrl}/invoices/ksef/${item.ksefNumber}`).pipe(
                        HttpClientRequest.bearerToken(Redacted.value(accessToken)),
                      ),
                    )
                    .pipe(
                      Effect.flatMap(HttpClientResponse.filterStatusOk),
                      Effect.flatMap((response) => response.text),
                      Effect.timeout(Duration.seconds(15)),
                      Effect.map(parseFaInvoiceXml),
                      Effect.option,
                      Effect.map((parsedOption) => {
                        const fallbackBuyer = metadataBuyerCountryAndId(item.buyer);
                        const parsed = Option.getOrUndefined(parsedOption);

                        const saleDate =
                          parsed !== undefined && Option.isSome(parsed.saleDate)
                            ? parsed.saleDate.value
                            : item.issueDate;

                        const buyerCountryCode =
                          parsed !== undefined && Option.isSome(parsed.buyerCountryCode)
                            ? parsed.buyerCountryCode.value
                            : fallbackBuyer.countryCode;

                        const buyerTaxId =
                          parsed !== undefined && Option.isSome(parsed.buyerTaxId)
                            ? parsed.buyerTaxId.value
                            : fallbackBuyer.taxId;

                        return {
                          ksefNumber: item.ksefNumber,
                          invoiceNumber: item.invoiceNumber,
                          issueDate: item.issueDate,
                          revenueDate: saleDate,
                          invoiceType: item.invoiceType,
                          counterpartyName: item.buyer.name ?? null,
                          counterpartyCountryCode: buyerCountryCode,
                          counterpartyTaxId: buyerTaxId,
                          currency: item.currency,
                          netMinor: toMinorUnits(item.netAmount),
                          grossMinor: toMinorUnits(item.grossAmount),
                          vatMinor: toMinorUnits(item.vatAmount),
                          lines: parsed?.lines ?? [],
                        };
                      }),
                    ),
                { concurrency: XML_FETCH_CONCURRENCY },
              );
            }),
        });
      }),
    ),
};
