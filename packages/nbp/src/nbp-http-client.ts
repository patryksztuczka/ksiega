import { NbpRateProvider } from "@ksiega/core/accounting";
import { NbpRateUnavailableError } from "@ksiega/domain/accounting/accounting.errors";
import { ExchangeRateScaled, IsoDate } from "@ksiega/domain/accounting/money";
import { NbpRateQuote } from "@ksiega/domain/accounting/revenue-entry";
import { DateTime, Duration, Effect, Layer, Predicate, Schedule, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

const DEFAULT_NBP_BASE_URL = "https://api.nbp.pl";

const LOOKBACK_DAYS = 14;

const NbpTableResponse = Schema.Struct({
  rates: Schema.Array(
    Schema.Struct({
      no: Schema.String,
      effectiveDate: IsoDate,
      mid: Schema.Finite,
    }),
  ),
});

const shiftIsoDateDays = (isoDate: IsoDate, deltaDays: number): string => {
  const base = DateTime.makeUnsafe(`${isoDate}T00:00:00Z`);

  const shifted =
    deltaDays >= 0
      ? DateTime.add(base, { days: deltaDays })
      : DateTime.subtract(base, { days: -deltaDays });

  return DateTime.formatIsoDateUtc(shifted);
};

export interface NbpHttpClientOptions {
  readonly baseUrl?: string;
}

export const NbpHttpClient = {
  layer: (options: NbpHttpClientOptions = {}) =>
    Layer.effect(
      NbpRateProvider,
      Effect.gen(function* () {
        const http = yield* HttpClient.HttpClient;
        const baseUrl = (options.baseUrl ?? DEFAULT_NBP_BASE_URL).replace(/\/$/u, "");

        return NbpRateProvider.of({
          getPrecedingBusinessDayRate: (currency, revenueDate) => {
            const endDate = shiftIsoDateDays(revenueDate, -1);
            const startDate = shiftIsoDateDays(revenueDate, -LOOKBACK_DAYS);
            const url = `${baseUrl}/api/exchangerates/rates/a/${currency.toLowerCase()}/${startDate}/${endDate}/?format=json`;

            const fetchOnce = http
              .execute(HttpClientRequest.get(url).pipe(HttpClientRequest.acceptJson))
              .pipe(
                Effect.flatMap(HttpClientResponse.filterStatusOk),
                Effect.flatMap(HttpClientResponse.schemaBodyJson(NbpTableResponse)),
                Effect.timeout(Duration.seconds(10)),
                Effect.mapError((cause) => {
                  const status =
                    Predicate.isTagged(cause, "HttpClientError") &&
                    Predicate.isTagged(cause.reason, "StatusCodeError")
                      ? cause.reason.response.status
                      : undefined;

                  return {
                    transient: status === undefined || status >= 500,
                    reason:
                      status !== undefined
                        ? `NBP API zwróciło HTTP ${String(status)}`
                        : `Nie udało się pobrać kursu NBP: ${String(cause)}`,
                  };
                }),
              );

            return fetchOnce.pipe(
              Effect.retry({
                schedule: Schedule.exponential(Duration.millis(200)),
                times: 2,
                while: (error) => error.transient,
              }),
              Effect.mapError(
                (error) =>
                  new NbpRateUnavailableError({
                    currency,
                    revenueDate,
                    reason: error.reason,
                  }),
              ),
              Effect.flatMap((response) => {
                const latest = response.rates[response.rates.length - 1];

                if (latest === undefined || latest.mid <= 0) {
                  return Effect.fail(
                    new NbpRateUnavailableError({
                      currency,
                      revenueDate,
                      reason:
                        "NBP nie zwróciło żadnej tabeli A w oknie poprzedzającym datę przychodu.",
                    }),
                  );
                }

                return Effect.succeed(
                  new NbpRateQuote({
                    currency,
                    exchangeRateScaled: ExchangeRateScaled.make(Math.round(latest.mid * 10_000)),
                    tableNumber: latest.no,
                    effectiveDate: latest.effectiveDate,
                  }),
                );
              }),
            );
          },
        });
      }),
    ),
};
