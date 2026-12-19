import {
  JpkDateRangeInvalidError,
  KsefApiError,
  KsefAuthenticationError,
  KsefNotConfiguredError,
  TaxpayerProfileRequiredError,
} from "@ksiega/domain/accounting/accounting.errors";
import { KsefConnectionStatus, KsefStagedInvoice } from "@ksiega/domain/accounting/ksef";
import type {
  FetchKsefInvoicesInput,
  ImportKsefInvoicesInput,
  KsefConnectionOverview,
  KsefImportResult,
  SaveKsefConnectionInput,
} from "@ksiega/domain/accounting/ksef";
import { Grosze } from "@ksiega/domain/accounting/money";
import type { KsefNumber, NbpRateQuote } from "@ksiega/domain/accounting/revenue-entry";
import type { UserId } from "@ksiega/domain/identity/user";
import { Context, DateTime, Effect, Layer, Option, Redacted } from "effect";

import { KsefConnectionStore } from "./ksef-connection.store.ts";
import { KsefGateway } from "./ksef-gateway.ts";
import { NbpRateProvider } from "./nbp-rate-provider.ts";
import { RevenueEntryStore } from "./revenue-entry.store.ts";
import { SecretCipher } from "./secret-cipher.ts";
import { convertForeignMinorToPlnGrosze } from "./tax-calculator.ts";
import { TaxpayerProfileStore } from "./taxpayer-profile.store.ts";

const NBP_LOOKUP_CONCURRENCY = 4;

export interface KsefImportServiceApi {
  readonly getConnection: (ownerId: UserId) => Effect.Effect<KsefConnectionOverview>;
  readonly saveConnection: (
    ownerId: UserId,
    input: SaveKsefConnectionInput,
  ) => Effect.Effect<KsefConnectionStatus, KsefNotConfiguredError>;
  readonly removeConnection: (ownerId: UserId) => Effect.Effect<void>;
  readonly fetchInvoices: (
    ownerId: UserId,
    input: FetchKsefInvoicesInput,
  ) => Effect.Effect<
    ReadonlyArray<KsefStagedInvoice>,
    | TaxpayerProfileRequiredError
    | JpkDateRangeInvalidError
    | KsefNotConfiguredError
    | KsefAuthenticationError
    | KsefApiError
  >;
  readonly importInvoices: (
    ownerId: UserId,
    input: ImportKsefInvoicesInput,
  ) => Effect.Effect<KsefImportResult>;
}

