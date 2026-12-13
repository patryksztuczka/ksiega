import { useAtom, useAtomRefresh, useAtomValue } from "@effect/atom-react";
import {
  createRevenueEntry,
  removeRevenueEntry,
  revenueEntries,
  taxpayerProfile,
  taxYearSummary,
} from "@ksiega/client-runtime/accounting";
import type { RevenueEntry } from "@ksiega/domain/accounting/revenue-entry";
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
import { Link } from "react-router";

import { m } from "../../../paraglide/messages.js";
import { useSelectedTaxYear } from "../api/selected-tax-year.ts";
import { NewRevenueEntryForm } from "../forms/new-revenue-entry-form.tsx";
import {
  accountingFailureMessage,
  formatForeignMinor,
  formatLumpSumRate,
  formatPlnGrosze,
  formatRateScaled,
  formatWholePln,
  healthBracketLabel,
} from "./accounting-format.ts";

const RevenueEntryRow = ({
  entry,
  sequence,
}: {
  readonly entry: RevenueEntry;
  readonly sequence: number;
}) => {
  const [removed, remove] = useAtom(removeRevenueEntry(entry.id), { mode: "promiseExit" });

  return (
    <tr className="border-t align-top">
      <td className="px-2 py-2.5 font-mono text-xs text-muted-foreground">{sequence}</td>
      <td className="px-2 py-2.5 font-mono text-xs whitespace-nowrap">{entry.entryDate}</td>
      <td className="px-2 py-2.5 font-mono text-xs whitespace-nowrap">{entry.revenueDate}</td>
      <td className="px-2 py-2.5">
        <div className="font-medium">{entry.documentNumber}</div>
        {entry.ksefNumber === null ? undefined : (
          <div className="font-mono text-[11px] text-muted-foreground break-all">
            KSeF: {entry.ksefNumber}
          </div>
        )}
      </td>
      <td className="px-2 py-2.5 font-mono text-xs whitespace-nowrap">
        {entry.counterpartyTaxId === null
          ? "—"
          : `${entry.counterpartyCountryCode ?? ""} ${entry.counterpartyTaxId}`.trim()}
      </td>
      <td className="px-2 py-2.5 font-mono text-xs font-semibold">
        {formatLumpSumRate(entry.lumpSumRate)}
      </td>
      <td className="px-2 py-2.5 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
        <div className={entry.amountGrosze < 0 ? "text-destructive" : undefined}>
          {formatPlnGrosze(entry.amountGrosze)}
        </div>
        {entry.foreignCurrency === null ? undefined : (
          <div className="text-[11px] font-normal text-muted-foreground">
            {formatForeignMinor(
              entry.foreignCurrency.originalAmountMinor,
              entry.foreignCurrency.currency,
            )}{" "}
            × {formatRateScaled(entry.foreignCurrency.exchangeRateScaled)} (
            {entry.foreignCurrency.exchangeRateTable})
          </div>
        )}
      </td>
      <td className="px-2 py-2.5 text-xs text-muted-foreground">{entry.notes ?? "—"}</td>
      <td className="px-2 py-2.5 text-right print:hidden">
        <Button
          variant="ghost"
          size="sm"
          disabled={removed.waiting}
          onClick={() => void remove()}
          aria-label={`Usuń wpis ${entry.documentNumber}`}
        >
          Usuń
        </Button>
      </td>
    </tr>
  );
};

