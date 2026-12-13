import { useAtom } from "@effect/atom-react";
import { exportJpkEwp } from "@ksiega/client-runtime/accounting";
import type { JpkEwpExport, JpkPurpose } from "@ksiega/domain/accounting/jpk-ewp";
import { IsoDate } from "@ksiega/domain/accounting/money";
import { Button } from "@ksiega/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@ksiega/ui/components/card";
import { Input } from "@ksiega/ui/components/input";
import { Label } from "@ksiega/ui/components/label";
import { Exit } from "effect";
import { useState } from "react";
import type { FormEvent } from "react";

import { useSelectedTaxYear } from "../api/selected-tax-year.ts";
import { accountingFailureMessage, formatPlnGrosze } from "./accounting-format.ts";

const PURPOSES: ReadonlyArray<{ readonly value: JpkPurpose; readonly label: string }> = [
  { value: "1", label: "1 — Złożenie JPK_EWP po raz pierwszy" },
  { value: "2", label: "2 — Korekta JPK_EWP" },
  { value: "0", label: "0 — Złożenie na żądanie urzędu skarbowego" },
];

export const JpkExportPage = () => {
  const { year } = useSelectedTaxYear();
  const [dateFrom, setDateFrom] = useState(`${String(year)}-01-01`);
  const [dateTo, setDateTo] = useState(`${String(year)}-12-31`);
  const [purpose, setPurpose] = useState<JpkPurpose>("1");
  const [exported, setExported] = useState<JpkEwpExport | undefined>(undefined);
  const [exportState, runExport] = useAtom(exportJpkEwp, { mode: "promiseExit" });

  const handleGenerate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const exit = await runExport({
      dateFrom: IsoDate.make(dateFrom),
      dateTo: IsoDate.make(dateTo),
      purpose,
    });

    if (Exit.isSuccess(exit)) {
      setExported(exit.value);
    }
  };

  const handleDownload = () => {
    if (exported === undefined) return;

    const blob = new Blob([exported.xml], { type: "application/xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = exported.fileName;
    link.click();
    URL.revokeObjectURL(url);
  };

  const failure = accountingFailureMessage(exportState);

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Eksport JPK_EWP(4)</CardTitle>
          <CardDescription>
            Generuje plik XML zgodny z oficjalną schemą MF{" "}
            <code className="font-mono text-xs">Schemat_JPK_EWP(4)_v1-0.xsd</code> do podpisu i
            wysyłki w Klient JPK WEB.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setDateFrom(`${String(year)}-01-01`);
                setDateTo(`${String(year)}-12-31`);
              }}
            >
              Cały rok {year}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setDateFrom(`${String(year)}-01-01`);
                setDateTo(`${String(year)}-03-31`);
              }}
            >
              Q1 {year}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setDateFrom(`${String(year)}-04-01`);
                setDateTo(`${String(year)}-06-30`);
              }}
            >
              Q2 {year}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setDateFrom(`${String(year)}-07-01`);
                setDateTo(`${String(year)}-09-30`);
              }}
            >
              Q3 {year}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setDateFrom(`${String(year)}-10-01`);
                setDateTo(`${String(year)}-12-31`);
              }}
            >
              Q4 {year}
            </Button>
          </div>

          <form onSubmit={handleGenerate} className="grid gap-3 sm:grid-cols-4 sm:items-end">
            <div className="grid gap-1.5">
              <Label htmlFor="jpk-from">DataOd</Label>
              <Input
                id="jpk-from"
                type="date"
                value={dateFrom}
                onChange={(event) => setDateFrom(event.target.value)}
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="jpk-to">DataDo</Label>
              <Input
                id="jpk-to"
                type="date"
                value={dateTo}
                onChange={(event) => setDateTo(event.target.value)}
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="jpk-purpose">CelZlozenia</Label>
              <select
                id="jpk-purpose"
                value={purpose}
                onChange={(event) => {
                  const found = PURPOSES.find((item) => item.value === event.target.value);

                  if (found !== undefined) setPurpose(found.value);
                }}
                className="h-9 rounded-md border bg-background px-2.5 text-sm"
              >
                {PURPOSES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" disabled={exportState.waiting}>
              {exportState.waiting ? "Generowanie…" : "Wygeneruj JPK_EWP(4)"}
            </Button>
          </form>

          {failure === undefined ? undefined : (
            <p role="alert" className="text-sm text-destructive">
              {failure}
            </p>
          )}
        </CardContent>
      </Card>

      {exported === undefined ? undefined : (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="font-mono text-base">{exported.fileName}</CardTitle>
              <CardDescription>
                EWPCtrl: LiczbaWierszy = <strong>{exported.entryCount}</strong> · SumaPrzychodow ={" "}
                <strong className="font-mono">
                  {formatPlnGrosze(exported.totalRevenueGrosze)}
                </strong>
              </CardDescription>
            </div>
            <Button type="button" onClick={handleDownload}>
              Pobierz plik XML
            </Button>
          </CardHeader>
          <CardContent className="grid gap-4">
            {exported.warnings.length > 0 ? (
              <div className="grid gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                <div className="font-semibold">Uwagi do weryfikacji przed wysyłką:</div>
                <ul className="list-disc pl-5">
                  {exported.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            ) : undefined}

            <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
              Lokalna walidacja przeciwko oficjalnej schemie XSD:{" "}
              <code className="font-mono text-foreground">
                pnpm jpk:validate ~/Downloads/{exported.fileName}
              </code>
              . Następnie wgraj plik do <strong>Klient JPK WEB</strong>, podpisz i zachowaj XML wraz
              z UPO przez 5 lat.
            </div>

            <pre className="max-h-96 overflow-auto rounded-lg border bg-muted/30 p-3 font-mono text-xs">
              {exported.xml}
            </pre>
          </CardContent>
        </Card>
      )}
    </div>
  );
};
