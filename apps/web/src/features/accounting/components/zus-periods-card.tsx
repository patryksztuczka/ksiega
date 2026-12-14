import { useAtomRefresh } from "@effect/atom-react";
import { zusPeriods } from "@ksiega/client-runtime/accounting";
import { formatGroszeDecimal } from "@ksiega/domain/accounting/money";
import type { ZusPeriod, ZusRegime } from "@ksiega/domain/accounting/zus-period";
import { Badge } from "@ksiega/ui/components/badge";
import { Button } from "@ksiega/ui/components/button";
import { SettingsSection } from "@ksiega/ui/components/settings";
import { Sheet, SheetContent } from "@ksiega/ui/components/sheet";
import { Skeleton } from "@ksiega/ui/components/skeleton";
import { cn } from "@ksiega/ui/lib/utils";
import { Match, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { CalendarRangeIcon, PencilIcon } from "lucide-react";
import { useState } from "react";

import { useCachedAtomValue } from "../../../shared/data/use-cached-atom-value.ts";
import { EmptyState } from "../../../shared/feedback/empty-state.tsx";
import { Notice } from "../../../shared/feedback/notice.tsx";
import { ZusPeriodsEditor } from "../forms/zus-periods-form.tsx";
import {
  accountingFailureMessage,
  formatDatePl,
  todayIsoDate,
  zusRegimeLabel,
} from "./accounting-format.ts";
import { FailureNotice } from "./failure-notice.tsx";
import { zusTimeline } from "./zus-timeline.ts";
import type { ZusPeriodStatus, ZusTimelineSegment } from "./zus-timeline.ts";

interface RegimeTone {
  readonly segment: string;
  readonly dot: string;
}

const regimeTone = (regime: ZusRegime): RegimeTone =>
  Match.value(regime).pipe(
    Match.when("ulga_na_start", () => ({
      segment: "bg-brand-soft text-brand-soft-foreground",
      dot: "bg-brand/40",
    })),
    Match.when("preferential", () => ({
      segment: "bg-brand text-brand-foreground",
      dot: "bg-brand",
    })),
    Match.when("maly_zus_plus", () => ({
      segment: "bg-muted-foreground/25 text-foreground",
      dot: "bg-muted-foreground/60",
    })),
    Match.when("full", () => ({
      segment: "bg-primary text-primary-foreground",
      dot: "bg-primary",
    })),
    Match.exhaustive,
  );

const StatusBadge = ({ status }: { readonly status: ZusPeriodStatus }) =>
  Match.value(status).pipe(
    Match.when("current", () => <Badge tone="success">Trwa</Badge>),
    Match.when("upcoming", () => <Badge>Przyszły</Badge>),
    Match.when("ended", () => <Badge>Zakończony</Badge>),
    Match.exhaustive,
  );

const periodRange = (period: ZusPeriod): string =>
  period.endDate === null
    ? `od ${formatDatePl(period.startDate)}, bezterminowo`
    : `${formatDatePl(period.startDate)} – ${formatDatePl(period.endDate)}`;

const periodDetails = (period: ZusPeriod): string =>
  [
    period.voluntarySickness ? "z chorobowym 2,45%" : "bez chorobowego",
    ...(period.customSocialBaseGrosze === null
      ? []
      : [`podstawa ${formatGroszeDecimal(period.customSocialBaseGrosze).replace(".", ",")} zł`]),
  ].join(" · ");

const Timeline = ({
  segments,
  todayPosition,
}: {
  readonly segments: ReadonlyArray<ZusTimelineSegment>;
  readonly todayPosition: number | undefined;
}) => (
  <div aria-hidden="true" className="relative pt-5">
    <div className="flex h-11 gap-[3px] overflow-hidden rounded-2xl">
      {segments.map((segment) => (
        <div
          key={segment.period.startDate}
          style={{ flexGrow: segment.weight }}
          className={cn(
            "flex min-w-0 basis-0 items-center px-3.5 text-[13px] font-semibold",
            regimeTone(segment.period.regime).segment,
          )}
        >
          <span className="truncate">
            {zusRegimeLabel(segment.period.regime)}
            {segment.period.endDate === null ? " →" : ""}
          </span>
        </div>
      ))}
    </div>
    {todayPosition === undefined ? undefined : (
      <div
        style={{ left: `${String(todayPosition * 100)}%` }}
        className="absolute top-0 bottom-0 flex -translate-x-1/2 flex-col items-center"
      >
        <span className="text-[11px] leading-5 font-bold">dziś</span>
        <span className="w-0.5 flex-1 rounded-full bg-foreground ring-2 ring-card" />
      </div>
    )}
  </div>
);

const PeriodsOverview = ({ periods }: { readonly periods: ReadonlyArray<ZusPeriod> }) => {
  const { segments, todayPosition } = zusTimeline(periods, todayIsoDate());

  return (
    <div className="grid grid-cols-1 gap-5">
      <Timeline segments={segments} todayPosition={todayPosition} />
      <ul className="divide-y divide-border/70 border-t border-border/70">
        {segments.map(({ period, status }, index) => (
          <li
            key={period.startDate}
            aria-label={`Okres ${String(index + 1)}`}
            className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1 px-1 py-3.5 md:grid-cols-[auto_12rem_15rem_1fr_auto]"
          >
            <span
              aria-hidden="true"
              className={cn("size-2.5 rounded-full", regimeTone(period.regime).dot)}
            />
            <span className="font-semibold">{zusRegimeLabel(period.regime)}</span>
            <span className="figure col-start-2 text-sm md:col-start-auto">
              {periodRange(period)}
            </span>
            <span className="col-start-2 text-sm text-muted-foreground md:col-start-auto">
              {periodDetails(period)}
            </span>
            <span className="col-start-3 row-start-1 md:col-start-auto md:row-start-auto">
              <StatusBadge status={status} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export const ZusPeriodsCard = () => {
  const result = useCachedAtomValue(zusPeriods);
  const refresh = useAtomRefresh(zusPeriods);
  const periods = Option.getOrUndefined(AsyncResult.value(result));
  const failure = accountingFailureMessage(result);
  const [editing, setEditing] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const startEditing = () => {
    setSavedNotice(false);
    setEditing(true);
  };

  return (
    <>
      <SettingsSection
        title="Tytuły ubezpieczenia ZUS"
        description="Na jakich zasadach opłacasz składki w kolejnych okresach: ulga na start, preferencyjny ZUS, Mały ZUS Plus albo pełny ZUS."
        action={
          periods === undefined || periods.length === 0 ? undefined : (
            <Button type="button" variant="outline" size="sm" onClick={startEditing}>
              <PencilIcon aria-hidden="true" />
              Edytuj
            </Button>
          )
        }
      >
        <div className="grid grid-cols-1 gap-4 p-5 sm:p-6">
          {failure !== undefined && periods === undefined ? (
            <FailureNotice message={failure} onRetry={refresh} />
          ) : periods === undefined ? (
            <div className="grid gap-3" aria-busy="true">
              <Skeleton className="h-11" />
              <Skeleton className="h-28" />
            </div>
          ) : periods.length === 0 ? (
            <EmptyState
              icon={CalendarRangeIcon}
              title="Nie ustawiono tytułów ubezpieczenia"
              actions={
                <Button type="button" onClick={startEditing}>
                  Ustaw tytuły ubezpieczenia
                </Button>
              }
            >
              Bez nich aplikacja nie policzy składek. Wystarczy data rozpoczęcia działalności, a
              okresy ulgi na start i preferencyjnego ZUS ułożą się same.
            </EmptyState>
          ) : (
            <PeriodsOverview periods={periods} />
          )}
          {savedNotice ? (
            <Notice tone="success">Tytuły ubezpieczenia ZUS zostały zapisane.</Notice>
          ) : undefined}
        </div>
      </SettingsSection>

      <Sheet open={editing} onOpenChange={setEditing}>
        <SheetContent
          title="Tytuły ubezpieczenia ZUS"
          description="W każdym miesiącu okresu składka zdrowotna jest należna w całości, a składki społeczne za niepełny miesiąc liczone są proporcjonalnie do liczby dni."
          closeLabel="Zamknij edycję tytułów ubezpieczenia"
        >
          <ZusPeriodsEditor
            initial={periods ?? []}
            onSaved={() => {
              setEditing(false);
              setSavedNotice(true);
            }}
          />
        </SheetContent>
      </Sheet>
    </>
  );
};