export class KsefImportService extends Context.Service<KsefImportService, KsefImportServiceApi>()(
  "ksiega/core/accounting/KsefImportService",
  {
    make: Effect.gen(function* () {
      const connections = yield* KsefConnectionStore;
      const profiles = yield* TaxpayerProfileStore;
      const entries = yield* RevenueEntryStore;
      const cipher = yield* SecretCipher;
      const ksef = yield* KsefGateway;
      const nbp = yield* NbpRateProvider;

      const getConnection = Effect.fn("KsefImportService.getConnection")(function* (
        ownerId: UserId,
      ) {
        const stored = yield* connections.findByOwner(ownerId);

        return {
          connection: Option.isSome(stored)
            ? new KsefConnectionStatus({
                environment: stored.value.environment,
                tokenHint: stored.value.tokenHint,
                updatedAt: stored.value.updatedAt,
              })
            : null,
          encryptionConfigured: cipher.isConfigured,
        };
      });

      const saveConnection = Effect.fn("KsefImportService.saveConnection")(function* (
        ownerId: UserId,
        input: SaveKsefConnectionInput,
      ) {
        const encrypted = yield* cipher.encrypt(Redacted.make(input.token));
        const updatedAt = yield* DateTime.now;
        const tokenHint = input.token.slice(-4);

        const saved = yield* connections.upsert({
          ownerId,
          environment: input.environment,
          encryptedToken: encrypted.ciphertext,
          tokenIv: encrypted.iv,
          tokenHint,
          updatedAt,
        });

        return new KsefConnectionStatus({
          environment: saved.environment,
          tokenHint: saved.tokenHint,
          updatedAt: saved.updatedAt,
        });
      });

      const removeConnection = Effect.fn("KsefImportService.removeConnection")(function* (
        ownerId: UserId,
      ) {
        yield* connections.remove(ownerId);
      });

      const fetchInvoices = Effect.fn("KsefImportService.fetchInvoices")(function* (
        ownerId: UserId,
        input: FetchKsefInvoicesInput,
      ) {
        if (input.dateFrom > input.dateTo) {
          return yield* new JpkDateRangeInvalidError({
            dateFrom: input.dateFrom,
            dateTo: input.dateTo,
          });
        }

        const [profile, connection] = yield* Effect.all(
          [profiles.findByOwner(ownerId), connections.findByOwner(ownerId)],
          { concurrency: 2 },
        );

        if (Option.isNone(profile)) {
          return yield* new TaxpayerProfileRequiredError({
            reason: "Uzupełnij profil podatnika (NIP i status VAT) przed pobraniem faktur z KSeF.",
          });
        }

        if (Option.isNone(connection)) {
          return yield* new KsefNotConfiguredError({
            reason: "Brak zapisanego tokena KSeF 2.0. Skonfiguruj połączenie w zakładce KSeF.",
          });
        }

        const token = yield* cipher.decrypt({
          ciphertext: connection.value.encryptedToken,
          iv: connection.value.tokenIv,
        });

        const remoteInvoices = yield* ksef.fetchSalesInvoices({
          credentials: {
            environment: connection.value.environment,
            nip: profile.value.nip,
            token,
          },
          dateFrom: input.dateFrom,
          dateTo: input.dateTo,
        });

        const existingKsefNumbers =
          remoteInvoices.length === 0
            ? new Set<KsefNumber>()
            : yield* entries.listExistingKsefNumbers(
                ownerId,
                remoteInvoices.map((invoice) => invoice.ksefNumber),
              );

        const uniqueForeignKeys = new Map<
          string,
          {
            readonly currency: KsefStagedInvoice["currency"];
            readonly revenueDate: KsefStagedInvoice["revenueDate"];
          }
        >();

        for (const invoice of remoteInvoices) {
          if (invoice.currency !== "PLN") {
            uniqueForeignKeys.set(`${invoice.currency}:${invoice.revenueDate}`, {
              currency: invoice.currency,
              revenueDate: invoice.revenueDate,
            });
          }
        }

        const resolvedRates = new Map<string, NbpRateQuote>();

        yield* Effect.forEach(
          [...uniqueForeignKeys.entries()],
          ([key, lookup]) =>
            nbp.getPrecedingBusinessDayRate(lookup.currency, lookup.revenueDate).pipe(
              Effect.tap((quote) =>
                Effect.sync(() => {
                  resolvedRates.set(key, quote);
                }),
              ),
              Effect.catchTag("NbpRateUnavailableError", () => Effect.void),
            ),
          { concurrency: NBP_LOOKUP_CONCURRENCY },
        );

        return remoteInvoices.map((invoice) => {
          const baseMinor = profile.value.isVatPayer ? invoice.netMinor : invoice.grossMinor;

          if (invoice.currency === "PLN") {
            return new KsefStagedInvoice({
              ...invoice,
              suggestedAmountPlnGrosze: baseMinor,
              exchangeRateScaled: null,
              exchangeRateTable: null,
              exchangeRateDate: null,
              alreadyBooked: existingKsefNumbers.has(invoice.ksefNumber),
            });
          }

          const quote = resolvedRates.get(`${invoice.currency}:${invoice.revenueDate}`);

          return new KsefStagedInvoice({
            ...invoice,
            suggestedAmountPlnGrosze:
              quote === undefined
                ? Grosze.make(0)
                : convertForeignMinorToPlnGrosze(baseMinor, quote.exchangeRateScaled),
            exchangeRateScaled: quote?.exchangeRateScaled ?? null,
            exchangeRateTable: quote?.tableNumber ?? null,
            exchangeRateDate: quote?.effectiveDate ?? null,
            alreadyBooked: existingKsefNumbers.has(invoice.ksefNumber),
          });
        });
      });

      const importInvoices = Effect.fn("KsefImportService.importInvoices")(function* (
        ownerId: UserId,
        input: ImportKsefInvoicesInput,
      ) {
        const existing = yield* entries.listExistingKsefNumbers(
          ownerId,
          input.items.map((item) => item.ksefNumber),
        );

        const createdAt = yield* DateTime.now;
        const skippedKsefNumbers: Array<KsefNumber> = [];
        const seenInBatch = new Set<KsefNumber>();

        const toInsert: Array<{
          readonly ownerId: UserId;
          readonly entry: Parameters<typeof entries.insert>[0]["entry"];
          readonly createdAt: DateTime.Utc;
        }> = [];

        for (const item of input.items) {
          if (existing.has(item.ksefNumber) || seenInBatch.has(item.ksefNumber)) {
            skippedKsefNumbers.push(item.ksefNumber);
            continue;
          }

          seenInBatch.add(item.ksefNumber);

          for (const allocation of item.allocations) {
            toInsert.push({
              ownerId,
              createdAt,
              entry: {
                entryDate: item.entryDate,
                revenueDate: item.revenueDate,
                documentNumber: item.documentNumber,
                ksefNumber: item.ksefNumber,
                counterpartyCountryCode: item.counterpartyCountryCode,
                counterpartyTaxId: item.counterpartyTaxId,
                amountGrosze: allocation.amountGrosze,
                lumpSumRate: allocation.lumpSumRate,
                notes: allocation.notes,
                foreignCurrency: item.foreignCurrency,
              },
            });
          }
        }

        const created = toInsert.length === 0 ? [] : yield* entries.insertMany(toInsert);

        return { created, skippedKsefNumbers };
      });

      return {
        getConnection,
        saveConnection,
        removeConnection,
        fetchInvoices,
        importInvoices,
      };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
