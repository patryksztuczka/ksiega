import { useAtom, useAtomRefresh } from "@effect/atom-react";
import { recordZusPayment, taxYearSummary, zusPayments } from "@ksiega/client-runtime/accounting";
import type { ExpectedZusMonth, TaxYearSummary } from "@ksiega/domain/accounting/tax-summary";
import { Badge } from "@ksiega/ui/components/badge";
import { Button } from "@ksiega/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@ksiega/ui/components/card";
import { Sheet, SheetContent } from "@ksiega/ui/components/sheet";
import { Skeleton } from "@ksiega/ui/components/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@ksiega/ui/components/tabs";
import { Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { HeartPulseIcon, ReceiptTextIcon, ShieldCheckIcon, WalletIcon } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";

import { useCachedAtomValue } from "../../../shared/data/use-cached-atom-value.ts";
import { Notice } from "../../../shared/feedback/notice.tsx";
import { useSelectedTaxYear } from "../api/selected-tax-year.ts";
import { RecordZusPaymentForm } from "../forms/record-zus-payment-form.tsx";
import type { ZusPrefill } from "../forms/record-zus-payment-form.tsx";
import {
  accountingFailureMessage,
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
import { LabelledFigure } from "./labelled-figure.tsx";
import { IconBubble, StatCard } from "./stat-card.tsx";
import { TaxAdvancesCard } from "./tax-advances-card.tsx";
import { ZusDuesCard } from "./zus-dues-card.tsx";
import { ZusPaymentsCard } from "./zus-payments-card.tsx";
import { ZusReconciliationCard } from "./zus-reconciliation-card.tsx";

const VIEW_PARAM = "widok";

const VIEWS = ["ryczalt", "zus", "wplaty"] as const;

const DEFAULT_VIEW = "ryczalt";

const TaxesSkeleton = () => (
  <div className="grid gap-5" aria-busy="true">
    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
      <Skeleton className="h-40 rounded-3xl bg-card" />
      <Skeleton className="h-40 rounded-3xl bg-card" />
      <Skeleton className="h-40 rounded-3xl bg-card" />
      <Skeleton className="h-40 rounded-3xl bg-card" />
    </div>
    <Skeleton className="h-96 rounded-3xl bg-card" />
  </div>
);

const ZusBalanceBadge = ({ balanceGrosze }: { readonly balanceGrosze: number }) => (
  <Badge tone={balanceGrosze < 0 ? "danger" : balanceGrosze > 0 ? "success" : "neutral"}>
    Saldo {balanceGrosze === 0 ? formatPlnGrosze(0) : formatSignedPlnGrosze(balanceGrosze)}
  </Badge>
);

const HealthThresholdCard = ({ summary }: { readonly summary: TaxYearSummary }) => {
  const health = summary.healthSettlement;

  return (
    <Card>
      <CardHeader className="flex items-start gap-3">
        <IconBubble icon={HeartPulseIcon} />
        <div className="grid gap-1.5">
          <CardTitle>Składka zdrowotna i progi przychodu ({summary.year})</CardTitle>
          <CardDescription>
            Rozliczenie ryczałtu: {settlementPeriodLabel(summary.settlementPeriod)}
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          <LabelledFigure
            label="Przychód do progu (po społ.)"
            value={formatPlnGrosze(health.ytdRevenueMinusSocialGrosze)}
          />
          <LabelledFigure
            label="Aktywny próg"
            value={
              <span className="text-base tracking-tight">
                {healthBracketLabel(health.currentBracket)}
              </span>
            }
            hint={
              health.headroomToNextThresholdGrosze === null
                ? "Przekroczono 300 000 zł"
                : `Zapas: ${formatPlnGrosze(health.headroomToNextThresholdGrosze)}`
            }
          />
          <LabelledFigure
            label="Roczna należna zdrowotna"
            value={formatPlnGrosze(health.expectedAnnualHealthGrosze)}
          />
          <LabelledFigure
            label="Prognozowana dopłata roczna (próg)"
            value={formatPlnGrosze(health.projectedAnnualAdjustmentGrosze)}
            className={health.projectedAnnualAdjustmentGrosze > 0 ? "text-destructive" : undefined}
          />
        </div>
        <HealthThresholdBar revenueGrosze={health.ytdRevenueMinusSocialGrosze} />
      </CardContent>
    </Card>
  );
};

export const TaxesAndZusPage = () => {
  const { year } = useSelectedTaxYear();
  const [searchParams, setSearchParams] = useSearchParams();
  const summaryAtom = taxYearSummary(year);
  const paymentsAtom = zusPayments(year);

  const summaryResult = useCachedAtomValue(summaryAtom);
  const paymentsResult = useCachedAtomValue(paymentsAtom);
  const refresh = useAtomRefresh(summaryAtom);
  const [recorded, record] = useAtom(recordZusPayment, { mode: "promiseExit" });
  const [prefill, setPrefill] = useState<ZusPrefill | undefined>(undefined);
  const [prefillCounter, setPrefillCounter] = useState(0);
  const [paymentFormOpen, setPaymentFormOpen] = useState(false);

  const summary = Option.getOrUndefined(AsyncResult.value(summaryResult));
  const payments = Option.getOrUndefined(AsyncResult.value(paymentsResult));
  const today = todayIsoDate();
  const profilePath = `/profil?rok=${String(year)}`;

  const view =
    VIEWS.find((candidate) => candidate === searchParams.get(VIEW_PARAM)) ?? DEFAULT_VIEW;

  const setView = (next: string) => {
    const updated = new URLSearchParams(searchParams);

    if (next === DEFAULT_VIEW) {
      updated.delete(VIEW_PARAM);
    } else {
      updated.set(VIEW_PARAM, next);
    }

    setSearchParams(updated, { replace: true });
  };

  const openPaymentForm = (month: ExpectedZusMonth | undefined) => {
    setPrefill(
      month === undefined
        ? undefined
        : {
            month: month.month,
            socialGrosze: month.socialTotalGrosze,
            healthGrosze: month.healthGrosze,
            laborFundGrosze: month.laborFundGrosze,
          },
    );
    setPrefillCounter((count) => count + 1);
    setPaymentFormOpen(true);
  };

  return (
    <AccountingPage
      title="Ryczałt i ZUS"
      description="Zaliczki na ryczałt, należne składki ZUS i ich rozliczenie z wpłatami."
    >
      <FailureNotice message={accountingFailureMessage(summaryResult)} onRetry={refresh} />

      {summary === undefined ? (
        <TaxesSkeleton />
      ) : (
        <>
          {!summary.profileConfigured ? (
            <Notice
              tone="warning"
              action={
                <Button asChild size="sm">
                  <Link to={profilePath}>Skonfiguruj profil</Link>
                </Button>
              }
            >
              Brak profilu podatnika — wyliczenia używają rozliczenia miesięcznego.
            </Notice>
          ) : undefined}

          {summary.zusMonths.every((item) => item.regimes.length === 0) ? (
            <Notice
              tone="warning"
              action={
                <Button asChild size="sm">
                  <Link to={profilePath}>Tytuły ubezpieczenia ZUS</Link>
                </Button>
              }
            >
              Żaden tytuł ubezpieczenia nie obejmuje {year} r., więc należne składki ZUS wynoszą 0
              zł. Dodaj tytuły ubezpieczenia w profilu podatnika.
            </Notice>
          ) : undefined}

          {!summary.statutoryYearSupported ? (
            <Notice tone="warning">
              Brak opublikowanych stawek ustawowych ZUS dla {year} r. — użyto stawek z 2026 r. jako
              przybliżenia.
            </Notice>
          ) : undefined}

          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              icon={WalletIcon}
              label={`Przychód w ${String(year)} r.`}
              value={formatPlnGrosze(summary.totalRevenueGrosze)}
            />
            <StatCard
              icon={ReceiptTextIcon}
              label="Ryczałt należny"
              value={formatWholePln(summary.totalTaxDuePln)}
            >
              Rozliczenie: {settlementPeriodLabel(summary.settlementPeriod).toLowerCase()}
            </StatCard>
            <StatCard
              icon={ShieldCheckIcon}
              label="Składki ZUS"
              value={formatPlnGrosze(summary.zusReconciliation.paidGrosze)}
            >
              <span>z {formatPlnGrosze(summary.zusReconciliation.dueGrosze)} należnych</span>
              <ZusBalanceBadge balanceGrosze={summary.zusReconciliation.balanceGrosze} />
            </StatCard>
            <StatCard
              icon={HeartPulseIcon}
              label="Składka zdrowotna"
              value={formatPlnGrosze(summary.healthSettlement.expectedAnnualHealthGrosze)}
            >
              <span
                className={
                  summary.healthSettlement.projectedAnnualAdjustmentGrosze > 0
                    ? "font-medium text-destructive"
                    : undefined
                }
              >
                Prognozowana dopłata:{" "}
                {formatPlnGrosze(summary.healthSettlement.projectedAnnualAdjustmentGrosze)}
              </span>
            </StatCard>
          </div>

          <Tabs value={view} onValueChange={setView}>
            <TabsList>
              <TabsTrigger value="ryczalt">Zaliczki na ryczałt</TabsTrigger>
              <TabsTrigger value="zus">Składki ZUS</TabsTrigger>
              <TabsTrigger value="wplaty">
                Wpłaty ZUS
                {payments === undefined ? undefined : <Badge>{payments.length}</Badge>}
              </TabsTrigger>
            </TabsList>
            <TabsContent value="ryczalt">
              <TaxAdvancesCard summary={summary} today={today} />
            </TabsContent>
            <TabsContent value="zus">
              <HealthThresholdCard summary={summary} />
              <ZusDuesCard summary={summary} today={today} onRecordPayment={openPaymentForm} />
              <ZusReconciliationCard
                year={year}
                reconciliation={summary.zusReconciliation}
                months={summary.zusMonths}
              />
            </TabsContent>
            <TabsContent value="wplaty">
              <ZusPaymentsCard
                year={year}
                payments={payments}
                onRecordPayment={() => openPaymentForm(undefined)}
              />
            </TabsContent>
          </Tabs>
        </>
      )}

      <Sheet open={paymentFormOpen} onOpenChange={setPaymentFormOpen}>
        <SheetContent
          title="Wpłata ZUS"
          description="Tylko faktycznie zapłacone składki społeczne i 50% zdrowotnej zmniejszają podstawę ryczałtu w miesiącu lub kwartale zapłaty."
          closeLabel="Zamknij"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            document.querySelector<HTMLInputElement>("#zus-pay-date")?.focus();
          }}
        >
          <RecordZusPaymentForm
            key={`${String(year)}-${String(prefillCounter)}`}
            year={year}
            prefill={prefill}
            failure={accountingFailureMessage(recorded)}
            onRecord={async (input) => Exit.isSuccess(await record(input))}
            onDone={() => setPaymentFormOpen(false)}
          />
        </SheetContent>
      </Sheet>
    </AccountingPage>
  );
};