export const RevenueLedgerPage = () => {
  const { year } = useSelectedTaxYear();
  const entriesAtom = revenueEntries(year);
  const summaryAtom = taxYearSummary(year);

  const entriesResult = useAtomValue(entriesAtom);
  const summaryResult = useAtomValue(summaryAtom);
  const profileResult = useAtomValue(taxpayerProfile);
  const refresh = useAtomRefresh(entriesAtom);
  const [created, create] = useAtom(createRevenueEntry, { mode: "promiseExit" });

  const entries = Option.getOrUndefined(AsyncResult.value(entriesResult));
  const summary = Option.getOrUndefined(AsyncResult.value(summaryResult));
  const profile = Option.getOrUndefined(AsyncResult.value(profileResult));
  const listFailure = accountingFailureMessage(entriesResult);
  const createFailure = accountingFailureMessage(created);

  const totalGrosze = entries?.reduce((sum, entry) => sum + entry.amountGrosze, 0) ?? 0;

  return (
    <div className="grid gap-6">
      {profile === null ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm print:hidden">
          <span>
            Uzupełnij profil podatnika (NIP, urząd skarbowy, rodzaj ZUS), aby aktywować eksport
            JPK_EWP(4) i integrację KSeF.
          </span>
          <Button asChild size="sm" variant="outline">
            <Link to={`/profil?rok=${String(year)}`}>Uzupełnij profil</Link>
          </Button>
        </div>
      ) : undefined}

      {summary === undefined ? undefined : (
        <div className="grid gap-3 sm:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Przychód w {year} r.</CardDescription>
              <CardTitle className="font-mono text-xl tabular-nums">
                {formatPlnGrosze(summary.totalRevenueGrosze)}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Ryczałt należny ({year} r.)</CardDescription>
              <CardTitle className="font-mono text-xl tabular-nums">
                {formatWholePln(summary.totalTaxDuePln)}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>
                {healthBracketLabel(summary.healthSettlement.currentBracket)}
              </CardDescription>
              <CardTitle className="font-mono text-base tabular-nums">
                {summary.healthSettlement.headroomToNextThresholdGrosze === null
                  ? "Najwyższy próg zdrowotnej"
                  : `Zapas: ${formatPlnGrosze(summary.healthSettlement.headroomToNextThresholdGrosze)}`}
              </CardTitle>
            </CardHeader>
          </Card>
        </div>
      )}

      <div className="print:hidden">
        <NewRevenueEntryForm
          defaultRate={profile?.defaultRate ?? "12"}
          onCreate={async (input) => Exit.isSuccess(await create(input))}
        />
        {createFailure === undefined ? undefined : (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {createFailure}
          </p>
        )}
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Ewidencja przychodów — {year}</CardTitle>
            <CardDescription>
              Wzór zgodny z rozporządzeniem MF z 6 września 2025 r. (Dz.U. z 2025 r. poz. 1294).
              Każda faktura księgowana indywidualnie.
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="print:hidden"
            onClick={() => globalThis.print()}
          >
            Drukuj / PDF
          </Button>
        </CardHeader>
        <CardContent aria-busy={entriesResult.waiting}>
          {listFailure === undefined ? undefined : (
            <div role="alert" className="mb-3 flex items-center justify-between gap-3 text-sm">
              <span className="text-destructive">{listFailure}</span>
              <Button variant="outline" size="sm" onClick={refresh}>
                {m.accounting_retry()}
              </Button>
            </div>
          )}

          {entries === undefined ? (
            <p className="text-sm text-muted-foreground">Wczytywanie ewidencji…</p>
          ) : entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Brak wpisów w ewidencji za {year} rok. Dodaj pierwszy wpis powyżej lub zaimportuj
              faktury z zakładki KSeF 2.0.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="px-2 py-2">Lp.</th>
                    <th className="px-2 py-2">Data wpisu</th>
                    <th className="px-2 py-2">Data przychodu</th>
                    <th className="px-2 py-2">Dowód / Nr KSeF</th>
                    <th className="px-2 py-2">Kontrahent</th>
                    <th className="px-2 py-2">Stawka</th>
                    <th className="px-2 py-2 text-right">Przychód (PLN)</th>
                    <th className="px-2 py-2">Uwagi</th>
                    <th className="px-2 py-2 text-right print:hidden">Akcje</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry, index) => (
                    <RevenueEntryRow key={entry.id} entry={entry} sequence={index + 1} />
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 font-semibold">
                    <td
                      colSpan={6}
                      className="px-2 py-2.5 text-right text-xs text-muted-foreground"
                    >
                      Razem ({entries.length} wierszy):
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-sm tabular-nums">
                      {formatPlnGrosze(totalGrosze)}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
