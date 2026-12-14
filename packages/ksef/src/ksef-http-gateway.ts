import { KsefGateway, KsefSubmitOutcome } from "@ksiega/core/accounting";
import type {
  CheckSubmissionRequest,
  KsefCredentials,
  KsefRemoteInvoice,
  LocateInvoiceRequest,
  SubmitInvoiceRequest,
} from "@ksiega/core/accounting";
import { KsefApiError, KsefAuthenticationError } from "@ksiega/domain/accounting/accounting.errors";
import type { KsefEnvironment } from "@ksiega/domain/accounting/ksef";
import { CurrencyCode, Grosze, IsoDate } from "@ksiega/domain/accounting/money";
import { CountryCode } from "@ksiega/domain/accounting/postal-address";
import {
  CounterpartyTaxId,
  DocumentNumber,
  KsefNumber,
} from "@ksiega/domain/accounting/revenue-entry";
import {
  DateTime,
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

import { parseFaInvoiceXml } from "./fa3-parser.ts";
import { encryptInvoice, invoiceHashOf } from "./invoice-encryption.ts";
import type { EncryptedInvoice } from "./invoice-encryption.ts";
import { KsefAuthPendingError } from "./ksef-gateway.errors.ts";
import type { KsefEncryptionError } from "./ksef-gateway.errors.ts";
import { describeHttpFailure, httpRefusalOf, httpStatusOf, sentence } from "./ksef-http-failure.ts";
import type { KsefHttpFailure, KsefHttpRefusal } from "./ksef-http-failure.ts";
import {
  ksefNumberOf,
  SessionInvoiceStatusResponse,
  submissionStatusOf,
} from "./submission-status.ts";
import { encryptKsefTokenWithCertificate } from "./x509-spki.ts";

const KSEF_BASE_URLS: Readonly<Record<KsefEnvironment, string>> = {
  test: "https://api-test.ksef.mf.gov.pl/v2",
  demo: "https://api-demo.ksef.mf.gov.pl/v2",
  prod: "https://api.ksef.mf.gov.pl/v2",
};

const XML_FETCH_CONCURRENCY = 4;

const MAX_METADATA_PAGES = 40;

const PAGE_SIZE = 250;

const QUERY_WINDOW_DAYS = 90;

const SEND_INVOICE_TIMEOUT = Duration.seconds(30);

const LOOKUP_PAGE_SIZE = 250;

const SESSION_INVOICES_PAGE_SIZE = 1000;

const MAX_SESSION_INVOICE_PAGES = 10;

const SESSION_NOT_FOUND_CODE = 21173;

const FA3_FORM_CODE = { systemCode: "FA (3)", schemaVersion: "1-0E", value: "FA" };

const PublicKeyId = Schema.String.pipe(Schema.brand("PublicKeyId"));

const PublicKeyCertificate = Schema.Struct({
  certificate: Schema.String,
  publicKeyId: Schema.optional(Schema.NullOr(PublicKeyId)),
  validFrom: Schema.String,
  validTo: Schema.String,
  usage: Schema.Array(Schema.String),
});

type PublicKeyCertificate = typeof PublicKeyCertificate.Type;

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
  isTruncated: Schema.Boolean,
  invoices: Schema.Array(InvoiceMetadataItem),
});

const OpenOnlineSessionResponse = Schema.Struct({ referenceNumber: Schema.NonEmptyString });

const SendInvoiceResponse = Schema.Struct({ referenceNumber: Schema.NonEmptyString });

const InvoiceLookupPageResponse = Schema.Struct({
  invoices: Schema.Array(Schema.Struct({ ksefNumber: Schema.String, invoiceHash: Schema.String })),
});

const SessionInvoicesPageResponse = Schema.Struct({
  continuationToken: Schema.optional(Schema.NullOr(Schema.String)),
  invoices: Schema.Array(
    Schema.Struct({
      invoiceHash: Schema.String,
      ksefNumber: Schema.optional(Schema.NullOr(Schema.String)),
    }),
  ),
});

