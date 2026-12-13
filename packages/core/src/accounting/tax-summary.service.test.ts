import { assert, layer } from "@effect/vitest";
import { IsoDate } from "@ksiega/domain/accounting/money";
import { ZusPeriod } from "@ksiega/domain/accounting/zus-period";
import type { ZusPeriodInput } from "@ksiega/domain/accounting/zus-period";
import { UserId } from "@ksiega/domain/identity/user";
import { Effect, Layer } from "effect";

import { RevenueEntryStore } from "./revenue-entry.store.ts";
import { TaxSummaryService } from "./tax-summary.service.ts";
import { TaxpayerProfileStore } from "./taxpayer-profile.store.ts";
import { ZusPaymentStore } from "./zus-payment.store.ts";
import { ZusPeriodStore } from "./zus-period.store.ts";

const alice = UserId.make("user-alice");

const period = (startDate: string, endDate: string | null): ZusPeriodInput => ({
  regime: "preferential",
  startDate: IsoDate.make(startDate),
  endDate: endDate === null ? null : IsoDate.make(endDate),
  voluntarySickness: false,
  customSocialBaseGrosze: null,
});

const PeriodsKeptAsGiven = Layer.mock(ZusPeriodStore)({
  replaceAll: (_ownerId, periods) => Effect.succeed(periods.map((item) => new ZusPeriod(item))),
});

const TaxSummaryWithPeriodStore = TaxSummaryService.layer.pipe(
  Layer.provide(PeriodsKeptAsGiven),
  Layer.provide(Layer.mock(TaxpayerProfileStore)({})),
  Layer.provide(Layer.mock(RevenueEntryStore)({})),
  Layer.provide(Layer.mock(ZusPaymentStore)({})),
);

layer(TaxSummaryWithPeriodStore)("TaxSummaryService.replaceZusPeriods", (it) => {
  it.effect("stores the periods ordered by start date", () =>
    Effect.gen(function* () {
      const summary = yield* TaxSummaryService;

      const stored = yield* summary.replaceZusPeriods(alice, {
        periods: [period("2025-10-01", null), period("2025-03-15", "2025-09-30")],
      });

      assert.deepStrictEqual(
        stored.map((item) => item.startDate),
        ["2025-03-15", "2025-10-01"],
      );
    }),
  );

  it.effect("refuses overlapping periods with ZusPeriodsOverlapError", () =>
    Effect.gen(function* () {
      const summary = yield* TaxSummaryService;

      const error = yield* summary
        .replaceZusPeriods(alice, {
          periods: [period("2025-01-01", null), period("2026-01-01", null)],
        })
        .pipe(Effect.flip);

      assert.strictEqual(error._tag, "ZusPeriodsOverlapError");
      assert.strictEqual(error.firstStartDate, "2025-01-01");
      assert.strictEqual(error.secondStartDate, "2026-01-01");
    }),
  );
});
