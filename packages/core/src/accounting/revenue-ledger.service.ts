import {
  JpkDateRangeInvalidError,
  JpkExportEmptyError,
  NbpRateUnavailableError,
  RevenueEntryNotFoundError,
  TaxpayerProfileRequiredError,
} from "@ksiega/domain/accounting/accounting.errors";
import type { JpkEwpExport, JpkEwpExportRequest } from "@ksiega/domain/accounting/jpk-ewp";
import type { CurrencyCode, IsoDate } from "@ksiega/domain/accounting/money";
import type {
  NbpRateQuote,
  NewRevenueEntry,
  RevenueEntry,
  RevenueEntryId,
  RevenueEntryPatch,
} from "@ksiega/domain/accounting/revenue-entry";
import type { TaxYear } from "@ksiega/domain/accounting/zus-payment";
import type { UserId } from "@ksiega/domain/identity/user";
import { Context, DateTime, Effect, Layer, Option } from "effect";

import { buildJpkEwpExport } from "./jpk-ewp.ts";
import { NbpRateProvider } from "./nbp-rate-provider.ts";
import { RevenueEntryStore } from "./revenue-entry.store.ts";
import { TaxpayerProfileStore } from "./taxpayer-profile.store.ts";

export interface RevenueLedgerServiceApi {
  readonly list: (ownerId: UserId, year: TaxYear) => Effect.Effect<ReadonlyArray<RevenueEntry>>;
  readonly create: (ownerId: UserId, input: NewRevenueEntry) => Effect.Effect<RevenueEntry>;
  readonly update: (
    ownerId: UserId,
    id: RevenueEntryId,
    patch: RevenueEntryPatch,
  ) => Effect.Effect<RevenueEntry, RevenueEntryNotFoundError>;
  readonly remove: (
    ownerId: UserId,
    id: RevenueEntryId,
  ) => Effect.Effect<void, RevenueEntryNotFoundError>;
  readonly lookupNbpRate: (
    currency: CurrencyCode,
    revenueDate: IsoDate,
  ) => Effect.Effect<NbpRateQuote, NbpRateUnavailableError>;
  readonly exportJpkEwp: (
    ownerId: UserId,
    request: JpkEwpExportRequest,
  ) => Effect.Effect<
    JpkEwpExport,
    TaxpayerProfileRequiredError | JpkDateRangeInvalidError | JpkExportEmptyError
  >;
}

export class RevenueLedgerService extends Context.Service<
  RevenueLedgerService,
  RevenueLedgerServiceApi
>()("ksiega/core/accounting/RevenueLedgerService", {
  make: Effect.gen(function* () {
    const entries = yield* RevenueEntryStore;
    const profiles = yield* TaxpayerProfileStore;
    const nbp = yield* NbpRateProvider;

    const list = Effect.fn("RevenueLedgerService.list")(function* (ownerId: UserId, year: TaxYear) {
      return yield* entries.listByOwnerAndYear(ownerId, year);
    });

    const create = Effect.fn("RevenueLedgerService.create")(function* (
      ownerId: UserId,
      input: NewRevenueEntry,
    ) {
      const createdAt = yield* DateTime.now;

      return yield* entries.insert({ ownerId, entry: input, createdAt });
    });

    const update = Effect.fn("RevenueLedgerService.update")(function* (
      ownerId: UserId,
      id: RevenueEntryId,
      patch: RevenueEntryPatch,
    ) {
      const updated = yield* entries.update(ownerId, id, patch);

      if (Option.isNone(updated)) {
        return yield* new RevenueEntryNotFoundError({ id });
      }

      return updated.value;
    });

    const remove = Effect.fn("RevenueLedgerService.remove")(function* (
      ownerId: UserId,
      id: RevenueEntryId,
    ) {
      const removed = yield* entries.remove(ownerId, id);

      if (!removed) {
        return yield* new RevenueEntryNotFoundError({ id });
      }
    });

    const lookupNbpRate = Effect.fn("RevenueLedgerService.lookupNbpRate")(function* (
      currency: CurrencyCode,
      revenueDate: IsoDate,
    ) {
      if (currency === "PLN") {
        return yield* new NbpRateUnavailableError({
          currency,
          revenueDate,
          reason: "Kurs NBP dotyczy wyłącznie walut obcych (nie PLN).",
        });
      }

      return yield* nbp.getPrecedingBusinessDayRate(currency, revenueDate);
    });

    const exportJpkEwp = Effect.fn("RevenueLedgerService.exportJpkEwp")(function* (
      ownerId: UserId,
      request: JpkEwpExportRequest,
    ) {
      if (request.dateFrom > request.dateTo) {
        return yield* new JpkDateRangeInvalidError({
          dateFrom: request.dateFrom,
          dateTo: request.dateTo,
        });
      }

      const profile = yield* profiles.findByOwner(ownerId);

      if (Option.isNone(profile)) {
        return yield* new TaxpayerProfileRequiredError({
          reason:
            "Uzupełnij profil podatnika (NIP, imię, nazwisko, data urodzenia, urząd skarbowy) przed eksportem JPK_EWP(4).",
        });
      }

      const rows = yield* entries.listByOwnerAndDateRange(
        ownerId,
        request.dateFrom,
        request.dateTo,
      );

      if (rows.length === 0) {
        return yield* new JpkExportEmptyError({
          dateFrom: request.dateFrom,
          dateTo: request.dateTo,
        });
      }

      const generatedAt = yield* DateTime.now;

      return buildJpkEwpExport(
        profile.value,
        rows,
        request.dateFrom,
        request.dateTo,
        request.purpose,
        generatedAt,
      );
    });

    return { list, create, update, remove, lookupNbpRate, exportJpkEwp };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
