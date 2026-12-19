import { useAtom, useAtomRefresh } from "@effect/atom-react";
import {
  createRevenueEntry,
  removeRevenueEntry,
  revenueEntries,
  taxpayerProfile,
  taxYearSummary,
} from "@ksiega/client-runtime/accounting";
import type { RevenueEntry } from "@ksiega/domain/accounting/revenue-entry";
import { Badge } from "@ksiega/ui/components/badge";
import { Button } from "@ksiega/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@ksiega/ui/components/card";
import { ConfirmDialog } from "@ksiega/ui/components/confirm-dialog";
import { Input } from "@ksiega/ui/components/input";
import { Sheet, SheetContent } from "@ksiega/ui/components/sheet";
import { Skeleton } from "@ksiega/ui/components/skeleton";
import { Table, TableCell, TableHead, TableHeader, TableRow } from "@ksiega/ui/components/table";
import { Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import {
  BookOpenTextIcon,
  HeartPulseIcon,
  PlusIcon,
  PrinterIcon,
  ReceiptTextIcon,
  SearchIcon,
  Trash2Icon,
  WalletIcon,
} from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";

import { useCachedAtomValue } from "../../../shared/data/use-cached-atom-value.ts";
import { EmptyState } from "../../../shared/feedback/empty-state.tsx";
import { Notice } from "../../../shared/feedback/notice.tsx";
import { useSelectedTaxYear } from "../api/selected-tax-year.ts";
import { NewRevenueEntryForm } from "../forms/new-revenue-entry-form.tsx";
import {
  accountingFailureMessage,
  formatDatePl,
  formatForeignMinor,
  formatLumpSumRate,
  formatPlnGrosze,
  formatRateScaled,
  formatWholePln,
  healthBracketLabel,
} from "./accounting-format.ts";
import { AccountingPage } from "./accounting-page.tsx";
import { FailureNotice } from "./failure-notice.tsx";
import { StatCard } from "./stat-card.tsx";

const NEW_ENTRY_PARAM = "nowy";

const matchesSearch = (entry: RevenueEntry, needle: string): boolean =>
  [entry.documentNumber, entry.ksefNumber, entry.counterpartyTaxId, entry.notes].some(
    (value) => value !== null && value.toLowerCase().includes(needle),
  );

const RevenueEntryRow = ({
  entry,
  sequence,
}: {
  readonly entry: RevenueEntry;
  readonly sequence: number;
}) => {
  const [removed, remove] = useAtom(removeRevenueEntry(entry.id), { mode: "promiseExit" });

  return (
    <TableRow>
      <TableCell className="figure text-muted-foreground">{sequence}</TableCell>
      <TableCell className="figure whitespace-nowrap">{formatDatePl(entry.entryDate)}</TableCell>
      <TableCell className="figure whitespace-nowrap">{formatDatePl(entry.revenueDate)}</TableCell>
      <TableCell>
        <div className="font-medium">{entry.documentNumber}</div>
        {entry.ksefNumber === null ? undefined : (
          <div className="mt-0.5 font-mono text-[11px] break-all text-muted-foreground">
            KSeF: {entry.ksefNumber}
          </div>
        )}
      </TableCell>
      <TableCell className="font-mono text-xs whitespace-nowrap">
        {entry.counterpartyTaxId === null
          ? "—"
          : `${entry.counterpartyCountryCode ?? ""} ${entry.counterpartyTaxId}`.trim()}
      </TableCell>
      <TableCell className="py-3">
        <Badge>{formatLumpSumRate(entry.lumpSumRate)}</Badge>
      </TableCell>
      <TableCell numeric>
        <div
          className={entry.amountGrosze < 0 ? "font-semibold text-destructive" : "font-semibold"}
        >
          {formatPlnGrosze(entry.amountGrosze)}
        </div>
        {entry.foreignCurrency === null ? undefined : (
          <div className="mt-0.5 text-[11px] tracking-normal text-muted-foreground">
            {formatForeignMinor(
              entry.foreignCurrency.originalAmountMinor,
              entry.foreignCurrency.currency,
            )}{" "}
            × {formatRateScaled(entry.foreignCurrency.exchangeRateScaled)} (
            {entry.foreignCurrency.exchangeRateTable})
          </div>
        )}
      </TableCell>
      <TableCell className="max-w-56 text-[13px] text-muted-foreground">
        {entry.notes ?? "—"}
      </TableCell>
      <TableCell className="py-2 text-right print:hidden">
        <ConfirmDialog
          trigger={
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground hover:text-destructive"
              disabled={removed.waiting}
              aria-label={`Usuń wpis ${entry.documentNumber}`}
            >
              <Trash2Icon aria-hidden="true" />
            </Button>
          }
          title="Usunąć wpis?"
          description={`Wpis ${entry.documentNumber} na kwotę ${formatPlnGrosze(entry.amountGrosze)} zniknie z ewidencji i z wyliczeń podatku. Tej operacji nie można cofnąć.`}
          confirmLabel="Usuń wpis"
          cancelLabel="Anuluj"
          onConfirm={() => void remove()}
        />
      </TableCell>
    </TableRow>
  );
};

const LedgerSkeleton = () => (
  <div className="grid gap-3 px-6" aria-hidden="true">
    <Skeleton className="h-9" />
    <Skeleton className="h-9" />
    <Skeleton className="h-9" />
    <Skeleton className="h-9" />
  </div>
);

export const RevenueLedgerPage = () => {
  const { year } = useSelectedTaxYear();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const entriesAtom = revenueEntries(year);
  const summaryAtom = taxYearSummary(year);

  const entriesResult = useCachedAtomValue(entriesAtom);
  const summaryResult = useCachedAtomValue(summaryAtom);
  const profileResult = useCachedAtomValue(taxpayerProfile);
  const refresh = useAtomRefresh(entriesAtom);
  const [created, create] = useAtom(createRevenueEntry, { mode: "promiseExit" });

  const entries = Option.getOrUndefined(AsyncResult.value(entriesResult));
  const summary = Option.getOrUndefined(AsyncResult.value(summaryResult));
  const profile = Option.getOrUndefined(AsyncResult.value(profileResult));

  const formOpen = searchParams.get(NEW_ENTRY_PARAM) === "1";

  const setFormOpen = (open: boolean) => {
    const updated = new URLSearchParams(searchParams);

    if (open) {
      updated.set(NEW_ENTRY_PARAM, "1");
    } else {
      updated.delete(NEW_ENTRY_PARAM);
    }

    setSearchParams(updated, { replace: true });
  };

  const needle = search.trim().toLowerCase();
  const numbered = (entries ?? []).map((entry, index) => ({ entry, sequence: index + 1 }));

  const visible =
    needle === "" ? numbered : numbered.filter(({ entry }) => matchesSearch(entry, needle));

  const visibleTotalGrosze = visible.reduce((sum, { entry }) => sum + entry.amountGrosze, 0);

  return (
    <AccountingPage
      title="Ewidencja przychodów"
      description="Wzór zgodny z rozporządzeniem MF z 6 września 2025 r. (Dz.U. z 2025 r. poz. 1294). Każda faktura księgowana indywidualnie."
      actions={
        <>
          <Button variant="secondary" onClick={() => globalThis.print()}>
            <PrinterIcon aria-hidden="true" />
            Drukuj / PDF
          </Button>
          <Button onClick={() => setFormOpen(true)}>
            <PlusIcon aria-hidden="true" />
            Nowy wpis
          </Button>
        </>
      }
    >
      {profile === null ? (
        <Notice
          tone="warning"
          action={
            <Button asChild size="sm">
              <Link to={`/profil?rok=${String(year)}`}>Uzupełnij profil</Link>
            </Button>
          }
        >
          Uzupełnij profil podatnika (NIP, urząd skarbowy, rodzaj ZUS), aby aktywować eksport
          JPK_EWP(4) i integrację KSeF.
        </Notice>
      ) : undefined}

      {summary === undefined ? undefined : (
        <div className="grid gap-5 sm:grid-cols-3 print:hidden">
          <StatCard
            icon={WalletIcon}
            label={`Przychód w ${String(year)} r.`}
            value={formatPlnGrosze(summary.totalRevenueGrosze)}
          >
            {entries === undefined
              ? undefined
              : `${String(entries.length)} ${entries.length === 1 ? "wpis" : "wpisów"} w ewidencji`}
          </StatCard>
          <StatCard
            icon={ReceiptTextIcon}
            label="Ryczałt należny"
            value={formatWholePln(summary.totalTaxDuePln)}
          >
            {summary.totalRevenueGrosze > 0
              ? `${((summary.totalTaxDuePln * 10_000) / summary.totalRevenueGrosze).toFixed(1).replace(".", ",")}% przychodu`
              : "Brak przychodu w tym roku"}
          </StatCard>
          <StatCard
            icon={HeartPulseIcon}
            label="Składka zdrowotna"
            value={
              <span className="text-xl leading-tight tracking-tight">
                {healthBracketLabel(summary.healthSettlement.currentBracket)}
              </span>
            }
          >
            {summary.healthSettlement.headroomToNextThresholdGrosze === null
              ? "Najwyższy próg zdrowotnej"
              : `Zapas: ${formatPlnGrosze(summary.healthSettlement.headroomToNextThresholdGrosze)}`}
          </StatCard>
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CardTitle>Wpisy</CardTitle>
            {entries === undefined ? undefined : <Badge>{entries.length}</Badge>}
          </div>
          {entries === undefined || entries.length === 0 ? undefined : (
            <div className="relative w-full sm:w-80 print:hidden">
              <SearchIcon
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Szukaj we wpisach"
                placeholder="Szukaj: numer, kontrahent, uwagi"
                className="rounded-full pl-10"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          )}
        </CardHeader>
        <CardContent className="grid gap-4 px-0" aria-busy={entriesResult.waiting}>
          <div className="px-6 empty:hidden">
            <FailureNotice message={accountingFailureMessage(entriesResult)} onRetry={refresh} />
          </div>

          {entries === undefined ? (
            <LedgerSkeleton />
          ) : entries.length === 0 ? (
            <EmptyState
              icon={BookOpenTextIcon}
              title={`Brak wpisów w ewidencji za ${String(year)} rok`}
              actions={
                <>
                  <Button onClick={() => setFormOpen(true)}>
                    <PlusIcon aria-hidden="true" />
                    Nowy wpis
                  </Button>
                  <Button asChild variant="secondary">
                    <Link to={`/faktury/import?rok=${String(year)}`}>Importuj z KSeF</Link>
                  </Button>
                </>
              }
            >
              Dodaj pierwszy wpis ręcznie albo zaimportuj faktury sprzedażowe z KSeF 2.0.
            </EmptyState>
          ) : visible.length === 0 ? (
            <p className="px-6 pb-2 text-sm text-muted-foreground">
              Żaden wpis nie pasuje do wyszukiwania „{search.trim()}”.
            </p>
          ) : (
            <Table>
              <TableHead>
                <tr>
                  <TableHeader>Lp.</TableHeader>
                  <TableHeader>Data wpisu</TableHeader>
                  <TableHeader>Data przychodu</TableHeader>
                  <TableHeader>Dowód / Nr KSeF</TableHeader>
                  <TableHeader>Kontrahent</TableHeader>
                  <TableHeader>Stawka</TableHeader>
                  <TableHeader numeric>Przychód (PLN)</TableHeader>
                  <TableHeader>Uwagi</TableHeader>
                  <TableHeader className="relative print:hidden">
                    <span className="sr-only">Akcje</span>
                  </TableHeader>
                </tr>
              </TableHead>
              <tbody>
                {visible.map(({ entry, sequence }) => (
                  <RevenueEntryRow key={entry.id} entry={entry} sequence={sequence} />
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t">
                  <TableCell colSpan={6} className="text-right text-[13px] text-muted-foreground">
                    Razem ({visible.length} wierszy):
                  </TableCell>
                  <TableCell numeric className="text-base font-semibold">
                    {formatPlnGrosze(visibleTotalGrosze)}
                  </TableCell>
                  <TableCell />
                  <TableCell className="print:hidden" />
                </tr>
              </tfoot>
            </Table>
          )}
        </CardContent>
      </Card>

      <Sheet open={formOpen} onOpenChange={setFormOpen}>
        <SheetContent
          title="Nowy wpis w ewidencji"
          description="Jeden wiersz na fakturę i stawkę ryczałtu. Pola K_2–K_10 odpowiadają kolumnom ewidencji."
          closeLabel="Zamknij"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            document.querySelector<HTMLInputElement>("#rev-doc")?.focus();
          }}
        >
          <NewRevenueEntryForm
            defaultRate={profile?.defaultRate ?? "12"}
            failure={accountingFailureMessage(created)}
            onCreate={async (input) => Exit.isSuccess(await create(input))}
            onDone={() => setFormOpen(false)}
          />
        </SheetContent>
      </Sheet>
    </AccountingPage>
  );
};
