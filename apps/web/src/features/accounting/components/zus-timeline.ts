import type { IsoDate } from "@ksiega/domain/accounting/money";
import type { ZusPeriod } from "@ksiega/domain/accounting/zus-period";

import { daysBetween } from "./accounting-format.ts";

export type ZusPeriodStatus = "ended" | "current" | "upcoming";

export interface ZusTimelineSegment {
  readonly period: ZusPeriod;
  readonly status: ZusPeriodStatus;
  readonly weight: number;
}

export interface ZusTimeline {
  readonly segments: ReadonlyArray<ZusTimelineSegment>;
  readonly todayPosition: number | undefined;
}

const OPEN_ENDED_DAYS = 365;

const SHORTEST_SEGMENT_DAYS = 150;

export const zusPeriodStatus = (period: ZusPeriod, today: IsoDate): ZusPeriodStatus => {
  if (period.endDate !== null && period.endDate < today) return "ended";

  return period.startDate > today ? "upcoming" : "current";
};

const elapsedShare = (period: ZusPeriod, today: IsoDate): number => {
  const elapsed = daysBetween(period.startDate, today);

  return period.endDate === null
    ? elapsed / (elapsed + OPEN_ENDED_DAYS)
    : elapsed / (daysBetween(period.startDate, period.endDate) + 1);
};

export const zusTimeline = (periods: ReadonlyArray<ZusPeriod>, today: IsoDate): ZusTimeline => {
  const segments = periods
    .toSorted((first, second) => first.startDate.localeCompare(second.startDate))
    .map((period) => ({
      period,
      status: zusPeriodStatus(period, today),
      weight: Math.max(
        SHORTEST_SEGMENT_DAYS,
        period.endDate === null
          ? OPEN_ENDED_DAYS
          : daysBetween(period.startDate, period.endDate) + 1,
      ),
    }));

  const total = segments.reduce((sum, segment) => sum + segment.weight, 0);
  const currentIndex = segments.findIndex((segment) => segment.status === "current");
  const current = segments[currentIndex];

  if (current === undefined) return { segments, todayPosition: undefined };

  const before = segments.slice(0, currentIndex).reduce((sum, segment) => sum + segment.weight, 0);

  return {
    segments,
    todayPosition: (before + elapsedShare(current.period, today) * current.weight) / total,
  };
};
