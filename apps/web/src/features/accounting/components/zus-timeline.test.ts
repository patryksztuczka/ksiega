import { IsoDate } from "@ksiega/domain/accounting/money";
import { ZusPeriod } from "@ksiega/domain/accounting/zus-period";
import type { ZusRegime } from "@ksiega/domain/accounting/zus-period";
import { describe, expect, it } from "vite-plus/test";

import { zusPeriodStatus, zusTimeline } from "./zus-timeline.ts";

const period = (regime: ZusRegime, startDate: string, endDate: string | null) =>
  new ZusPeriod({
    regime,
    startDate: IsoDate.make(startDate),
    endDate: endDate === null ? null : IsoDate.make(endDate),
    voluntarySickness: false,
    customSocialBaseGrosze: null,
  });

const relief = period("ulga_na_start", "2026-04-21", "2026-10-31");

const preferential = period("preferential", "2026-11-01", "2028-10-31");

const full = period("full", "2028-11-01", null);

describe("zusPeriodStatus", () => {
  it("tells an ended, a current and an upcoming period apart on their boundary days", () => {
    expect(zusPeriodStatus(relief, IsoDate.make("2026-10-31"))).toBe("current");
    expect(zusPeriodStatus(relief, IsoDate.make("2026-11-01"))).toBe("ended");
    expect(zusPeriodStatus(preferential, IsoDate.make("2026-10-31"))).toBe("upcoming");
    expect(zusPeriodStatus(full, IsoDate.make("2040-01-01"))).toBe("current");
  });
});

describe("zusTimeline", () => {
  it("orders the periods by start date and places today inside the current one", () => {
    const timeline = zusTimeline([full, relief, preferential], IsoDate.make("2026-12-14"));

    expect(timeline.segments.map((segment) => segment.period.regime)).toEqual([
      "ulga_na_start",
      "preferential",
      "full",
    ]);
    expect(timeline.segments.map((segment) => segment.status)).toEqual([
      "ended",
      "current",
      "upcoming",
    ]);

    const [first, second, third] = timeline.segments.map((segment) => segment.weight);
    const total = first! + second! + third!;

    expect(timeline.todayPosition).toBeGreaterThan(first! / total);
    expect(timeline.todayPosition).toBeLessThan((first! + second!) / total);
  });

  it("keeps today short of the end of an open-ended period", () => {
    const timeline = zusTimeline([full], IsoDate.make("2040-01-01"));

    expect(timeline.todayPosition).toBeGreaterThan(0.5);
    expect(timeline.todayPosition).toBeLessThan(1);
  });

  it("has no today marker before the first period or in a gap", () => {
    expect(zusTimeline([relief], IsoDate.make("2026-01-01")).todayPosition).toBeUndefined();
    expect(zusTimeline([relief], IsoDate.make("2027-01-01")).todayPosition).toBeUndefined();
  });
});
