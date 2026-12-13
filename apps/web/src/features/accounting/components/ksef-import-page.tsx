import { useAtom, useAtomValue } from "@effect/atom-react";
import {
  fetchKsefInvoices,
  importKsefInvoices,
  ksefConnection,
  removeKsefConnection,
  saveKsefConnection,
  taxpayerProfile,
} from "@ksiega/client-runtime/accounting";
import { KsefTokenInput } from "@ksiega/domain/accounting/ksef";
import type {
  KsefEnvironment,
  KsefImportItem,
  KsefStagedInvoice,
} from "@ksiega/domain/accounting/ksef";
import { IsoDate, LUMP_SUM_RATES } from "@ksiega/domain/accounting/money";
import type { LumpSumRate } from "@ksiega/domain/accounting/money";
import { EntryNotes, ForeignCurrencyBasis } from "@ksiega/domain/accounting/revenue-entry";
import { Badge } from "@ksiega/ui/components/badge";
import { Button } from "@ksiega/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@ksiega/ui/components/card";
import { Checkbox } from "@ksiega/ui/components/checkbox";
import { ConfirmDialog } from "@ksiega/ui/components/confirm-dialog";
import { Field } from "@ksiega/ui/components/field";
import { Input } from "@ksiega/ui/components/input";
import { Select } from "@ksiega/ui/components/select";
import { Skeleton } from "@ksiega/ui/components/skeleton";
import { Table, TableCell, TableHead, TableHeader, TableRow } from "@ksiega/ui/components/table";
import { Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { CloudDownloadIcon, FileTextIcon, KeyRoundIcon } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";

import { EmptyState } from "../../../shared/feedback/empty-state.tsx";
import { Notice } from "../../../shared/feedback/notice.tsx";
import { useSelectedTaxYear } from "../api/selected-tax-year.ts";
import {
  accountingFailureMessage,
  formatDatePl,
  formatForeignMinor,
  formatLumpSumRate,
  formatPlnGrosze,
  formatRateScaled,
  todayIsoDate,
} from "./accounting-format.ts";
import { AccountingPage } from "./accounting-page.tsx";
import { IconBubble } from "./stat-card.tsx";

const KSEF_ENVIRONMENTS: ReadonlyArray<{
  readonly value: KsefEnvironment;
  readonly label: string;
}> = [
  { value: "test", label: "TEST (api-test.ksef.mf.gov.pl)" },
  { value: "demo", label: "DEMO (api-demo.ksef.mf.gov.pl)" },
  { value: "prod", label: "PRODUKCJA (api.ksef.mf.gov.pl)" },
];

export const KsefImportPage = () => {
  const { year } = useSelectedTaxYear();
  const connectionResult = useAtomValue(ksefConnection);
  const profileResult = useAtomValue(taxpayerProfile);

  const [saveState, saveConn] = useAtom(saveKsefConnection, { mode: "promiseExit" });
  const [removeState, removeConn] = useAtom(removeKsefConnection, { mode: "promiseExit" });
  const [fetchState, fetchInvoices] = useAtom(fetchKsefInvoices, { mode: "promiseExit" });
  const [importState, importInvoices] = useAtom(importKsefInvoices, { mode: "promiseExit" });

  const overview = Option.getOrUndefined(AsyncResult.value(connectionResult));
  const profile = Option.getOrUndefined(AsyncResult.value(profileResult));
  const defaultRate = profile?.defaultRate ?? "12";

  const [environment, setEnvironment] = useState<KsefEnvironment>("prod");
  const [token, setToken] = useState("");
  const [dateFrom, setDateFrom] = useState<string>(`${String(year)}-01-01`);
  const [dateTo, setDateTo] = useState<string>(todayIsoDate());
  const [fetched, setFetched] = useState(false);
  const [staged, setStaged] = useState<ReadonlyArray<KsefStagedInvoice>>([]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [bookedInSession, setBookedInSession] = useState<ReadonlySet<string>>(new Set());
  const [ratesByKsef, setRatesByKsef] = useState<ReadonlyMap<string, LumpSumRate>>(new Map());
  const [importSummary, setImportSummary] = useState<string | undefined>(undefined);

  const handleSaveConnection = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (token.trim().length < 8) return;

    const exit = await saveConn({
      environment,
      token: KsefTokenInput.make(token.trim()),
    });

    if (Exit.isSuccess(exit)) {
      setToken("");
    }
  };

  const handleFetch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setImportSummary(undefined);

    const exit = await fetchInvoices({
      dateFrom: IsoDate.make(dateFrom),
      dateTo: IsoDate.make(dateTo),
    });

    if (Exit.isSuccess(exit)) {
      setStaged(exit.value);
      setFetched(true);

      const unbookedNumbers = new Set<string>();
      const initialRates = new Map<string, LumpSumRate>();

      for (const invoice of exit.value) {
        if (!invoice.alreadyBooked) unbookedNumbers.add(invoice.ksefNumber);

        initialRates.set(invoice.ksefNumber, defaultRate);
      }

      setSelected(unbookedNumbers);
      setRatesByKsef(initialRates);
    }
  };

  const handleImport = async () => {
    const today = todayIsoDate();
    const items: Array<KsefImportItem> = [];

    for (const invoice of staged) {
      if (!selected.has(invoice.ksefNumber) || invoice.alreadyBooked) continue;

      const rate = ratesByKsef.get(invoice.ksefNumber) ?? defaultRate;

      const foreignCurrency =
        invoice.currency !== "PLN" &&
        invoice.exchangeRateScaled !== null &&
        invoice.exchangeRateTable !== null &&
        invoice.exchangeRateDate !== null
          ? new ForeignCurrencyBasis({
              currency: invoice.currency,
              originalAmountMinor:
                profile?.isVatPayer === false ? invoice.grossMinor : invoice.netMinor,
              exchangeRateScaled: invoice.exchangeRateScaled,
              exchangeRateTable: invoice.exchangeRateTable,
              exchangeRateDate: invoice.exchangeRateDate,
            })
          : null;

      const firstLine = invoice.lines[0]?.name.trim();

      items.push({
        ksefNumber: invoice.ksefNumber,
        documentNumber: invoice.invoiceNumber,
        entryDate: today,
        revenueDate: invoice.revenueDate,
        counterpartyCountryCode: invoice.counterpartyCountryCode,
        counterpartyTaxId: invoice.counterpartyTaxId,
        foreignCurrency,
        allocations: [
          {
            lumpSumRate: rate,
            amountGrosze: invoice.suggestedAmountPlnGrosze,
            notes:
              firstLine !== undefined && firstLine !== ""
                ? EntryNotes.make(firstLine.slice(0, 256))
                : null,
          },
        ],
      });
    }

    if (items.length === 0) return;

    const exit = await importInvoices({ items });

    if (Exit.isSuccess(exit)) {
      setImportSummary(
        `Zaksięgowano ${String(exit.value.created.length)} wpis(ów) w ewidencji przychodów` +
          (exit.value.skippedKsefNumbers.length > 0
            ? `, pominięto ${String(exit.value.skippedKsefNumbers.length)} już zaksięgowanych.`
            : "."),
      );
      setBookedInSession((prev) => new Set([...prev, ...selected]));
      setSelected(new Set());
    }
  };

  const isBooked = (invoice: KsefStagedInvoice): boolean =>
    invoice.alreadyBooked || bookedInSession.has(invoice.ksefNumber);

  const unbooked = staged.filter((invoice) => !isBooked(invoice));
  const picked = unbooked.filter((invoice) => selected.has(invoice.ksefNumber));
  const pickedTotalGrosze = picked.reduce((sum, item) => sum + item.suggestedAmountPlnGrosze, 0);
  const allPicked = unbooked.length > 0 && picked.length === unbooked.length;

  const saveFailure = accountingFailureMessage(saveState);
  const fetchFailure = accountingFailureMessage(fetchState);
  const importFailure = accountingFailureMessage(importState);
  const connection = overview?.connection ?? null;

  const tokenForm = (
    <form onSubmit={handleSaveConnection} className="grid gap-4">
      <Field label="Środowisko KSeF 2.0" htmlFor="ksef-env">
        <Select
          id="ksef-env"
          value={environment}
          onChange={(event) => {
            const found = KSEF_ENVIRONMENTS.find((item) => item.value === event.target.value);

            if (found !== undefined) setEnvironment(found.value);
          }}
        >
          {KSEF_ENVIRONMENTS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Token KSeF (z Aplikacji Podatnika KSeF 2.0)" htmlFor="ksef-token">
        <Input
          id="ksef-token"
          type="password"
          autoComplete="off"
          placeholder="Wklej token KSeF…"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          required
        />
      </Field>
      <Button type="submit" disabled={saveState.waiting || token.trim().length < 8}>
        {saveState.waiting ? "Zapisywanie…" : "Zapisz token KSeF"}
      </Button>
    </form>
  );

  return (
    <AccountingPage
      title="Import z KSeF"
      description="Pobiera faktury sprzedażowe (Subject1, FA(3)), odczytuje datę sprzedaży P_6 i przelicza waluty obce po kursie NBP z dnia D-1."
    >
      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="self-start xl:col-span-4">
          <CardHeader className="flex items-start gap-3">
            <IconBubble icon={KeyRoundIcon} />
            <div className="grid gap-1.5">
              <CardTitle>Połączenie z KSeF 2.0</CardTitle>
              <CardDescription>
                Token autoryzacyjny z uprawnieniem InvoiceRead jest szyfrowany w bazie danych
                (AES-256-GCM) i nigdy nie wraca w postaci jawnej.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-4">
            {overview === undefined ? (
              <Skeleton className="h-24" />
            ) : (
              <>
                {overview.encryptionConfigured ? undefined : (
                  <Notice tone="warning">
                    Brak zmiennej <code className="font-mono text-[13px]">KSEF_ENCRYPTION_KEY</code>{" "}
                    w środowisku API. Wygeneruj klucz poleceniem{" "}
                    <code className="font-mono text-[13px]">openssl rand -base64 32</code> i dodaj
                    go do <code className="font-mono text-[13px]">.env.local</code> lub sekretów
                    Cloudflare Worker.
                  </Notice>
                )}

                {connection === null ? (
                  <>
                    <div>
                      <Badge>Brak połączenia</Badge>
                    </div>
                    {tokenForm}
                  </>
                ) : (
                  <>
                    <div className="grid gap-3 rounded-2xl bg-success-soft p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge tone="success" className="bg-card">
                          Połączono
                        </Badge>
                        <ConfirmDialog
                          trigger={
                            <Button variant="outline" size="sm" disabled={removeState.waiting}>
                              Usuń token
                            </Button>
                          }
                          title="Usunąć token KSeF?"
                          description="Import faktur z KSeF przestanie działać do czasu zapisania nowego tokenu. Wpisy już zaksięgowane w ewidencji zostają."
                          confirmLabel="Usuń token"
                          cancelLabel="Anuluj"
                          onConfirm={() => void removeConn()}
                        />
                      </div>
                      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                        <dt className="text-muted-foreground">Środowisko</dt>
                        <dd className="font-semibold uppercase">{connection.environment}</dd>
                        <dt className="text-muted-foreground">Token</dt>
                        <dd className="font-mono">••••{connection.tokenHint}</dd>
                      </dl>
                    </div>
                    <details className="rounded-2xl border px-4 py-3 [&[open]>summary]:mb-4">
                      <summary className="cursor-pointer text-sm font-medium">Zmień token</summary>
                      {tokenForm}
                    </details>
                  </>
                )}

                {saveFailure === undefined ? undefined : (
                  <Notice tone="error">{saveFailure}</Notice>
                )}
              </>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-8">
          <CardHeader className="flex items-start gap-3">
            <IconBubble icon={FileTextIcon} />
            <div className="grid gap-1.5">
              <CardTitle>Faktury sprzedażowe</CardTitle>
              <CardDescription>
                Wybierz zakres dat wystawienia, pobierz faktury, przypisz stawki ryczałtu i
                zaksięguj wybrane. Faktury obecne już w ewidencji są pomijane.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-4">
            <form
              onSubmit={handleFetch}
              className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
            >
              <Field label="Data wystawienia od" htmlFor="ksef-from">
                <Input
                  id="ksef-from"
                  type="date"
                  value={dateFrom}
                  onChange={(event) => setDateFrom(event.target.value)}
                  required
                />
              </Field>
              <Field label="Data wystawienia do" htmlFor="ksef-to">
                <Input
                  id="ksef-to"
                  type="date"
                  value={dateTo}
                  onChange={(event) => setDateTo(event.target.value)}
                  required
                />
              </Field>
              <Button type="submit" disabled={fetchState.waiting}>
                <CloudDownloadIcon aria-hidden="true" />
                {fetchState.waiting ? "Pobieranie z KSeF…" : "Pobierz faktury z KSeF"}
              </Button>
            </form>

            {fetchFailure === undefined ? undefined : <Notice tone="error">{fetchFailure}</Notice>}
            {importFailure === undefined ? undefined : (
              <Notice tone="error">{importFailure}</Notice>
            )}
            {importSummary === undefined ? undefined : (
              <Notice tone="success">{importSummary}</Notice>
            )}
          </CardContent>

          {!fetched ? (
            <EmptyState icon={CloudDownloadIcon} title="Nie pobrano jeszcze faktur">
              {overview !== undefined && connection === null
                ? "Najpierw zapisz token KSeF w karcie połączenia. Potem wybierz zakres dat i pobierz faktury."
                : "Wybierz zakres dat wystawienia i pobierz faktury. Nic nie trafi do ewidencji, dopóki nie zaksięgujesz wybranych pozycji."}
            </EmptyState>
          ) : staged.length === 0 ? (
            <p className="px-6 text-sm text-muted-foreground">
              KSeF nie zwrócił żadnych faktur sprzedażowych w tym zakresie dat.
            </p>
          ) : (
            <>
              <CardContent className="px-0">
                <Table>
                  <TableHead>
                    <tr>
                      <TableHeader>
                        <Checkbox
                          checked={allPicked}
                          disabled={unbooked.length === 0}
                          onCheckedChange={(checked) =>
                            setSelected(
                              checked === true
                                ? new Set(unbooked.map((invoice) => invoice.ksefNumber))
                                : new Set(),
                            )
                          }
                          aria-label="Zaznacz wszystkie nowe faktury"
                          className="align-middle"
                        />
                      </TableHeader>
                      <TableHeader>Faktura / Nr KSeF</TableHeader>
                      <TableHeader>Data przychodu</TableHeader>
                      <TableHeader>Kontrahent</TableHeader>
                      <TableHeader numeric>Kwota PLN</TableHeader>
                      <TableHeader>Stawka</TableHeader>
                      <TableHeader>Status</TableHeader>
                    </tr>
                  </TableHead>
                  <tbody>
                    {staged.map((invoice) => {
                      const booked = isBooked(invoice);

                      return (
                        <TableRow key={invoice.ksefNumber}>
                          <TableCell>
                            <Checkbox
                              checked={!booked && selected.has(invoice.ksefNumber)}
                              disabled={booked}
                              onCheckedChange={(checked) => {
                                const next = new Set(selected);

                                if (checked === true) {
                                  next.add(invoice.ksefNumber);
                                } else {
                                  next.delete(invoice.ksefNumber);
                                }

                                setSelected(next);
                              }}
                              aria-label={`Wybierz fakturę ${invoice.invoiceNumber}`}
                            />
                          </TableCell>
                          <TableCell>
                            <div className="font-medium">{invoice.invoiceNumber}</div>
                            <div className="mt-0.5 font-mono text-[11px] break-all text-muted-foreground">
                              {invoice.ksefNumber}
                            </div>
                            {invoice.lines.length > 0 ? (
                              <div className="mt-1 max-w-72 text-xs text-muted-foreground">
                                {invoice.lines.map((line) => line.name).join(" · ")}
                              </div>
                            ) : undefined}
                          </TableCell>
                          <TableCell className="figure whitespace-nowrap">
                            {formatDatePl(invoice.revenueDate)}
                          </TableCell>
                          <TableCell className="text-[13px]">
                            <div>{invoice.counterpartyName ?? "—"}</div>
                            <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                              {invoice.counterpartyTaxId === null
                                ? "—"
                                : `${invoice.counterpartyCountryCode ?? ""} ${invoice.counterpartyTaxId}`.trim()}
                            </div>
                          </TableCell>
                          <TableCell numeric>
                            <div className="font-semibold">
                              {formatPlnGrosze(invoice.suggestedAmountPlnGrosze)}
                            </div>
                            {invoice.currency !== "PLN" ? (
                              <div className="mt-0.5 text-[11px] tracking-normal text-muted-foreground">
                                {formatForeignMinor(invoice.netMinor, invoice.currency)}
                                {invoice.exchangeRateScaled !== null
                                  ? ` × ${formatRateScaled(invoice.exchangeRateScaled)}`
                                  : " (brak kursu NBP)"}
                              </div>
                            ) : undefined}
                          </TableCell>
                          <TableCell className="py-2.5">
                            <div className="w-24">
                              <Select
                                disabled={booked}
                                aria-label={`Stawka ryczałtu dla faktury ${invoice.invoiceNumber}`}
                                value={ratesByKsef.get(invoice.ksefNumber) ?? defaultRate}
                                onChange={(event) => {
                                  const found = LUMP_SUM_RATES.find(
                                    (rate) => rate === event.target.value,
                                  );

                                  if (found !== undefined) {
                                    const next = new Map(ratesByKsef);

                                    next.set(invoice.ksefNumber, found);
                                    setRatesByKsef(next);
                                  }
                                }}
                                className="h-9"
                              >
                                {LUMP_SUM_RATES.map((rate) => (
                                  <option key={rate} value={rate}>
                                    {formatLumpSumRate(rate)}
                                  </option>
                                ))}
                              </Select>
                            </div>
                          </TableCell>
                          <TableCell>
                            {booked ? (
                              <Badge tone="success">W ewidencji</Badge>
                            ) : (
                              <Badge tone="brand">Nowa</Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </tbody>
                </Table>
              </CardContent>

              <CardContent>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-secondary px-4 py-3">
                  <p className="text-sm">
                    Wybrano <strong>{picked.length}</strong> z {unbooked.length} nowych ·{" "}
                    <span className="figure font-semibold">
                      {formatPlnGrosze(pickedTotalGrosze)}
                    </span>
                  </p>
                  <Button
                    type="button"
                    disabled={importState.waiting || selected.size === 0}
                    onClick={handleImport}
                  >
                    {importState.waiting
                      ? "Księgowanie…"
                      : `Zaksięguj wybrane (${String(selected.size)})`}
                  </Button>
                </div>
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </AccountingPage>
  );
};
