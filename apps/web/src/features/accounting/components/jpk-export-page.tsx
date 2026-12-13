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
import { Field } from "@ksiega/ui/components/field";
import { Input } from "@ksiega/ui/components/input";
import { Select } from "@ksiega/ui/components/select";
import { Exit } from "effect";
import { CalendarRangeIcon, DownloadIcon, FileCheckIcon, FileCode2Icon } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";

import { Notice } from "../../../shared/feedback/notice.tsx";
import { useSelectedTaxYear } from "../api/selected-tax-year.ts";
import { accountingFailureMessage, formatPlnGrosze } from "./accounting-format.ts";
import { AccountingPage } from "./accounting-page.tsx";
import { LabelledFigure } from "./labelled-figure.tsx";
import { IconBubble } from "./stat-card.tsx";

const PURPOSES: ReadonlyArray<{ readonly value: JpkPurpose; readonly label: string }> = [
  { value: "1", label: "1 — Złożenie JPK_EWP po raz pierwszy" },
  { value: "2", label: "2 — Korekta JPK_EWP" },
  { value: "0", label: "0 — Złożenie na żądanie urzędu skarbowego" },
];

const RANGES = [
  { label: "Cały rok", from: "01-01", to: "12-31" },
  { label: "Q1", from: "01-01", to: "03-31" },
  { label: "Q2", from: "04-01", to: "06-30" },
  { label: "Q3", from: "07-01", to: "09-30" },
  { label: "Q4", from: "10-01", to: "12-31" },
] as const;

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
    <AccountingPage
      title="Eksport JPK_EWP(4)"
      description={
        <>
          Generuje plik XML zgodny z oficjalną schemą MF{" "}
          <code className="font-mono text-[13px]">Schemat_JPK_EWP(4)_v1-0.xsd</code> do podpisu i
          wysyłki w Klient JPK WEB.
        </>
      }
    >
      <Card>
        <CardHeader className="flex items-start gap-3">
          <IconBubble icon={CalendarRangeIcon} />
          <div className="grid gap-1.5">
            <CardTitle>Zakres i cel złożenia</CardTitle>
            <CardDescription>
              Wybierz gotowy okres albo podaj własne daty. Plik obejmie wpisy z ewidencji z datą
              uzyskania przychodu w tym zakresie.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-5">
          <div className="flex flex-wrap gap-2">
            {RANGES.map((range) => {
              const from = `${String(year)}-${range.from}`;
              const to = `${String(year)}-${range.to}`;

              return (
                <Button
                  key={range.label}
                  type="button"
                  size="sm"
                  variant={dateFrom === from && dateTo === to ? "default" : "secondary"}
                  aria-pressed={dateFrom === from && dateTo === to}
                  onClick={() => {
                    setDateFrom(from);
                    setDateTo(to);
                  }}
                >
                  {range.label} {year}
                </Button>
              );
            })}
          </div>

          <form
            onSubmit={handleGenerate}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.6fr_auto] lg:items-end"
          >
            <Field label="DataOd" htmlFor="jpk-from">
              <Input
                id="jpk-from"
                type="date"
                value={dateFrom}
                onChange={(event) => setDateFrom(event.target.value)}
                required
              />
            </Field>
            <Field label="DataDo" htmlFor="jpk-to">
              <Input
                id="jpk-to"
                type="date"
                value={dateTo}
                onChange={(event) => setDateTo(event.target.value)}
                required
              />
            </Field>
            <Field label="CelZlozenia" htmlFor="jpk-purpose">
              <Select
                id="jpk-purpose"
                value={purpose}
                onChange={(event) => {
                  const found = PURPOSES.find((item) => item.value === event.target.value);

                  if (found !== undefined) setPurpose(found.value);
                }}
              >
                {PURPOSES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="submit" disabled={exportState.waiting}>
              <FileCode2Icon aria-hidden="true" />
              {exportState.waiting ? "Generowanie…" : "Wygeneruj JPK_EWP(4)"}
            </Button>
          </form>

          {failure === undefined ? undefined : <Notice tone="error">{failure}</Notice>}
        </CardContent>
      </Card>

      {exported === undefined ? undefined : (
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <IconBubble icon={FileCheckIcon} className="bg-success-soft text-success" />
              <div className="grid min-w-0 gap-1">
                <CardTitle className="font-mono text-[15px] break-all">
                  {exported.fileName}
                </CardTitle>
                <CardDescription>Plik gotowy do pobrania.</CardDescription>
              </div>
            </div>
            <Button type="button" onClick={handleDownload}>
              <DownloadIcon aria-hidden="true" />
              Pobierz plik XML
            </Button>
          </CardHeader>
          <CardContent className="grid gap-6">
            <div className="grid gap-5 sm:grid-cols-2">
              <LabelledFigure label="LiczbaWierszy (EWPCtrl)" value={exported.entryCount} />
              <LabelledFigure
                label="SumaPrzychodow (EWPCtrl)"
                value={formatPlnGrosze(exported.totalRevenueGrosze)}
              />
            </div>

            {exported.warnings.length > 0 ? (
              <Notice tone="warning">
                <div className="font-semibold">Uwagi do weryfikacji przed wysyłką:</div>
                <ul className="mt-1 list-disc pl-5">
                  {exported.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </Notice>
            ) : undefined}

            <div className="grid gap-3">
              <h3 className="text-sm font-semibold">Co dalej</h3>
              <ol className="grid list-decimal gap-2 pl-5 text-sm leading-relaxed marker:font-semibold marker:text-muted-foreground">
                <li>
                  Zwaliduj plik lokalnie względem oficjalnej schemy XSD:{" "}
                  <code className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-xs break-all">
                    pnpm jpk:validate ~/Downloads/{exported.fileName}
                  </code>
                </li>
                <li>
                  Wgraj plik do <strong>Klient JPK WEB</strong> i podpisz.
                </li>
                <li>Zachowaj XML razem z UPO przez 5 lat.</li>
              </ol>
            </div>

            <details className="min-w-0 rounded-2xl border px-4 py-3 [&[open]>summary]:mb-3">
              <summary className="cursor-pointer text-sm font-medium">Podgląd XML</summary>
              <pre className="max-h-96 overflow-auto rounded-xl bg-secondary p-3 font-mono text-xs">
                {exported.xml}
              </pre>
            </details>
          </CardContent>
        </Card>
      )}
    </AccountingPage>
  );
};
