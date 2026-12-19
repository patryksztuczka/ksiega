import { Effect, Option, Predicate, Schema } from "effect";
import type { Cause } from "effect";
import { Headers } from "effect/http";
import type { HttpClientError } from "effect/http";

const KsefErrorBody = Schema.Struct({
  exception: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        exceptionDetailList: Schema.optional(
          Schema.NullOr(
            Schema.Array(
              Schema.Struct({
                exceptionCode: Schema.optional(Schema.Int),
                exceptionDescription: Schema.optional(Schema.NullOr(Schema.String)),
                details: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
              }),
            ),
          ),
        ),
      }),
    ),
  ),
  detail: Schema.optional(Schema.NullOr(Schema.String)),
  reasonCode: Schema.optional(Schema.NullOr(Schema.String)),
  errors: Schema.optional(
    Schema.NullOr(
      Schema.Array(
        Schema.Struct({
          code: Schema.optional(Schema.Int),
          description: Schema.optional(Schema.NullOr(Schema.String)),
          details: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
        }),
      ),
    ),
  ),
});

type KsefErrorBody = typeof KsefErrorBody.Type;

export type KsefHttpFailure =
  | HttpClientError.HttpClientError
  | Schema.SchemaError
  | Cause.TimeoutError;

export const MISSING_PERMISSIONS_ADVICE =
  "Wygeneruj w KSeF nowy token z uprawnieniami do odczytu i do wystawiania faktur (InvoiceRead, InvoiceWrite) i zapisz go w zakładce KSeF.";

export const sentence = (text: string): string => (/[.!?]$/u.test(text) ? text : `${text}.`);

const describeError = (
  code: number | undefined,
  description: string | null | undefined,
  details: ReadonlyArray<string> | null | undefined,
): string =>
  [code === undefined ? undefined : String(code), description, ...(details ?? [])]
    .filter((part) => part !== undefined && part !== null && part !== "")
    .join(" · ");

const describeBody = (body: KsefErrorBody): ReadonlyArray<string> => {
  const errors = [
    ...(body.exception?.exceptionDetailList ?? []).map((detail) =>
      describeError(detail.exceptionCode, detail.exceptionDescription, detail.details),
    ),
    ...(body.errors ?? []).map((error) =>
      describeError(error.code, error.description, error.details),
    ),
  ];

  if (errors.length > 0) return errors;

  return body.detail === undefined || body.detail === null || body.detail === ""
    ? []
    : [body.detail];
};

const describeRetryAfter = (headers: Headers.Headers): string => {
  const seconds = Option.getOrElse(Headers.get(headers, "retry-after"), () => "");

  return /^\d+$/u.test(seconds)
    ? `KSeF ograniczył liczbę żądań. Spróbuj ponownie za ${seconds} s.`
    : "KSeF ograniczył liczbę żądań. Spróbuj ponownie później.";
};

const describeWithoutStatus = (cause: KsefHttpFailure): string => {
  if (Predicate.isTagged(cause, "TimeoutError")) {
    return "KSeF nie odpowiedział w wyznaczonym czasie.";
  }

  if (
    Predicate.isTagged(cause, "HttpClientError") &&
    Predicate.isTagged(cause.reason, "TransportError")
  ) {
    return "nie udało się połączyć z KSeF.";
  }

  return "KSeF zwrócił odpowiedź, której nie da się odczytać.";
};

export interface KsefHttpRefusal {
  readonly status: number;
  readonly reasonCode: string | null;
  readonly errorCodes: ReadonlyArray<number>;
}

const errorCodesOf = (body: KsefErrorBody): ReadonlyArray<number> =>
  [
    ...(body.exception?.exceptionDetailList ?? []).map((detail) => detail.exceptionCode),
    ...(body.errors ?? []).map((error) => error.code),
  ].filter((code) => code !== undefined);

export const httpRefusalOf = (
  cause: KsefHttpFailure,
): Effect.Effect<Option.Option<KsefHttpRefusal>> => {
  if (
    !Predicate.isTagged(cause, "HttpClientError") ||
    !Predicate.isTagged(cause.reason, "StatusCodeError")
  ) {
    return Effect.succeedNone;
  }

  const { response } = cause.reason;

  return response.json.pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(KsefErrorBody)),
    Effect.map((body): KsefHttpRefusal => ({
      status: response.status,
      reasonCode: body.reasonCode ?? null,
      errorCodes: errorCodesOf(body),
    })),
    Effect.orElseSucceed((): KsefHttpRefusal => ({
      status: response.status,
      reasonCode: null,
      errorCodes: [],
    })),
    Effect.asSome,
  );
};

export const httpStatusOf = (cause: KsefHttpFailure): Option.Option<number> =>
  Predicate.isTagged(cause, "HttpClientError") &&
  Predicate.isTagged(cause.reason, "StatusCodeError")
    ? Option.some(cause.reason.response.status)
    : Option.none();

export const describeHttpFailure = (
  prefix: string,
  cause: KsefHttpFailure,
): Effect.Effect<string> => {
  if (
    !Predicate.isTagged(cause, "HttpClientError") ||
    !Predicate.isTagged(cause.reason, "StatusCodeError")
  ) {
    return Effect.succeed(`${prefix}: ${describeWithoutStatus(cause)}`);
  }

  const response = cause.reason.response;
  const status = `${prefix} (HTTP ${String(response.status)})`;

  if (response.status === 429) {
    return Effect.succeed(`${status}: ${describeRetryAfter(response.headers)}`);
  }

  return response.json.pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(KsefErrorBody)),
    Effect.map((body) => {
      if (response.status === 403 && body.reasonCode === "missing-permissions") {
        return `${status}: token KSeF nie ma wymaganych uprawnień. ${MISSING_PERMISSIONS_ADVICE}`;
      }

      const details = describeBody(body);

      return details.length === 0 ? status : `${status}: ${details.join("; ")}`;
    }),
    Effect.orElseSucceed(() => status),
  );
};