type SessionInvoicesPageResponse = typeof SessionInvoicesPageResponse.Type;

const sessionIsNotOurs = ({ status, reasonCode, errorCodes }: KsefHttpRefusal): boolean =>
  status === 404 ||
  (status === 403 && reasonCode === "insufficient-resource-access") ||
  (status === 400 && errorCodes.includes(SESSION_NOT_FOUND_CODE));

const outcomeOfFailedSend = (cause: KsefHttpFailure): Effect.Effect<KsefSubmitOutcome> =>
  Option.exists(httpStatusOf(cause), (status) => status >= 400 && status < 500)
    ? Effect.map(describeHttpFailure("KSeF nie przyjął faktury", cause), (reason) =>
        KsefSubmitOutcome.Refused({ reason }),
      )
    : Effect.map(describeHttpFailure("KSeF nie potwierdził przyjęcia faktury", cause), (reason) =>
        KsefSubmitOutcome.Unknown({
          reason: `${sentence(reason)} Nie wiadomo, czy faktura dotarła do KSeF.`,
        }),
      );

const failWithReason =
  <E>(prefix: string, makeError: (reason: string) => E) =>
  (cause: KsefHttpFailure): Effect.Effect<never, E> =>
    Effect.flatMap(describeHttpFailure(prefix, cause), (reason) => Effect.fail(makeError(reason)));

const authenticationFailure = (prefix: string) =>
  failWithReason(prefix, (reason) => new KsefAuthenticationError({ reason }));

const apiFailure = (prefix: string) =>
  failWithReason(prefix, (reason) => new KsefApiError({ reason }));

interface QueryWindow {
  readonly from: string;
  readonly to: string;
}

const queryWindows = (
  dateFrom: string,
  dateTo: string,
  now: DateTime.Utc,
): ReadonlyArray<QueryWindow> => {
  const requestedEnd = DateTime.makeUnsafe(`${dateTo}T23:59:59Z`);
  const end = DateTime.isLessThan(now, requestedEnd) ? now : requestedEnd;
  const windows: Array<QueryWindow> = [];
  let start = DateTime.makeUnsafe(`${dateFrom}T00:00:00Z`);

  while (!DateTime.isGreaterThan(start, end)) {
    const windowEnd = DateTime.subtract(DateTime.add(start, { days: QUERY_WINDOW_DAYS }), {
      seconds: 1,
    });

    const to = DateTime.isLessThan(windowEnd, end) ? windowEnd : end;

    windows.push({ from: DateTime.formatIso(start), to: DateTime.formatIso(to) });
    start = DateTime.add(to, { seconds: 1 });
  }

  return windows;
};

const lookupWindow = (issueDate: IsoDate, now: DateTime.Utc): Option.Option<QueryWindow> => {
  const day = DateTime.makeUnsafe(`${issueDate}T00:00:00Z`);
  const from = DateTime.subtract(day, { days: 1 });
  const dayAfterEnd = DateTime.subtract(DateTime.add(day, { days: 2 }), { seconds: 1 });
  const to = DateTime.isLessThan(now, dayAfterEnd) ? now : dayAfterEnd;

  return DateTime.isLessThan(to, from)
    ? Option.none()
    : Option.some({ from: DateTime.formatIso(from), to: DateTime.formatIso(to) });
};

const symmetricKeyCertificate = (
  certificates: ReadonlyArray<PublicKeyCertificate>,
  now: DateTime.Utc,
): Option.Option<PublicKeyCertificate> => {
  let chosen: Option.Option<{
    readonly certificate: PublicKeyCertificate;
    readonly validFrom: DateTime.Utc;
  }> = Option.none();

  for (const certificate of certificates) {
    const validFrom = DateTime.make(certificate.validFrom);
    const validTo = DateTime.make(certificate.validTo);

    if (
      certificate.usage.includes("SymmetricKeyEncryption") &&
      Option.isSome(validFrom) &&
      Option.isSome(validTo) &&
      !DateTime.isGreaterThan(validFrom.value, now) &&
      DateTime.isLessThan(now, validTo.value) &&
      (Option.isNone(chosen) || DateTime.isGreaterThan(validFrom.value, chosen.value.validFrom))
    ) {
      chosen = Option.some({ certificate, validFrom: validFrom.value });
    }
  }

  return Option.map(chosen, (found) => found.certificate);
};

