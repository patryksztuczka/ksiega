import { useAtomRefresh } from "@effect/atom-react";
import { revenueEntries, taxpayerProfile, taxYearSummary } from "@ksiega/client-runtime/accounting";
import type { IsoDate } from "@ksiega/domain/accounting/money";
import type { TaxYearSummary } from "@ksiega/domain/accounting/tax-summary";
import { Badge } from "@ksiega/ui/components/badge";
import { Button } from "@ksiega/ui/components/button";
import { Card } from "@ksiega/ui/components/card";
import { Skeleton } from "@ksiega/ui/components/skeleton";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import {
  ArrowUpRightIcon,
  CalendarClockIcon,
  ChartColumnIcon,
  CircleCheckIcon,
  CloudDownloadIcon,
  FileCode2Icon,
  HeartPulseIcon,
  LandmarkIcon,
  PlusIcon,
  ReceiptTextIcon,
  ShieldCheckIcon,
  WalletIcon,
} from "lucide-react";
import { Link } from "react-router";

import { useCachedAtomValue } from "../../../shared/data/use-cached-atom-value.ts";
import { Notice } from "../../../shared/feedback/notice.tsx";
import { useSelectedTaxYear } from "../api/selected-tax-year.ts";
import {
  accountingFailureMessage,
  daysBetween,
  formatDatePl,
  formatPlnGrosze,
  formatSignedPlnGrosze,
  formatWholePln,
  healthBracketLabel,
  settlementPeriodLabel,
  todayIsoDate,
} from "./accounting-format.ts";
import { AccountingPage } from "./accounting-page.tsx";
import { FailureNotice } from "./failure-notice.tsx";
import { HealthThresholdBar } from "./health-threshold-bar.tsx";
import { MonthlyRevenueChart } from "./monthly-revenue-chart.tsx";
import { monthlyRevenueGrosze, openObligations } from "./obligations.ts";
import type { Obligation } from "./obligations.ts";
import { IconBubble, StatCard } from "./stat-card.tsx";

const dueLabel = (obligation: Obligation, today: IsoDate): string => {
  const days = daysBetween(today, obligation.dueDate);

  if (days < 0) return days === -1 ? "1 dzień po terminie" : `${String(-days)} dni po terminie`;

  if (days === 0) return "termin dziś";

  return days === 1 ? "termin jutro" : `za ${String(days)} dni`;
};

const DashboardSkeleton = () => (
  <div className="grid gap-5 xl:grid-cols-12" aria-busy="true">
    <div className="grid content-start gap-5 xl:col-span-7">
      <Skeleton className="h-64 rounded-3xl bg-card" />
      <Skeleton className="h-96 rounded-3xl bg-card" />
    </div>
    <div className="grid content-start gap-5 sm:grid-cols-2 xl:col-span-5">
      <Skeleton className="h-40 rounded-3xl bg-card" />
      <Skeleton className="h-40 rounded-3xl bg-card" />
      <Skeleton className="h-64 rounded-3xl bg-card sm:col-span-2" />
    </div>
  </div>
);

const NextPaymentCard = ({
  next,
  today,
  taxesPath,
}: {
  readonly next: Obligation | undefined;
  readonly today: IsoDate;
  readonly taxesPath: string;
}) => (
  <section className="flex flex-col justify-between gap-6 rounded-3xl bg-linear-to-br from-[#ff8f45] via-brand to-[#d2470c] p-6 text-white shadow-card">
    <div className="flex items-center justify-between gap-3">
      <span className="text-[15px] font-medium">
        {next?.overdue === true ? "Zaległa płatność" : "Najbliższa płatność"}
      </span>
      <Link
        to={taxesPath}
        aria-label="Przejdź do rozliczeń"
        className="inline-flex size-9 items-center justify-center rounded-full bg-white/20 transition-colors outline-none hover:bg-white/30 focus-visible:ring-[3px] focus-visible:ring-white/60"
      >
        <ArrowUpRightIcon aria-hidden="true" className="size-4" />
      </Link>
    </div>
    {next === undefined ? (
      <div className="grid gap-1">
        <div className="text-[22px] leading-tight font-semibold">Wszystko opłacone</div>
        <div className="text-sm text-white/85">Brak otwartych płatności w tym roku.</div>
      </div>
    ) : (
      <div className="grid gap-1.5">
        <div className="text-sm text-white/85">{next.label}</div>
        <div className="figure text-[30px] leading-none font-semibold">
          {formatPlnGrosze(next.amountGrosze)}
        </div>
        <div className="text-sm text-white/85">
          do {formatDatePl(next.dueDate)} · {dueLabel(next, today)}
        </div>
      </div>
    )}
  </section>
);

