import { useAtom } from "@effect/atom-react";
import { lookupNbpRate } from "@ksiega/client-runtime/accounting";
import {
  CurrencyCode,
  ExchangeRateScaled,
  formatGroszeDecimal,
  Grosze,
  IsoDate,
  LUMP_SUM_RATES,
  parseDecimalToGrosze,
  parseDecimalToRateScaled,
} from "@ksiega/domain/accounting/money";
import type { LumpSumRate } from "@ksiega/domain/accounting/money";
import {
  CounterpartyTaxId,
  CountryCode,
  DocumentNumber,
  EntryNotes,
  ForeignCurrencyBasis,
  KSEF_NUMBER_PATTERN,
  KsefNumber,
} from "@ksiega/domain/accounting/revenue-entry";
import type { NewRevenueEntry } from "@ksiega/domain/accounting/revenue-entry";
import { Button } from "@ksiega/ui/components/button";
import { Input } from "@ksiega/ui/components/input";
import { Label } from "@ksiega/ui/components/label";
import { Cause, Exit, Option } from "effect";
import { useState } from "react";
import type { FormEvent } from "react";

import {
  describeAccountingError,
  formatLumpSumRate,
  formatRateScaled,
  todayIsoDate,
} from "../components/accounting-format.ts";

const CURRENCIES = ["PLN", "EUR", "USD", "GBP", "CHF"] as const;

interface NewRevenueEntryFormProps {
  readonly defaultRate: LumpSumRate;
  readonly onCreate: (input: NewRevenueEntry) => Promise<boolean>;
}

