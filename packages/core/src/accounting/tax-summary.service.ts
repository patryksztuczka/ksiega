import { ZusPaymentNotFoundError } from "@ksiega/domain/accounting/accounting.errors";
import type { ZusPeriodsOverlapError } from "@ksiega/domain/accounting/accounting.errors";
import type { TaxYearSummary } from "@ksiega/domain/accounting/tax-summary";
import type {
  NewZusPayment,
  TaxYear,
  ZusPayment,
  ZusPaymentId,
} from "@ksiega/domain/accounting/zus-payment";
import type { ReplaceZusPeriodsInput, ZusPeriod } from "@ksiega/domain/accounting/zus-period";
import type { UserId } from "@ksiega/domain/identity/user";
import { Context, DateTime, Effect, Layer, Option } from "effect";

import { RevenueEntryStore } from "./revenue-entry.store.ts";
import { computeTaxYearSummary } from "./tax-calculator.ts";
import { TaxpayerProfileStore } from "./taxpayer-profile.store.ts";
import { ZusPaymentStore } from "./zus-payment.store.ts";
import { orderZusPeriods } from "./zus-period-rules.ts";
import { ZusPeriodStore } from "./zus-period.store.ts";

export interface TaxSummaryServiceApi {
  readonly listZusPayments: (
    ownerId: UserId,
    year: TaxYear,
  ) => Effect.Effect<ReadonlyArray<ZusPayment>>;
  readonly recordZusPayment: (ownerId: UserId, input: NewZusPayment) => Effect.Effect<ZusPayment>;
  readonly removeZusPayment: (
    ownerId: UserId,
    id: ZusPaymentId,
  ) => Effect.Effect<void, ZusPaymentNotFoundError>;
  readonly listZusPeriods: (ownerId: UserId) => Effect.Effect<ReadonlyArray<ZusPeriod>>;
  readonly replaceZusPeriods: (
    ownerId: UserId,
    input: ReplaceZusPeriodsInput,
  ) => Effect.Effect<ReadonlyArray<ZusPeriod>, ZusPeriodsOverlapError>;
  readonly getTaxYearSummary: (ownerId: UserId, year: TaxYear) => Effect.Effect<TaxYearSummary>;
}

export class TaxSummaryService extends Context.Service<TaxSummaryService, TaxSummaryServiceApi>()(
  "ksiega/core/accounting/TaxSummaryService",
  {
    make: Effect.gen(function* () {
      const profiles = yield* TaxpayerProfileStore;
      const entries = yield* RevenueEntryStore;
      const zusPayments = yield* ZusPaymentStore;
      const zusPeriods = yield* ZusPeriodStore;

      const listZusPayments = Effect.fn("TaxSummaryService.listZusPayments")(function* (
        ownerId: UserId,
        year: TaxYear,
      ) {
        return yield* zusPayments.listByOwnerForTaxYear(ownerId, year);
      });

      const recordZusPayment = Effect.fn("TaxSummaryService.recordZusPayment")(function* (
        ownerId: UserId,
        input: NewZusPayment,
      ) {
        const createdAt = yield* DateTime.now;

        return yield* zusPayments.insert({ ownerId, payment: input, createdAt });
      });

      const removeZusPayment = Effect.fn("TaxSummaryService.removeZusPayment")(function* (
        ownerId: UserId,
        id: ZusPaymentId,
      ) {
        const removed = yield* zusPayments.remove(ownerId, id);

        if (!removed) {
          return yield* new ZusPaymentNotFoundError({ id });
        }
      });

      const listZusPeriods = Effect.fn("TaxSummaryService.listZusPeriods")(function* (
        ownerId: UserId,
      ) {
        return yield* zusPeriods.listByOwner(ownerId);
      });

      const replaceZusPeriods = Effect.fn("TaxSummaryService.replaceZusPeriods")(function* (
        ownerId: UserId,
        input: ReplaceZusPeriodsInput,
      ) {
        const ordered = yield* Effect.fromResult(orderZusPeriods(input.periods));

        return yield* zusPeriods.replaceAll(ownerId, ordered);
      });

      const getTaxYearSummary = Effect.fn("TaxSummaryService.getTaxYearSummary")(function* (
        ownerId: UserId,
        year: TaxYear,
      ) {
        const [profile, yearEntries, yearPayments, periods] = yield* Effect.all(
          [
            profiles.findByOwner(ownerId),
            entries.listByOwnerAndYear(ownerId, year),
            zusPayments.listByOwnerForTaxYear(ownerId, year),
            zusPeriods.listByOwner(ownerId),
          ],
          { concurrency: 4 },
        );

        return computeTaxYearSummary(
          year,
          Option.getOrNull(profile),
          yearEntries,
          yearPayments,
          periods,
        );
      });

      return {
        listZusPayments,
        recordZusPayment,
        removeZusPayment,
        listZusPeriods,
        replaceZusPeriods,
        getTaxYearSummary,
      };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