const problemDetails = HttpClientRequest.setHeader("X-Error-Format", "problem-details");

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

interface KsefSignIn {
  readonly accessToken: Redacted.Redacted;
  readonly certificates: ReadonlyArray<PublicKeyCertificate>;
}

interface OpenSession {
  readonly url: string;
  readonly reference: string;
  readonly accessToken: Redacted.Redacted;
  readonly invoice: EncryptedInvoice;
}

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

        const baseUrlOf = (credentials: KsefCredentials): string =>
          baseUrls[credentials.environment].replace(/\/$/u, "");

        const authenticate = (
          credentials: KsefCredentials,
        ): Effect.Effect<KsefSignIn, KsefAuthenticationError> =>
          Effect.gen(function* () {
            const baseUrl = baseUrlOf(credentials);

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
                Effect.catch(
                  authenticationFailure("Nie udało się pobrać certyfikatów publicznych KSeF"),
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
                Effect.catch(
                  authenticationFailure("Nie udało się pobrać wyzwania KSeF (/auth/challenge)"),
                ),
              );

            const encryptedToken = yield* encryptKsefTokenWithCertificate(
              tokenCert.certificate,
              Redacted.value(credentials.token),
              challenge.timestampMs,
            );

            const authInit = yield* http
              .execute(
                HttpClientRequest.post(`${baseUrl}/auth/ksef-token`).pipe(
                  HttpClientRequest.acceptJson,
                  HttpClientRequest.bodyJsonUnsafe({
                    challenge: challenge.challenge,
                    contextIdentifier: { type: "Nip", value: credentials.nip },
                    encryptedToken,
                  }),
                ),
              )
              .pipe(
                Effect.flatMap(HttpClientResponse.filterStatusOk),
                Effect.flatMap(HttpClientResponse.schemaBodyJson(AuthKsefTokenResponse)),
                Effect.timeout(Duration.seconds(15)),
                Effect.catch(
                  authenticationFailure("Uwierzytelnianie tokenem KSeF zostało odrzucone"),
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
                Effect.catch(
                  authenticationFailure("Błąd sprawdzania statusu uwierzytelnienia KSeF"),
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
                Effect.catch(
                  authenticationFailure("Nie udało się wymienić tokena operacyjnego KSeF na JWT"),
                ),
              );

            return { accessToken: Redacted.make(redeemed.accessToken.token), certificates };
          });

        const openSession = (
          request: SubmitInvoiceRequest,
        ): Effect.Effect<
          OpenSession,
          KsefAuthenticationError | KsefApiError | KsefEncryptionError
        > =>
          Effect.gen(function* () {
            const baseUrl = baseUrlOf(request.credentials);
            const signIn = yield* authenticate(request.credentials);

            const certificate = yield* Effect.fromOption(
              symmetricKeyCertificate(signIn.certificates, yield* DateTime.now),
            ).pipe(
              Effect.mapError(
                () =>
                  new KsefApiError({
                    reason:
                      "KSeF nie zwrócił ważnego certyfikatu SymmetricKeyEncryption do szyfrowania faktur.",
                  }),
              ),
            );

            const invoice = yield* encryptInvoice(certificate.certificate, request.xml);

            const opened = yield* http
              .execute(
                HttpClientRequest.post(`${baseUrl}/sessions/online`).pipe(
                  HttpClientRequest.acceptJson,
                  problemDetails,
                  HttpClientRequest.bearerToken(Redacted.value(signIn.accessToken)),
                  HttpClientRequest.bodyJsonUnsafe({
                    formCode: FA3_FORM_CODE,
                    encryption: {
                      encryptedSymmetricKey: invoice.encryptedSymmetricKey,
                      initializationVector: invoice.initializationVector,
                      publicKeyId: certificate.publicKeyId ?? undefined,
                    },
                  }),
                ),
              )
              .pipe(
                Effect.flatMap(HttpClientResponse.filterStatusOk),
                Effect.flatMap(HttpClientResponse.schemaBodyJson(OpenOnlineSessionResponse)),
                Effect.timeout(Duration.seconds(15)),
                Effect.catch(apiFailure("Nie udało się otworzyć sesji wysyłki faktur w KSeF")),
              );

            return {
              url: `${baseUrl}/sessions/online/${encodeURIComponent(opened.referenceNumber)}`,
              reference: opened.referenceNumber,
              accessToken: signIn.accessToken,
              invoice,
            };
          });

        const sendInvoice = (session: OpenSession): Effect.Effect<KsefSubmitOutcome> =>
          http
            .execute(
              HttpClientRequest.post(`${session.url}/invoices`).pipe(
                HttpClientRequest.acceptJson,
                problemDetails,
                HttpClientRequest.bearerToken(Redacted.value(session.accessToken)),
                HttpClientRequest.bodyJsonUnsafe({
                  invoiceHash: session.invoice.invoiceHash,
                  invoiceSize: session.invoice.invoiceSize,
                  encryptedInvoiceHash: session.invoice.encryptedInvoiceHash,
                  encryptedInvoiceSize: session.invoice.encryptedInvoiceSize,
                  encryptedInvoiceContent: session.invoice.encryptedInvoiceContent,
                  offlineMode: false,
                }),
              ),
            )
            .pipe(
              Effect.flatMap(HttpClientResponse.filterStatusOk),
              Effect.flatMap(HttpClientResponse.schemaBodyJson(SendInvoiceResponse)),
              Effect.timeout(SEND_INVOICE_TIMEOUT),
              Effect.map((sent) =>
                KsefSubmitOutcome.Taken({
                  sessionReference: session.reference,
                  invoiceReference: sent.referenceNumber,
                }),
              ),
              Effect.catch(outcomeOfFailedSend),
            );

        const closeSession = (session: OpenSession): Effect.Effect<void> =>
          http
            .execute(
              HttpClientRequest.post(`${session.url}/close`).pipe(
                problemDetails,
                HttpClientRequest.bearerToken(Redacted.value(session.accessToken)),
              ),
            )
            .pipe(
              Effect.flatMap(HttpClientResponse.filterStatusOk),
              Effect.timeout(Duration.seconds(15)),
              Effect.asVoid,
              Effect.catch((cause) =>
                Effect.flatMap(
                  describeHttpFailure("Nie udało się zamknąć sesji KSeF", cause),
                  (reason) =>
                    Effect.logWarning("KSeF session left open", {
                      sessionReference: session.reference,
                      reason,
                    }),
                ),
              ),
            );

        const readSessionInvoices = (
          url: string,
          accessToken: Redacted.Redacted,
          continuationToken: Option.Option<string>,
        ): Effect.Effect<Option.Option<SessionInvoicesPageResponse>, KsefApiError> =>
          http
            .execute(
              HttpClientRequest.get(url).pipe(
                HttpClientRequest.acceptJson,
                problemDetails,
                HttpClientRequest.bearerToken(Redacted.value(accessToken)),
                HttpClientRequest.setHeaders(
                  Option.match(continuationToken, {
                    onNone: () => ({}),
                    onSome: (token) => ({ "x-continuation-token": token }),
                  }),
                ),
              ),
            )
            .pipe(
              Effect.flatMap(HttpClientResponse.filterStatusOk),
              Effect.flatMap(HttpClientResponse.schemaBodyJson(SessionInvoicesPageResponse)),
              Effect.timeout(Duration.seconds(15)),
              Effect.asSome,
              Effect.catch((cause) =>
                Effect.flatMap(httpRefusalOf(cause), (refusal) =>
                  Option.exists(refusal, sessionIsNotOurs)
                    ? Effect.succeedNone
                    : apiFailure("Nie udało się odczytać faktur sesji w KSeF")(cause),
                ),
              ),
            );

        const findInSession = (
          credentials: KsefCredentials,
          sessionReference: string,
          invoiceHash: string,
        ): Effect.Effect<Option.Option<string>, KsefAuthenticationError | KsefApiError> =>
          Effect.gen(function* () {
            const url = `${baseUrlOf(credentials)}/sessions/${encodeURIComponent(sessionReference)}/invoices?pageSize=${String(SESSION_INVOICES_PAGE_SIZE)}`;
            const { accessToken } = yield* authenticate(credentials);
            let continuationToken = Option.none<string>();

            for (let read = 0; read < MAX_SESSION_INVOICE_PAGES; read += 1) {
              const page = yield* readSessionInvoices(url, accessToken, continuationToken);

              if (Option.isNone(page)) {
                return Option.none();
              }

              for (const invoice of page.value.invoices) {
                if (invoice.invoiceHash === invoiceHash && Predicate.isString(invoice.ksefNumber)) {
                  return Option.some(invoice.ksefNumber);
                }
              }

              continuationToken = Option.filter(
                Option.fromNullishOr(page.value.continuationToken),
                (token) => token !== "",
              );

              if (Option.isNone(continuationToken)) {
                return Option.none();
              }
            }

            return yield* new KsefApiError({
              reason: `Sesja ${sessionReference} w KSeF ma ponad ${String(MAX_SESSION_INVOICE_PAGES * SESSION_INVOICES_PAGE_SIZE)} faktur, więc nie da się w niej odszukać tej faktury.`,
            });
          });

        const findByNumber = (
          request: LocateInvoiceRequest,
          invoiceHash: string,
        ): Effect.Effect<Option.Option<string>, KsefAuthenticationError | KsefApiError> =>
          Effect.gen(function* () {
            const window = lookupWindow(request.issueDate, yield* DateTime.now);

            if (Option.isNone(window)) {
              return Option.none();
            }

            const baseUrl = baseUrlOf(request.credentials);
            const signIn = yield* authenticate(request.credentials);

            const page = yield* http
              .execute(
                HttpClientRequest.post(
                  `${baseUrl}/invoices/query/metadata?sortOrder=Asc&pageOffset=0&pageSize=${String(LOOKUP_PAGE_SIZE)}`,
                ).pipe(
                  HttpClientRequest.acceptJson,
                  problemDetails,
                  HttpClientRequest.bearerToken(Redacted.value(signIn.accessToken)),
                  HttpClientRequest.bodyJsonUnsafe({
                    subjectType: "Subject1",
                    dateRange: {
                      dateType: "Issue",
                      from: window.value.from,
                      to: window.value.to,
                    },
                    invoiceNumber: request.number,
                  }),
                ),
              )
              .pipe(
                Effect.flatMap(HttpClientResponse.filterStatusOk),
                Effect.flatMap(HttpClientResponse.schemaBodyJson(InvoiceLookupPageResponse)),
                Effect.timeout(Duration.seconds(20)),
                Effect.catch(apiFailure("Nie udało się wyszukać faktury w KSeF")),
              );

            return Option.map(
              Option.fromNullishOr(
                page.invoices.find((invoice) => invoice.invoiceHash === invoiceHash),
              ),
              ({ ksefNumber }) => ksefNumber,
            );
          });

        return KsefGateway.of({
          fetchSalesInvoices: (request) =>
            Effect.gen(function* () {
              const baseUrl = baseUrlOf(request.credentials);
              const { accessToken } = yield* authenticate(request.credentials);
              const collected: Array<typeof InvoiceMetadataItem.Type> = [];
              const windows = queryWindows(request.dateFrom, request.dateTo, yield* DateTime.now);

              for (const window of windows) {
                let hasMore = true;

                for (
                  let pageOffset = 0;
                  hasMore && pageOffset < MAX_METADATA_PAGES;
                  pageOffset += 1
                ) {
                  const page = yield* http
                    .execute(
                      HttpClientRequest.post(
                        `${baseUrl}/invoices/query/metadata?sortOrder=Asc&pageOffset=${String(pageOffset)}&pageSize=${String(PAGE_SIZE)}`,
                      ).pipe(
                        HttpClientRequest.acceptJson,
                        HttpClientRequest.bearerToken(Redacted.value(accessToken)),
                        HttpClientRequest.bodyJsonUnsafe({
                          subjectType: "Subject1",
                          dateRange: { dateType: "Issue", from: window.from, to: window.to },
                        }),
                      ),
                    )
                    .pipe(
                      Effect.flatMap(HttpClientResponse.filterStatusOk),
                      Effect.flatMap(
                        HttpClientResponse.schemaBodyJson(InvoiceMetadataPageResponse),
                      ),
                      Effect.timeout(Duration.seconds(20)),
                      Effect.catch(apiFailure("Nie udało się pobrać listy faktur z KSeF")),
                    );

                  if (page.isTruncated) {
                    return yield* new KsefApiError({
                      reason: `KSeF obciął wyniki dla okresu ${window.from} – ${window.to}. Zawęź zakres dat.`,
                    });
                  }

                  collected.push(...page.invoices);
                  hasMore = page.hasMore;
                }

                if (hasMore) {
                  return yield* new KsefApiError({
                    reason: `Za dużo faktur w okresie ${window.from} – ${window.to} (ponad ${String(MAX_METADATA_PAGES * PAGE_SIZE)}). Zawęź zakres dat.`,
                  });
                }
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
          submitInvoice: Effect.fn("KsefHttpGateway.submitInvoice")(function* (
            request: SubmitInvoiceRequest,
          ) {
            return yield* Effect.matchEffect(openSession(request), {
              onFailure: (error) =>
                Effect.succeed(KsefSubmitOutcome.Refused({ reason: error.reason })),
              onSuccess: (session) => Effect.tap(sendInvoice(session), () => closeSession(session)),
            });
          }),
          checkSubmission: Effect.fn("KsefHttpGateway.checkSubmission")(function* (
            request: CheckSubmissionRequest,
          ) {
            const baseUrl = baseUrlOf(request.credentials);
            const signIn = yield* authenticate(request.credentials);

            const response = yield* http
              .execute(
                HttpClientRequest.get(
                  `${baseUrl}/sessions/${encodeURIComponent(request.sessionReference)}/invoices/${encodeURIComponent(request.invoiceReference)}`,
                ).pipe(
                  HttpClientRequest.acceptJson,
                  problemDetails,
                  HttpClientRequest.bearerToken(Redacted.value(signIn.accessToken)),
                ),
              )
              .pipe(
                Effect.flatMap(HttpClientResponse.filterStatusOk),
                Effect.flatMap(HttpClientResponse.schemaBodyJson(SessionInvoiceStatusResponse)),
                Effect.timeout(Duration.seconds(15)),
                Effect.catch(apiFailure("Nie udało się odczytać statusu faktury w KSeF")),
              );

            return yield* Effect.fromResult(submissionStatusOf(response));
          }),
          locateInvoice: Effect.fn("KsefHttpGateway.locateInvoice")(function* (
            request: LocateInvoiceRequest,
          ) {
            const invoiceHash = yield* invoiceHashOf(request.xml).pipe(
              Effect.mapError((error) => new KsefApiError({ reason: error.reason })),
            );

            const held =
              request.originalSessionReference === null
                ? yield* findByNumber(request, invoiceHash)
                : yield* findInSession(
                    request.credentials,
                    request.originalSessionReference,
                    invoiceHash,
                  );

            if (Option.isNone(held)) {
              return Option.none();
            }

            return yield* Effect.fromOption(ksefNumberOf(held.value)).pipe(
              Effect.asSome,
              Effect.mapError(
                () =>
                  new KsefApiError({
                    reason: `KSeF zwrócił fakturę ${request.number} z niepoprawnym numerem KSeF.`,
                  }),
              ),
            );
          }),
        });
      }),
    ),
};
