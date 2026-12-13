import { useAtom, useAtomRefresh, useAtomValue } from "@effect/atom-react";
import {
  recordZusPayment,
  removeZusPayment,
  taxYearSummary,
  zusPayments,
} from "@ksiega/client-runtime/accounting";
import type { ZusPayment } from "@ksiega/domain/accounting/zus-payment";
import { Button } from "@ksiega/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@ksiega/ui/components/card";
import { Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { Link } from "react-router";

import { m } from "../../../paraglide/messages.js";
import { useSelectedTaxYear } from "../api/selected-tax-year.ts";
import { RecordZusPaymentForm } from "../forms/record-zus-payment-form.tsx";
import type { ZusPrefill } from "../forms/record-zus-payment-form.tsx";
import {
  accountingFailureMessage,
  balanceTone,
  formatLumpSumRate,
  formatPlnGrosze,
  formatSignedPlnGrosze,
  formatWholePln,
  healthBracketLabel,
  monthBalanceGrosze,
  monthNamePl,
  settlementPeriodLabel,
  zusRegimeLabel,
} from "./accounting-format.ts";
import { ZusReconciliationCard } from "./zus-reconciliation-card.tsx";

const ZusPaymentRow = ({ payment }: { readonly payment: ZusPayment }) => {
  const [removed, remove] = useAtom(removeZusPayment(payment.id), { mode: "promiseExit" });

  return (
    <tr className="border-t">
      <td className="px-2 py-2 font-mono text-xs">{payment.paymentDate}</td>
      <td className="px-2 py-2 text-xs">
        {monthNamePl(payment.contributionMonth)} {payment.contributionYear}
      </td>
      <td className="px-2 py-2 text-right font-mono text-xs tabular-nums">
        {formatPlnGrosze(payment.socialGrosze)}
      </td>
      <td className="px-2 py-2 text-right font-mono text-xs tabular-nums">
        {formatPlnGrosze(payment.healthGrosze)}
      </td>
      <td className="px-2 py-2 text-right font-mono text-xs tabular-nums text-muted-foreground">
        {formatPlnGrosze(payment.laborFundGrosze)}
      </td>
      <td className="px-2 py-2 text-xs text-muted-foreground">{payment.notes ?? "—"}</td>
      <td className="px-2 py-2 text-right">
        <Button variant="ghost" size="sm" disabled={removed.waiting} onClick={() => void remove()}>
          Usuń
        </Button>
      </td>
    </tr>
  );
};

export const TaxesAndZusPage = () => {
  const { year } = useSelectedTaxYear();
  const summaryAtom = taxYearSummary(year);
  const paymentsAtom = zusPayments(year);

  const summaryResult = useAtomValue(summaryAtom);
  const paymentsResult = useAtomValue(paymentsAtom);
  const refresh = useAtomRefresh(summaryAtom);
  const [recorded, record] = useAtom(recordZusPayment, { mode: "promiseExit" });
  const [prefill, setPrefill] = useState<ZusPrefill | undefined>(undefined);
  const [prefillCounter, setPrefillCounter] = useState(0);

  const summary = Option.getOrUndefined(AsyncResult.value(summaryResult));
  const payments = Option.getOrUndefined(AsyncResult.value(paymentsResult));
  const summaryFailure = accountingFailureMessage(summaryResult);
  const recordFailure = accountingFailureMessage(recorded);

  const healthProgressPercent =
    summary === undefined
      ? 0
      : Math.min(
          100,
          Math.round((summary.healthSettlement.ytdRevenueMinusSocialGrosze / 30_000_000) * 100),
        );

  return (
    <div className="grid gap-6">
      {summaryFailure === undefined ? undefined : (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm"
        >
          <span className="text-destructive">{summaryFailure}</span>
          <Button variant="outline" size="sm" onClick={refresh}>
            {m.accounting_retry()}
          </Button>
        </div>
      )}

      {summary === undefined ? (
        <p className="text-sm text-muted-foreground">Wyliczanie podsumowania podatkowego i ZUS…</p>
      ) : (
        <>
          {!summary.profileConfigured ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
              <span>Brak profilu podatnika — wyliczenia używają rozliczenia miesięcznego.</span>
              <Button asChild size="sm" variant="outline">
                <Link to={`/profil?rok=${String(year)}`}>Skonfiguruj profil</Link>
              </Button>
            </div>
          ) : undefined}

          {summary.zusMonths.every((item) => item.regimes.length === 0) ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
              <span>
                Żaden okres ZUS nie obejmuje {year} r., więc należne składki ZUS wynoszą 0 zł. Dodaj
                okresy ZUS w profilu podatnika.
              </span>
              <Button asChild size="sm" variant="outline">
                <Link to={`/profil?rok=${String(year)}`}>Okresy ZUS</Link>
              </Button>
            </div>
          ) : undefined}

          {!summary.statutoryYearSupported ? (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
              Brak opublikowanych stawek ustawowych ZUS dla {year} r. — użyto stawek z 2026 r. jako
              przybliżenia.
            </div>
          ) : undefined}

          <Card>
            <CardHeader>
              <CardTitle>Składka zdrowotna i progi przychodu ({year})</CardTitle>
              <CardDescription>
                Rozliczenie ryczałtu: {settlementPeriodLabel(summary.settlementPeriod)}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <div className="text-xs text-muted-foreground">Przychód do progu (po społ.)</div>
                  <div className="font-mono text-lg font-semibold tabular-nums">
                    {formatPlnGrosze(summary.healthSettlement.ytdRevenueMinusSocialGrosze)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Aktywny próg</div>
                  <div className="text-sm font-semibold">
                    {healthBracketLabel(summary.healthSettlement.currentBracket)}
                  </div>
                  <div className="font-mono text-xs text-muted-foreground">
                    {summary.healthSettlement.headroomToNextThresholdGrosze === null
                      ? "Przekroczono 300 000 zł"
                      : `Zapas: ${formatPlnGrosze(summary.healthSettlement.headroomToNextThresholdGrosze)}`}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Roczna należna zdrowotna</div>
                  <div className="font-mono text-lg font-semibold tabular-nums">
                    {formatPlnGrosze(summary.healthSettlement.expectedAnnualHealthGrosze)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">
                    Prognozowana dopłata roczna (próg)
                  </div>
                  <div
                    className={`font-mono text-lg font-semibold tabular-nums ${
                      summary.healthSettlement.projectedAnnualAdjustmentGrosze > 0
                        ? "text-destructive"
                        : ""
                    }`}
                  >
                    {formatPlnGrosze(summary.healthSettlement.projectedAnnualAdjustmentGrosze)}
                  </div>
                </div>
              </div>

              <div className="grid gap-1">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${String(healthProgressPercent)}%` }}
                  />
                </div>
                <div className="flex justify-between font-mono text-[11px] text-muted-foreground">
                  <span>0 zł</span>
                  <span>60 000 zł (Próg II)</span>
                  <span>300 000 zł (Próg III)</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Zaliczki na ryczałt — {year}</CardTitle>
              <CardDescription>
                Proporcjonalne odliczenie zapłaconych składek społecznych (art. 11 ust. 3) oraz 50%
                zapłaconej składki zdrowotnej. Fundusz Pracy nie podlega odliczeniu.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="px-2 py-2">Okres</th>
                    <th className="px-2 py-2">Termin</th>
                    <th className="px-2 py-2 text-right">Przychód</th>
                    <th className="px-2 py-2 text-right">Społeczne zapł.</th>
                    <th className="px-2 py-2 text-right">50% zdrowotnej</th>
                    <th className="px-2 py-2">Rozbicie wg stawek</th>
                    <th className="px-2 py-2 text-right">Ryczałt do zapłaty</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.periods.map((period) => (
                    <tr key={period.periodNumber} className="border-t align-top">
                      <td className="px-2 py-2 font-mono text-xs font-medium">{period.label}</td>
                      <td className="px-2 py-2 font-mono text-xs text-muted-foreground">
                        {period.dueDate}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-xs tabular-nums">
                        {formatPlnGrosze(period.totalRevenueGrosze)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-xs tabular-nums">
                        {formatPlnGrosze(period.socialPaidGrosze)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-xs tabular-nums">
                        {formatPlnGrosze(period.healthDeductibleGrosze)}
                      </td>
                      <td className="px-2 py-2 font-mono text-xs">
                        {period.byRate.length === 0 ? (
                          <span className="text-muted-foreground">—</span>
                        ) : (
                          <div className="grid gap-0.5">
                            {period.byRate.map((rateItem) => (
                              <div key={rateItem.rate}>
                                {formatLumpSumRate(rateItem.rate)}: podstawa{" "}
                                {formatWholePln(rateItem.taxBasePln)} →{" "}
                                <strong>{formatWholePln(rateItem.taxDuePln)}</strong>
                              </div>
                            ))}
                          </div>
                        )}
                        {period.unusedDeductionCarryGrosze > 0 ? (
                          <div className="text-[11px] text-muted-foreground">
                            Przeniesienie odliczeń:{" "}
                            {formatPlnGrosze(period.unusedDeductionCarryGrosze)}
                          </div>
                        ) : undefined}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-sm font-semibold tabular-nums">
                        {formatWholePln(period.totalTaxDuePln)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 font-semibold">
                    <td colSpan={2} className="px-2 py-2.5 text-xs text-muted-foreground">
                      Razem {year}:
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums">
                      {formatPlnGrosze(summary.totalRevenueGrosze)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums">
                      {formatPlnGrosze(summary.totalSocialPaidGrosze)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums">
                      {formatPlnGrosze(Math.round(summary.totalHealthPaidGrosze / 2))}
                    </td>
                    <td />
                    <td className="px-2 py-2.5 text-right font-mono text-sm tabular-nums">
                      {formatWholePln(summary.totalTaxDuePln)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Składki ZUS — należne miesięcznie ({year})</CardTitle>
              <CardDescription>
                Składki wynikają z okresów ZUS obowiązujących w danym miesiącu. Saldo to wpłaty
                minus należność. Kliknij „Wypełnij przelew”, aby zaksięgować faktyczną wpłatę ZUS i
                uwzględnić ją w odliczeniach ryczałtu.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="px-2 py-2">Miesiąc</th>
                    <th className="px-2 py-2">Termin</th>
                    <th className="px-2 py-2">Okres ZUS</th>
                    <th className="px-2 py-2 text-right">Społeczne</th>
                    <th className="px-2 py-2 text-right">Fundusz Pracy</th>
                    <th className="px-2 py-2 text-right">Zdrowotna</th>
                    <th className="px-2 py-2 text-right">Razem ZUS</th>
                    <th className="px-2 py-2 text-right">Saldo</th>
                    <th className="px-2 py-2">Status</th>
                    <th className="px-2 py-2 text-right">Akcja</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.zusMonths.map((item) => (
                    <tr key={item.month} className="border-t">
                      <td className="px-2 py-2 text-xs font-medium">{monthNamePl(item.month)}</td>
                      <td className="px-2 py-2 font-mono text-xs text-muted-foreground">
                        {item.dueDate}
                      </td>
                      <td className="px-2 py-2 text-xs">
                        {item.regimes.length === 0 ? (
                          <span className="text-muted-foreground">—</span>
                        ) : (
                          item.regimes.map(zusRegimeLabel).join(", ")
                        )}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-xs tabular-nums">
                        {formatPlnGrosze(item.socialTotalGrosze)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-xs tabular-nums text-muted-foreground">
                        {formatPlnGrosze(item.laborFundGrosze)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-xs tabular-nums">
                        {formatPlnGrosze(item.healthGrosze)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-xs font-semibold tabular-nums">
                        {formatPlnGrosze(item.totalDueGrosze)}
                      </td>
                      <td
                        className={`px-2 py-2 text-right font-mono text-xs tabular-nums ${balanceTone(monthBalanceGrosze(item))}`}
                      >
                        {formatSignedPlnGrosze(monthBalanceGrosze(item))}
                      </td>
                      <td className="px-2 py-2 text-xs">
                        {item.regimes.length === 0 && item.totalDueGrosze === 0 ? (
                          <span className="text-muted-foreground">Poza okresem ZUS</span>
                        ) : item.isPaid ? (
                          <span className="font-medium text-emerald-700 dark:text-emerald-400">
                            Opłacono
                          </span>
                        ) : (
                          <span className="text-muted-foreground">Do zapłaty</span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={item.regimes.length === 0}
                          onClick={() => {
                            setPrefill({
                              month: item.month,
                              socialGrosze: item.socialTotalGrosze,
                              healthGrosze: item.healthGrosze,
                              laborFundGrosze: item.laborFundGrosze,
                            });
                            setPrefillCounter((count) => count + 1);
                          }}
                        >
                          Wypełnij przelew
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <ZusReconciliationCard
            year={year}
            reconciliation={summary.zusReconciliation}
            months={summary.zusMonths}
          />

          <div className="grid gap-3">
            <h2 className="text-base font-semibold">Zaksięguj wpłatę ZUS</h2>
            <RecordZusPaymentForm
              key={`${String(year)}-${String(prefillCounter)}`}
              year={year}
              prefill={prefill}
              onRecord={async (input) => Exit.isSuccess(await record(input))}
            />
            {recordFailure === undefined ? undefined : (
              <p role="alert" className="text-sm text-destructive">
                {recordFailure}
              </p>
            )}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Zaksięgowane wpłaty ZUS ({year})</CardTitle>
              <CardDescription>
                Tylko faktycznie zapłacone składki społeczne i 50% zdrowotnej zmniejszają podstawę
                ryczałtu w miesiącu lub kwartale zapłaty.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {payments === undefined || payments.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Brak zaksięgowanych wpłat ZUS za {year} rok.
                </p>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground">
                      <th className="px-2 py-2">Data zapłaty</th>
                      <th className="px-2 py-2">Za okres</th>
                      <th className="px-2 py-2 text-right">Społeczne</th>
                      <th className="px-2 py-2 text-right">Zdrowotna</th>
                      <th className="px-2 py-2 text-right">Fundusz Pracy</th>
                      <th className="px-2 py-2">Uwagi</th>
                      <th className="px-2 py-2 text-right">Akcje</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((payment) => (
                      <ZusPaymentRow key={payment.id} payment={payment} />
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
};
