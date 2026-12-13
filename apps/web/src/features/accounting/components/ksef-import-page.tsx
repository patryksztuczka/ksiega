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
import { Button } from "@ksiega/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@ksiega/ui/components/card";
import { Checkbox } from "@ksiega/ui/components/checkbox";
import { Input } from "@ksiega/ui/components/input";
import { Label } from "@ksiega/ui/components/label";
import { Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import type { FormEvent } from "react";

import { useSelectedTaxYear } from "../api/selected-tax-year.ts";
import {
  accountingFailureMessage,
  formatForeignMinor,
  formatLumpSumRate,
  formatPlnGrosze,
  formatRateScaled,
  todayIsoDate,
} from "./accounting-format.ts";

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

      const unbooked = new Set<string>();
      const initialRates = new Map<string, LumpSumRate>();

      for (const invoice of exit.value) {
        if (!invoice.alreadyBooked) unbooked.add(invoice.ksefNumber);

        initialRates.set(invoice.ksefNumber, defaultRate);
      }

      setSelected(unbooked);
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

  const saveFailure = accountingFailureMessage(saveState);
  const fetchFailure = accountingFailureMessage(fetchState);
  const importFailure = accountingFailureMessage(importState);

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Połączenie z KSeF 2.0</CardTitle>
          <CardDescription>
            Token autoryzacyjny z uprawnieniem InvoiceRead jest szyfrowany w bazie danych
            (AES-256-GCM) i nigdy nie wraca w postaci jawnej.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {overview !== undefined && !overview.encryptionConfigured ? (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
              Brak zmiennej <code className="font-mono">KSEF_ENCRYPTION_KEY</code> w środowisku API.
              Wygeneruj klucz poleceniem <code className="font-mono">openssl rand -base64 32</code>{" "}
              i dodaj go do <code className="font-mono">.env.local</code> lub sekretów Cloudflare
              Worker.
            </div>
          ) : undefined}

          {overview?.connection === null || overview === undefined ? undefined : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
              <div>
                Aktywne połączenie:{" "}
                <strong className="uppercase">{overview.connection.environment}</strong> · token{" "}
                <code className="font-mono">••••{overview.connection.tokenHint}</code>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={removeState.waiting}
                onClick={() => void removeConn()}
              >
                Usuń token
              </Button>
            </div>
          )}

          <form onSubmit={handleSaveConnection} className="grid gap-3 sm:grid-cols-4 sm:items-end">
            <div className="grid gap-1.5">
              <Label htmlFor="ksef-env">Środowisko KSeF 2.0</Label>
              <select
                id="ksef-env"
                value={environment}
                onChange={(event) => {
                  const chosen = KSEF_ENVIRONMENTS.find(
                    (item) => item.value === event.target.value,
                  );

                  if (chosen !== undefined) setEnvironment(chosen.value);
                }}
                className="h-9 rounded-md border bg-background px-2.5 text-sm"
              >
                {KSEF_ENVIRONMENTS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="ksef-token">Token KSeF (z Aplikacji Podatnika KSeF 2.0)</Label>
              <Input
                id="ksef-token"
                type="password"
                autoComplete="off"
                placeholder="Wklej token KSeF…"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                required
              />
            </div>
            <Button type="submit" disabled={saveState.waiting || token.trim().length < 8}>
              {saveState.waiting ? "Zapisywanie…" : "Zapisz token KSeF"}
            </Button>
          </form>

          {saveFailure === undefined ? undefined : (
            <p role="alert" className="text-sm text-destructive">
              {saveFailure}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Pobierz faktury sprzedażowe (Subject1)</CardTitle>
          <CardDescription>
            Pobiera metadane oraz dokumenty FA(3) w wybranym zakresie dat, automatycznie odczytuje
            datę sprzedaży (P_6) i przelicza waluty obce po kursie NBP (D-1).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <form onSubmit={handleFetch} className="grid gap-3 sm:grid-cols-3 sm:items-end">
            <div className="grid gap-1.5">
              <Label htmlFor="ksef-from">Data wystawienia od</Label>
              <Input
                id="ksef-from"
                type="date"
                value={dateFrom}
                onChange={(event) => setDateFrom(event.target.value)}
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ksef-to">Data wystawienia do</Label>
              <Input
                id="ksef-to"
                type="date"
                value={dateTo}
                onChange={(event) => setDateTo(event.target.value)}
                required
              />
            </div>
            <Button type="submit" disabled={fetchState.waiting}>
              {fetchState.waiting ? "Pobieranie z KSeF…" : "Pobierz faktury z KSeF"}
            </Button>
          </form>

          {fetchFailure === undefined ? undefined : (
            <p role="alert" className="text-sm text-destructive">
              {fetchFailure}
            </p>
          )}
          {importFailure === undefined ? undefined : (
            <p role="alert" className="text-sm text-destructive">
              {importFailure}
            </p>
          )}
          {importSummary === undefined ? undefined : (
            <p className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm">
              {importSummary}
            </p>
          )}

          {staged.length > 0 ? (
            <div className="grid gap-3">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground">
                      <th className="px-2 py-2">Wybór</th>
                      <th className="px-2 py-2">Faktura / Nr KSeF</th>
                      <th className="px-2 py-2">Data przychodu</th>
                      <th className="px-2 py-2">Kontrahent</th>
                      <th className="px-2 py-2 text-right">Kwota PLN</th>
                      <th className="px-2 py-2">Stawka</th>
                      <th className="px-2 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staged.map((invoice) => {
                      const isBooked =
                        invoice.alreadyBooked || bookedInSession.has(invoice.ksefNumber);

                      const isChecked = !isBooked && selected.has(invoice.ksefNumber);

                      return (
                        <tr key={invoice.ksefNumber} className="border-t align-top">
                          <td className="px-2 py-2">
                            <Checkbox
                              checked={isChecked}
                              disabled={isBooked}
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
                          </td>
                          <td className="px-2 py-2">
                            <div className="font-medium">{invoice.invoiceNumber}</div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {invoice.ksefNumber}
                            </div>
                            {invoice.lines.length > 0 ? (
                              <div className="mt-1 text-xs text-muted-foreground">
                                {invoice.lines.map((line) => line.name).join(" · ")}
                              </div>
                            ) : undefined}
                          </td>
                          <td className="px-2 py-2 font-mono text-xs">{invoice.revenueDate}</td>
                          <td className="px-2 py-2 text-xs">
                            <div>{invoice.counterpartyName ?? "—"}</div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {invoice.counterpartyTaxId === null
                                ? "—"
                                : `${invoice.counterpartyCountryCode ?? ""} ${invoice.counterpartyTaxId}`.trim()}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right font-mono text-xs tabular-nums">
                            <div className="font-semibold">
                              {formatPlnGrosze(invoice.suggestedAmountPlnGrosze)}
                            </div>
                            {invoice.currency !== "PLN" ? (
                              <div className="text-[11px] text-muted-foreground">
                                {formatForeignMinor(invoice.netMinor, invoice.currency)}
                                {invoice.exchangeRateScaled !== null
                                  ? ` × ${formatRateScaled(invoice.exchangeRateScaled)}`
                                  : " (brak kursu NBP)"}
                              </div>
                            ) : undefined}
                          </td>
                          <td className="px-2 py-2">
                            <select
                              disabled={isBooked}
                              value={ratesByKsef.get(invoice.ksefNumber) ?? defaultRate}
                              onChange={(event) => {
                                const chosen = LUMP_SUM_RATES.find(
                                  (rate) => rate === event.target.value,
                                );

                                if (chosen !== undefined) {
                                  const next = new Map(ratesByKsef);

                                  next.set(invoice.ksefNumber, chosen);
                                  setRatesByKsef(next);
                                }
                              }}
                              className="h-8 rounded-md border bg-background px-2 font-mono text-xs"
                            >
                              {LUMP_SUM_RATES.map((rate) => (
                                <option key={rate} value={rate}>
                                  {formatLumpSumRate(rate)}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2 py-2 text-xs">
                            {isBooked ? (
                              <span className="text-emerald-700 dark:text-emerald-400">
                                W ewidencji
                              </span>
                            ) : (
                              <span className="text-muted-foreground">Nowa</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end">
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
            </div>
          ) : undefined}
        </CardContent>
      </Card>
    </div>
  );
};
