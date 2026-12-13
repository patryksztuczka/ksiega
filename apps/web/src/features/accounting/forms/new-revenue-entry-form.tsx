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
import { Checkbox } from "@ksiega/ui/components/checkbox";
import { Field } from "@ksiega/ui/components/field";
import { Input } from "@ksiega/ui/components/input";
import { Select } from "@ksiega/ui/components/select";
import { SheetBody, SheetClose, SheetFooter } from "@ksiega/ui/components/sheet";
import { Cause, Exit, Option } from "effect";
import { useState } from "react";
import type { FormEvent, ReactNode } from "react";

import { Notice } from "../../../shared/feedback/notice.tsx";
import {
  describeAccountingError,
  formatLumpSumRate,
  formatRateScaled,
  todayIsoDate,
} from "../components/accounting-format.ts";

const CURRENCIES = ["PLN", "EUR", "USD", "GBP", "CHF"] as const;

interface NewRevenueEntryFormProps {
  readonly defaultRate: LumpSumRate;
  readonly failure?: string | undefined;
  readonly onCreate: (input: NewRevenueEntry) => Promise<boolean>;
  readonly onDone?: () => void;
}

const FormSection = ({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) => (
  <fieldset className="grid gap-4">
    <legend className="mb-4 text-sm font-semibold">{title}</legend>
    <div className="grid gap-4 sm:grid-cols-2">{children}</div>
  </fieldset>
);

export const NewRevenueEntryForm = ({
  defaultRate,
  failure,
  onCreate,
  onDone,
}: NewRevenueEntryFormProps) => {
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
  const [addAnother, setAddAnother] = useState(false);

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

      if (!addAnother) onDone?.();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
      <SheetBody className="grid content-start gap-7">
        <FormSection title="Dokument">
          <Field label="Data wpisu (K_2)" htmlFor="rev-entry-date">
            <Input
              id="rev-entry-date"
              type="date"
              value={entryDate}
              onChange={(event) => setEntryDate(event.target.value)}
              required
            />
          </Field>
          <Field label="Data przychodu (K_3)" htmlFor="rev-date">
            <Input
              id="rev-date"
              type="date"
              value={revenueDate}
              onChange={(event) => setRevenueDate(event.target.value)}
              required
            />
          </Field>
          <Field label="Numer dowodu / faktury (K_4)" htmlFor="rev-doc" className="sm:col-span-2">
            <Input
              id="rev-doc"
              placeholder="np. FV/2026/01/001"
              value={documentNumber}
              onChange={(event) => setDocumentNumber(event.target.value)}
              required
            />
          </Field>
          <Field label="Numer KSeF (K_5, opcjonalnie)" htmlFor="rev-ksef" className="sm:col-span-2">
            <Input
              id="rev-ksef"
              className="font-mono text-xs md:text-xs"
              placeholder="5261040828-20260131-ABCDEF-123456-AB"
              value={ksefNumber}
              onChange={(event) => setKsefNumber(event.target.value)}
            />
          </Field>
        </FormSection>

        <FormSection title="Kwota i stawka">
          <Field label="Waluta faktury" htmlFor="rev-currency" className="sm:col-span-2">
            <Select
              id="rev-currency"
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
            >
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </Select>
          </Field>

          {isForeign ? (
            <>
              <Field label={`Kwota (${currency})`} htmlFor="rev-orig-amount">
                <Input
                  id="rev-orig-amount"
                  className="figure"
                  inputMode="decimal"
                  placeholder="1000,00"
                  value={originalAmount}
                  onChange={(event) => {
                    setOriginalAmount(event.target.value);
                    recalcPlnFromForeign(event.target.value, exchangeRate);
                  }}
                />
              </Field>
              <Field
                label="Kurs NBP (D-1)"
                htmlFor="rev-rate"
                hint={
                  exchangeRateTable === ""
                    ? "Średni kurs z dnia roboczego przed datą przychodu."
                    : `${exchangeRateTable} (${exchangeRateDate})`
                }
              >
                <div className="flex gap-2">
                  <Input
                    id="rev-rate"
                    className="figure"
                    inputMode="decimal"
                    placeholder="4,3210"
                    value={exchangeRate}
                    onChange={(event) => {
                      setExchangeRate(event.target.value);
                      recalcPlnFromForeign(originalAmount, event.target.value);
                    }}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    aria-busy={nbpState.waiting}
                    disabled={nbpState.waiting}
                    onClick={handleLookupNbp}
                  >
                    NBP
                  </Button>
                </div>
              </Field>
            </>
          ) : undefined}

          <Field
            label="Przychód w PLN (K_8)"
            htmlFor="rev-pln"
            hint="Kwota ujemna oznacza korektę."
          >
            <Input
              id="rev-pln"
              className="figure"
              inputMode="decimal"
              placeholder="10000,00"
              value={amountPln}
              onChange={(event) => setAmountPln(event.target.value)}
              required
            />
          </Field>
          <Field label="Stawka ryczałtu (K_9)" htmlFor="rev-rate-select">
            <Select
              id="rev-rate-select"
              value={lumpSumRate}
              onChange={(event) => {
                const found = LUMP_SUM_RATES.find((rate) => rate === event.target.value);

                if (found !== undefined) setLumpSumRate(found);
              }}
            >
              {LUMP_SUM_RATES.map((rate) => (
                <option key={rate} value={rate}>
                  {formatLumpSumRate(rate)}
                </option>
              ))}
            </Select>
          </Field>
        </FormSection>

        <FormSection title="Kontrahent i uwagi">
          <Field label="Kraj (K_6)" htmlFor="rev-country">
            <Input
              id="rev-country"
              maxLength={2}
              placeholder="PL"
              value={countryCode}
              onChange={(event) => setCountryCode(event.target.value.toUpperCase())}
            />
          </Field>
          <Field label="NIP / ID kontrahenta (K_7)" htmlFor="rev-nip">
            <Input
              id="rev-nip"
              className="font-mono"
              placeholder="opcjonalnie"
              value={counterpartyTaxId}
              onChange={(event) => setCounterpartyTaxId(event.target.value)}
            />
          </Field>
          <Field label="Uwagi (K_10, opcjonalnie)" htmlFor="rev-notes" className="sm:col-span-2">
            <Input
              id="rev-notes"
              placeholder="np. opis usługi lub data otrzymania przychodu"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
        </FormSection>

        {validationError === undefined ? undefined : (
          <Notice tone="error">{validationError}</Notice>
        )}
        {failure === undefined ? undefined : <Notice tone="error">{failure}</Notice>}
      </SheetBody>

      <SheetFooter>
        <label className="mr-auto flex cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox
            checked={addAnother}
            onCheckedChange={(checked) => setAddAnother(checked === true)}
          />
          Dodaj kolejny wpis
        </label>
        <SheetClose asChild>
          <Button type="button" variant="secondary">
            Anuluj
          </Button>
        </SheetClose>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Zapisywanie…" : "Dodaj wpis do ewidencji"}
        </Button>
      </SheetFooter>
    </form>
  );
};