const ObligationList = ({
  obligations,
  today,
  taxesPath,
}: {
  readonly obligations: ReadonlyArray<Obligation>;
  readonly today: IsoDate;
  readonly taxesPath: string;
}) => (
  <section className="grid content-start gap-4 rounded-3xl bg-inverse p-6 text-inverse-foreground shadow-card sm:col-span-2">
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <IconBubble icon={CalendarClockIcon} className="bg-inverse-foreground text-inverse" />
        <h3 className="text-[17px] font-semibold tracking-tight">Terminy płatności</h3>
      </div>
      <Button asChild size="sm" className="bg-inverse-foreground text-inverse hover:bg-white/85">
        <Link to={taxesPath}>Rozliczenia</Link>
      </Button>
    </div>
    {obligations.length === 0 ? (
      <div className="flex items-center gap-3 rounded-2xl bg-inverse-muted px-4 py-4 text-sm">
        <CircleCheckIcon aria-hidden="true" className="size-5 text-success" />
        Brak otwartych płatności. Składki ZUS i zaliczki są rozliczone.
      </div>
    ) : (
      <ul className="grid gap-2">
        {obligations.slice(0, 5).map((obligation) => (
          <li
            key={obligation.key}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-inverse-muted px-4 py-3.5"
          >
            <div className="flex min-w-0 flex-1 basis-40 items-center gap-3">
              {obligation.kind === "tax" ? (
                <LandmarkIcon aria-hidden="true" className="size-[18px] shrink-0 opacity-80" />
              ) : (
                <ShieldCheckIcon aria-hidden="true" className="size-[18px] shrink-0 opacity-80" />
              )}
              <div className="min-w-0">
                <div className="truncate text-[15px] font-medium">{obligation.label}</div>
                <div className="text-xs text-inverse-muted-foreground">
                  do {formatDatePl(obligation.dueDate)}
                </div>
              </div>
            </div>
            <div className="figure text-[15px] font-semibold">
              {formatPlnGrosze(obligation.amountGrosze)}
            </div>
            <Badge tone={obligation.overdue ? "danger" : "brand"}>
              {dueLabel(obligation, today)}
            </Badge>
          </li>
        ))}
      </ul>
    )}
    {obligations.length > 5 ? (
      <p className="text-xs text-inverse-muted-foreground">
        oraz {obligations.length - 5} kolejnych w zakładce Ryczałt i ZUS
      </p>
    ) : undefined}
  </section>
);

const ZusBalanceBadge = ({ summary }: { readonly summary: TaxYearSummary }) => {
  const balance = summary.zusReconciliation.balanceGrosze;

  if (balance < 0) return <Badge tone="danger">Saldo {formatSignedPlnGrosze(balance)}</Badge>;

  if (balance > 0) return <Badge tone="success">Saldo {formatSignedPlnGrosze(balance)}</Badge>;

  return <Badge>Saldo 0,00 zł</Badge>;
};