export const NewRevenueEntryForm = ({ defaultRate, onCreate }: NewRevenueEntryFormProps) => {
  const today = todayIsoDate();
  const [entryDate, setEntryDate] = useState<string>(today);
  const [revenueDate, setRevenueDate] = useState<string>(today);
  const [documentNumber, setDocumentNumber] = useState("");
  const [ksefNumber, setKsefNumber] = useState("");
  const [countryCode, setCountryCode] = useState("PL");
  const [counterpartyTaxId, setCounterpartyTaxId] = useState("");
  const [currency, setCurrency] = useState<string>("PLN");
  const [originalAmount, setOriginalAmount] = useState("");
  const [exchangeRate, setExchangeRate] = useState("");
  const [exchangeRateTable, setExchangeRateTable] = useState("");
  const [exchangeRateDate, setExchangeRateDate] = useState("");
  const [amountPln, setAmountPln] = useState("");
  const [lumpSumRate, setLumpSumRate] = useState<LumpSumRate>(defaultRate);
  const [notes, setNotes] = useState("");
  const [validationError, setValidationError] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);

  const [nbpState, fetchNbp] = useAtom(lookupNbpRate, { mode: "promiseExit" });

  const isForeign = currency !== "PLN";

  const recalcPlnFromForeign = (rawForeign: string, rawRate: string) => {
    const foreignMinor = parseDecimalToGrosze(rawForeign);
    const rateScaled = parseDecimalToRateScaled(rawRate);

    if (Option.isSome(foreignMinor) && Option.isSome(rateScaled)) {
      const converted = Math.round((foreignMinor.value * rateScaled.value) / 10_000);

      setAmountPln(formatGroszeDecimal(converted).replace(".", ","));
    }
  };

  const handleLookupNbp = async () => {
    setValidationError(undefined);

    if (!/^\d{4}-\d{2}-\d{2}$/u.test(revenueDate)) {
      setValidationError(
        "Podaj poprawną datę uzyskania przychodu (RRRR-MM-DD) przed pobraniem kursu.",
      );

      return;
    }

    const exit = await fetchNbp({
      currency: CurrencyCode.make(currency),
      revenueDate: IsoDate.make(revenueDate),
    });

    if (Exit.isSuccess(exit)) {
      const formattedRate = formatRateScaled(exit.value.exchangeRateScaled);

      setExchangeRate(formattedRate);
      setExchangeRateTable(exit.value.tableNumber);
      setExchangeRateDate(exit.value.effectiveDate);
      recalcPlnFromForeign(originalAmount, formattedRate);
    } else {
      const failure = Cause.findErrorOption(exit.cause);

      const message = Option.isSome(failure)
        ? describeAccountingError(failure.value)
        : Cause.pretty(exit.cause);

      setValidationError(message ?? "Nie udało się pobrać kursu NBP.");
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError(undefined);

    if (!/^\d{4}-\d{2}-\d{2}$/u.test(entryDate) || !/^\d{4}-\d{2}-\d{2}$/u.test(revenueDate)) {
      setValidationError("Daty muszą być w formacie RRRR-MM-DD.");

      return;
    }

    const trimmedDoc = documentNumber.trim();

    if (trimmedDoc === "" || trimmedDoc.length > 256) {
      setValidationError("Podaj numer dowodu (od 1 do 256 znaków).");

      return;
    }

    const trimmedKsef = ksefNumber.trim();

    if (trimmedKsef !== "" && !KSEF_NUMBER_PATTERN.test(trimmedKsef)) {
      setValidationError(
        "Nieprawidłowy format numeru KSeF (np. 5261040828-20260131-ABCDEF-123456-AB).",
      );

      return;
    }

    const trimmedCountry = countryCode.trim().toUpperCase();
    const trimmedTaxId = counterpartyTaxId.trim();

    if (trimmedCountry !== "" && !/^[A-Z]{2}$/u.test(trimmedCountry)) {
      setValidationError("Kod kraju musi składać się z 2 wielkich liter (np. PL, DE).");

      return;
    }

    const plnGrosze = parseDecimalToGrosze(amountPln);

    if (Option.isNone(plnGrosze)) {
      setValidationError(
        "Podaj poprawną kwotę przychodu w PLN (np. 12500,00 lub -500,00 dla korekty).",
      );

      return;
    }

    let foreignCurrency: ForeignCurrencyBasis | null = null;

    if (isForeign) {
      const origMinor = parseDecimalToGrosze(originalAmount);
      const rateScaled = parseDecimalToRateScaled(exchangeRate);

      if (Option.isNone(origMinor) || Option.isNone(rateScaled)) {
        setValidationError(
          "Dla waluty obcej podaj kwotę oryginalną i kurs NBP (albo pobierz go przyciskiem).",
        );

        return;
      }

      const rateDate = /^\d{4}-\d{2}-\d{2}$/u.test(exchangeRateDate)
        ? IsoDate.make(exchangeRateDate)
        : IsoDate.make(revenueDate);

      foreignCurrency = new ForeignCurrencyBasis({
        currency: CurrencyCode.make(currency),
        originalAmountMinor: Grosze.make(origMinor.value),
        exchangeRateScaled: ExchangeRateScaled.make(rateScaled.value),
        exchangeRateTable: exchangeRateTable.trim() === "" ? "Ręczny" : exchangeRateTable.trim(),
        exchangeRateDate: rateDate,
      });
    }

    const trimmedNotes = notes.trim();

    setSubmitting(true);

    const ok = await onCreate({
      entryDate: IsoDate.make(entryDate),
      revenueDate: IsoDate.make(revenueDate),
      documentNumber: DocumentNumber.make(trimmedDoc),
      ksefNumber: trimmedKsef === "" ? null : KsefNumber.make(trimmedKsef),
      counterpartyCountryCode:
        trimmedTaxId === ""
          ? null
          : trimmedCountry === ""
            ? null
            : CountryCode.make(trimmedCountry),
      counterpartyTaxId:
        trimmedTaxId === "" ? null : CounterpartyTaxId.make(trimmedTaxId.slice(0, 50)),
      amountGrosze: Grosze.make(plnGrosze.value),
      lumpSumRate,
      notes: trimmedNotes === "" ? null : EntryNotes.make(trimmedNotes.slice(0, 256)),
      foreignCurrency,
    });

    setSubmitting(false);

    if (ok) {
      setDocumentNumber("");
      setKsefNumber("");
      setCounterpartyTaxId("");
      setOriginalAmount("");
      setExchangeRate("");
      setExchangeRateTable("");
      setExchangeRateDate("");
      setAmountPln("");
      setNotes("");
    }
  };

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 rounded-lg border bg-card p-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="grid gap-1.5">
          <Label htmlFor="rev-entry-date">Data wpisu (K_2)</Label>
          <Input
            id="rev-entry-date"
            type="date"
            value={entryDate}
            onChange={(event) => setEntryDate(event.target.value)}
            required
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="rev-date">Data przychodu (K_3)</Label>
          <Input
            id="rev-date"
            type="date"
            value={revenueDate}
            onChange={(event) => setRevenueDate(event.target.value)}
            required
          />
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="rev-doc">Numer dowodu / faktury (K_4)</Label>
          <Input
            id="rev-doc"
            placeholder="np. FV/2026/01/001"
            value={documentNumber}
            onChange={(event) => setDocumentNumber(event.target.value)}
            required
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="rev-ksef">Numer KSeF (K_5, opcjonalnie)</Label>
          <Input
            id="rev-ksef"
            className="font-mono text-xs"
            placeholder="5261040828-20260131-ABCDEF-123456-AB"
            value={ksefNumber}
            onChange={(event) => setKsefNumber(event.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="rev-country">Kraj (K_6)</Label>
          <Input
            id="rev-country"
            maxLength={2}
            placeholder="PL"
            value={countryCode}
            onChange={(event) => setCountryCode(event.target.value.toUpperCase())}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="rev-nip">NIP / ID kontrahenta (K_7)</Label>
          <Input
            id="rev-nip"
            placeholder="opcjonalnie"
            value={counterpartyTaxId}
            onChange={(event) => setCounterpartyTaxId(event.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="grid gap-1.5">
          <Label htmlFor="rev-currency">Waluta faktury</Label>
          <select
            id="rev-currency"
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
            className="h-9 rounded-md border bg-background px-2.5 text-sm"
          >
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </div>

        {isForeign ? (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor="rev-orig-amount">Kwota ({currency})</Label>
              <Input
                id="rev-orig-amount"
                className="font-mono"
                placeholder="1000,00"
                value={originalAmount}
                onChange={(event) => {
                  setOriginalAmount(event.target.value);
                  recalcPlnFromForeign(event.target.value, exchangeRate);
                }}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="rev-rate">Kurs NBP (D-1)</Label>
              <div className="flex gap-1.5">
                <Input
                  id="rev-rate"
                  className="font-mono"
                  placeholder="4,3210"
                  value={exchangeRate}
                  onChange={(event) => {
                    setExchangeRate(event.target.value);
                    recalcPlnFromForeign(originalAmount, event.target.value);
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={nbpState.waiting}
                  onClick={handleLookupNbp}
                >
                  NBP
                </Button>
              </div>
              {exchangeRateTable !== "" ? (
                <span className="text-xs text-muted-foreground">
                  {exchangeRateTable} ({exchangeRateDate})
                </span>
              ) : undefined}
            </div>
          </>
        ) : undefined}

        <div className="grid gap-1.5">
          <Label htmlFor="rev-pln">Przychód w PLN (K_8)</Label>
          <Input
            id="rev-pln"
            className="font-mono"
            placeholder="10000,00 (ujemna = korekta)"
            value={amountPln}
            onChange={(event) => setAmountPln(event.target.value)}
            required
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="rev-rate-select">Stawka ryczałtu (K_9)</Label>
          <select
            id="rev-rate-select"
            value={lumpSumRate}
            onChange={(event) => {
              const found = LUMP_SUM_RATES.find((rate) => rate === event.target.value);

              if (found !== undefined) setLumpSumRate(found);
            }}
            className="h-9 rounded-md border bg-background px-2.5 font-mono text-sm"
          >
            {LUMP_SUM_RATES.map((rate) => (
              <option key={rate} value={rate}>
                {formatLumpSumRate(rate)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4 sm:items-end">
        <div className="grid gap-1.5 sm:col-span-3">
          <Label htmlFor="rev-notes">Uwagi (K_10, opcjonalnie)</Label>
          <Input
            id="rev-notes"
            placeholder="np. opis usługi lub data otrzymania przychodu"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </div>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Zapisywanie…" : "Dodaj wpis do ewidencji"}
        </Button>
      </div>

      {validationError === undefined ? undefined : (
        <p role="alert" className="text-sm text-destructive">
          {validationError}
        </p>
      )}
    </form>
  );
};
