import { assert, describe, it } from "@effect/vitest";
import { IsoDate } from "@ksiega/domain/accounting/money";
import { suggestZusPeriods } from "@ksiega/domain/accounting/zus-period";
import type { ZusPeriodInput } from "@ksiega/domain/accounting/zus-period";
import { Option, Result } from "effect";

import { orderZusPeriods } from "./zus-period-rules.ts";

const period = (startDate: string, endDate: string | null): ZusPeriodInput => ({
  regime: "preferential",
  startDate: IsoDate.make(startDate),
  endDate: endDate === null ? null : IsoDate.make(endDate),
  voluntarySickness: false,
  customSocialBaseGrosze: null,
});

const spans = (periods: ReadonlyArray<ZusPeriodInput>) =>
  periods.map(({ regime, startDate, endDate }) => ({ regime, startDate, endDate }));

describe("suggestZusPeriods", () => {
  it("follows ZUS's own example for a business started on 1 May 2022", () => {
    const suggested = suggestZusPeriods(IsoDate.make("2022-05-01"), {
      ulgaNaStart: true,
      preferential: true,
    });

    assert.deepStrictEqual(spans(suggested), [
      { regime: "ulga_na_start", startDate: "2022-05-01", endDate: "2022-10-31" },
      { regime: "preferential", startDate: "2022-11-01", endDate: "2024-10-31" },
      { regime: "full", startDate: "2024-11-01", endDate: null },
    ]);
  });

  it("counts six full months after a mid-month start", () => {
    const suggested = suggestZusPeriods(IsoDate.make("2025-03-15"), {
      ulgaNaStart: true,
      preferential: false,
    });

    assert.deepStrictEqual(spans(suggested), [
      { regime: "ulga_na_start", startDate: "2025-03-15", endDate: "2025-09-30" },
      { regime: "full", startDate: "2025-10-01", endDate: null },
    ]);
  });
});

describe("orderZusPeriods", () => {
  it("orders periods that do not overlap by start date", () => {
    const result = orderZusPeriods([
      period("2025-10-01", null),
      period("2025-03-15", "2025-09-30"),
    ]);

    assert.deepStrictEqual(
      Result.getOrThrow(result).map((item) => item.startDate),
      ["2025-03-15", "2025-10-01"],
    );
  });

  it("refuses a period that starts on the day the previous one ends", () => {
    const result = orderZusPeriods([
      period("2025-01-01", "2025-06-30"),
      period("2025-06-30", "2025-12-31"),
    ]);

    const { firstStartDate, secondStartDate } = Option.getOrThrow(Result.getFailure(result));

    assert.deepStrictEqual(
      { firstStartDate, secondStartDate },
      { firstStartDate: "2025-01-01", secondStartDate: "2025-06-30" },
    );
  });

  it("treats an open-ended period as overlapping every later one", () => {
    const result = orderZusPeriods([
      period("2026-01-01", "2026-12-31"),
      period("2024-01-01", null),
      period("2025-01-01", "2025-02-28"),
    ]);

    const { firstStartDate, secondStartDate } = Option.getOrThrow(Result.getFailure(result));

    assert.deepStrictEqual(
      { firstStartDate, secondStartDate },
      { firstStartDate: "2024-01-01", secondStartDate: "2025-01-01" },
    );
  });
});