export const DashboardPage = () => {
  const { year } = useSelectedTaxYear();
  const summaryAtom = taxYearSummary(year);

  const summaryResult = useCachedAtomValue(summaryAtom);
  const entriesResult = useCachedAtomValue(revenueEntries(year));
  const profileResult = useCachedAtomValue(taxpayerProfile);
  const refresh = useAtomRefresh(summaryAtom);

  const summary = Option.getOrUndefined(AsyncResult.value(summaryResult));
  const entries = Option.getOrUndefined(AsyncResult.value(entriesResult)) ?? [];
  const profile = Option.getOrUndefined(AsyncResult.value(profileResult));

  const today = todayIsoDate();
  const yearQuery = `?rok=${String(year)}`;
  const taxesPath = `/podatki${yearQuery}`;
  const months = monthlyRevenueGrosze(entries);
  const isCurrentYear = Number(today.slice(0, 4)) === year;
  const elapsedMonths = isCurrentYear ? Number(today.slice(5, 7)) : 12;

  const highlightedMonth = isCurrentYear ? elapsedMonths : months.indexOf(Math.max(...months)) + 1;

  return (
    <AccountingPage
      title="Pulpit"
      description="Przychód, podatek i składki w wybranym roku oraz płatności, które są przed Tobą."
    >
      {profile === null ? (
        <Notice
          tone="warning"
          action={
            <Button asChild size="sm">
              <Link to={`/profil${yearQuery}`}>Uzupełnij profil</Link>
            </Button>
          }
        >
          Uzupełnij profil podatnika (NIP, urząd skarbowy, tytuły ubezpieczenia ZUS), aby
          wyliczenia, eksport JPK_EWP(4) i import z KSeF działały poprawnie.
        </Notice>
      ) : undefined}

      <FailureNotice message={accountingFailureMessage(summaryResult)} onRetry={refresh} />

      {summary === undefined ? (
        <DashboardSkeleton />
      ) : (
        <div className="grid gap-5 xl:grid-cols-12">
          <div className="flex flex-col gap-5 xl:col-span-7">
            <Card className="gap-6 px-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <IconBubble icon={WalletIcon} />
                  <span className="text-[17px] font-medium">Przychód w {year} r.</span>
                </div>
                <Badge>
                  Ryczałt: {settlementPeriodLabel(summary.settlementPeriod).toLowerCase()}
                </Badge>
              </div>
              <div className="grid gap-3">
                <div className="figure text-[40px] leading-none font-semibold sm:text-[56px]">
                  {formatPlnGrosze(summary.totalRevenueGrosze)}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
                  <Badge tone="brand">
                    <ReceiptTextIcon aria-hidden="true" />
                    {entries.length} {entries.length === 1 ? "wpis" : "wpisów"}
                  </Badge>
                  <span>
                    średnio{" "}
                    {formatPlnGrosze(Math.round(summary.totalRevenueGrosze / elapsedMonths))}{" "}
                    miesięcznie
                  </span>
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <Button asChild size="lg">
                  <Link to={`/ewidencja${yearQuery}&nowy=1`}>
                    <PlusIcon aria-hidden="true" />
                    Dodaj wpis
                  </Link>
                </Button>
                <Button asChild size="lg" variant="secondary">
                  <Link to={`/faktury/import${yearQuery}`}>
                    <CloudDownloadIcon aria-hidden="true" />
                    Import z KSeF
                  </Link>
                </Button>
                <Button asChild size="lg" variant="secondary">
                  <Link to={`/jpk${yearQuery}`}>
                    <FileCode2Icon aria-hidden="true" />
                    Eksport JPK
                  </Link>
                </Button>
              </div>
            </Card>

            <Card className="flex-1 gap-6 px-6">
              <div className="flex items-center gap-3">
                <IconBubble icon={ChartColumnIcon} />
                <div>
                  <h3 className="text-[17px] font-medium">Przychód miesięcznie</h3>
                  <p className="text-[13px] text-muted-foreground">
                    Według daty uzyskania przychodu, {year} r.
                  </p>
                </div>
              </div>
              <MonthlyRevenueChart months={months} highlightedMonth={highlightedMonth} />
            </Card>
          </div>

          <div className="grid content-start gap-5 sm:grid-cols-2 xl:col-span-5">
            <StatCard
              icon={ReceiptTextIcon}
              label="Ryczałt należny"
              value={formatWholePln(summary.totalTaxDuePln)}
            >
              {summary.totalRevenueGrosze > 0 ? (
                <span>
                  {((summary.totalTaxDuePln * 10_000) / summary.totalRevenueGrosze)
                    .toFixed(1)
                    .replace(".", ",")}
                  % przychodu
                </span>
              ) : (
                <span>Brak przychodu w tym roku</span>
              )}
            </StatCard>
            <StatCard
              icon={ShieldCheckIcon}
              label="ZUS zapłacony"
              value={formatPlnGrosze(summary.zusReconciliation.paidGrosze)}
            >
              <ZusBalanceBadge summary={summary} />
            </StatCard>
            <Card className="gap-4 px-6">
              <div className="flex items-center gap-3">
                <IconBubble icon={HeartPulseIcon} />
                <span className="text-[15px] leading-tight font-medium">Składka zdrowotna</span>
              </div>
              <div className="grid gap-1">
                <div className="text-[15px] font-semibold">
                  {healthBracketLabel(summary.healthSettlement.currentBracket)}
                </div>
                <div className="text-[13px] text-muted-foreground">
                  {summary.healthSettlement.headroomToNextThresholdGrosze === null
                    ? "Najwyższy próg składki"
                    : `Zapas do progu: ${formatPlnGrosze(summary.healthSettlement.headroomToNextThresholdGrosze)}`}
                </div>
              </div>
              <HealthThresholdBar
                revenueGrosze={summary.healthSettlement.ytdRevenueMinusSocialGrosze}
              />
            </Card>
            <NextPaymentCard
              next={openObligations(summary, today)[0]}
              today={today}
              taxesPath={taxesPath}
            />
            <ObligationList
              obligations={openObligations(summary, today)}
              today={today}
              taxesPath={taxesPath}
            />
          </div>
        </div>
      )}
    </AccountingPage>
  );
};
