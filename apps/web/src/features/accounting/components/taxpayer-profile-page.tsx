import { useAtom, useAtomValue } from "@effect/atom-react";
import { saveTaxpayerProfile, taxpayerProfile } from "@ksiega/client-runtime/accounting";
import {
  formatGroszeDecimal,
  IsoDate,
  LUMP_SUM_RATES,
  NonNegativeGrosze,
  parseDecimalToGrosze,
} from "@ksiega/domain/accounting/money";
import type { LumpSumRate } from "@ksiega/domain/accounting/money";
import { TAX_OFFICES, TaxOfficeCode } from "@ksiega/domain/accounting/tax-offices";
import {
  AccidentRateBps,
  ContactEmail,
  ContactPhone,
  FirstName,
  isValidPolishNip,
  LastName,
  Nip,
} from "@ksiega/domain/accounting/taxpayer-profile";
import type {
  HealthCalcMethod,
  SettlementPeriod,
  TaxpayerProfile,
} from "@ksiega/domain/accounting/taxpayer-profile";
import { Button } from "@ksiega/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@ksiega/ui/components/card";
import { Checkbox } from "@ksiega/ui/components/checkbox";
import { Field } from "@ksiega/ui/components/field";
import { Input } from "@ksiega/ui/components/input";
import { Select } from "@ksiega/ui/components/select";
import { Skeleton } from "@ksiega/ui/components/skeleton";
import { Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { CalculatorIcon, UserRoundIcon } from "lucide-react";
import { useState } from "react";
import type { FormEvent, ReactNode } from "react";

import { Notice } from "../../../shared/feedback/notice.tsx";
import {
  accountingFailureMessage,
  formatLumpSumRate,
  healthCalcMethodLabel,
  settlementPeriodLabel,
} from "./accounting-format.ts";
import { AccountingPage } from "./accounting-page.tsx";
import { IconBubble } from "./stat-card.tsx";
import { ZusPeriodsCard } from "./zus-periods-card.tsx";

const SETTLEMENT_PERIODS: ReadonlyArray<SettlementPeriod> = ["monthly", "quarterly"];

const HEALTH_METHODS: ReadonlyArray<HealthCalcMethod> = ["progressive", "simplified"];

const OptionRow = ({
  title,
  children,
  checked,
  onCheckedChange,
}: {
  readonly title: string;
  readonly children: ReactNode;
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
}) => (
  <label className="flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors hover:border-foreground/30 has-[[data-state=checked]]:border-foreground/40">
    <Checkbox
      className="mt-0.5"
      checked={checked}
      onCheckedChange={(state) => onCheckedChange(state === true)}
    />
    <span className="grid gap-1">
      <span className="text-sm leading-tight font-medium">{title}</span>
      <span className="text-[13px] leading-relaxed text-muted-foreground">{children}</span>
    </span>
  </label>
);

const TaxpayerProfileForm = ({ initial }: { readonly initial: TaxpayerProfile | null }) => {
  const [nip, setNip] = useState<string>(initial?.nip ?? "");
  const [firstName, setFirstName] = useState<string>(initial?.firstName ?? "");
  const [lastName, setLastName] = useState<string>(initial?.lastName ?? "");
  const [birthDate, setBirthDate] = useState<string>(initial?.birthDate ?? "");
  const [officeFilter, setOfficeFilter] = useState("");
  const [taxOfficeCode, setTaxOfficeCode] = useState<string>(initial?.taxOfficeCode ?? "1435");
  const [email, setEmail] = useState<string>(initial?.email ?? "");
  const [phone, setPhone] = useState<string>(initial?.phone ?? "");
  const [isVatPayer, setIsVatPayer] = useState<boolean>(initial?.isVatPayer ?? true);
  const [cashBasisPit, setCashBasisPit] = useState<boolean>(initial?.cashBasisPit ?? false);

  const [settlementPeriod, setSettlementPeriod] = useState<SettlementPeriod>(
    initial?.settlementPeriod ?? "monthly",
  );

  const [defaultRate, setDefaultRate] = useState<LumpSumRate>(initial?.defaultRate ?? "12");

  const [accidentPercent, setAccidentPercent] = useState<string>(
    ((initial?.accidentRateBps ?? 167) / 100).toFixed(2).replace(".", ","),
  );

  const [healthCalcMethod, setHealthCalcMethod] = useState<HealthCalcMethod>(
    initial?.healthCalcMethod ?? "progressive",
  );

  const [priorYearRevenue, setPriorYearRevenue] = useState<string>(
    initial?.priorYearRevenueGrosze === null || initial?.priorYearRevenueGrosze === undefined
      ? ""
      : formatGroszeDecimal(initial.priorYearRevenueGrosze).replace(".", ","),
  );

  const [validationError, setValidationError] = useState<string | undefined>(undefined);
  const [savedNotice, setSavedNotice] = useState(false);

  const [saveState, save] = useAtom(saveTaxpayerProfile, { mode: "promiseExit" });

  const filteredOffices =
    officeFilter.trim() === ""
      ? TAX_OFFICES
      : TAX_OFFICES.filter(
          (office) =>
            office.code.includes(officeFilter.trim()) ||
            office.name.toLowerCase().includes(officeFilter.trim().toLowerCase()),
        );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError(undefined);
    setSavedNotice(false);

    const normalizedNip = nip.replace(/[\s-]+/gu, "");

    if (!isValidPolishNip(normalizedNip)) {
      setValidationError("Podaj poprawny 10-cyfrowy NIP (niepoprawna suma kontrolna).");

      return;
    }

    if (firstName.trim() === "" || lastName.trim() === "") {
      setValidationError("Imię i nazwisko są wymagane do nagłówka JPK_EWP(4).");

      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/u.test(birthDate)) {
      setValidationError("Data urodzenia jest wymagana w formacie RRRR-MM-DD.");

      return;
    }

    const accidentGrosze = parseDecimalToGrosze(accidentPercent);

    if (Option.isNone(accidentGrosze) || accidentGrosze.value < 67 || accidentGrosze.value > 333) {
      setValidationError("Stopa składki wypadkowej musi mieścić się w przedziale 0,67% – 3,33%.");

      return;
    }

    const priorRevParsed =
      priorYearRevenue.trim() === "" ? Option.none() : parseDecimalToGrosze(priorYearRevenue);

    if (
      healthCalcMethod === "simplified" &&
      (Option.isNone(priorRevParsed) || priorRevParsed.value < 0)
    ) {
      setValidationError("Dla uproszczonej składki zdrowotnej podaj przychód za poprzedni rok.");

      return;
    }

    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();

    if (trimmedEmail !== "" && !/^.+@.+$/u.test(trimmedEmail)) {
      setValidationError("Podaj poprawny adres e-mail albo pozostaw pole puste.");

      return;
    }

    const exit = await save({
      nip: Nip.make(normalizedNip),
      firstName: FirstName.make(firstName.trim().slice(0, 30)),
      lastName: LastName.make(lastName.trim().slice(0, 81)),
      birthDate: IsoDate.make(birthDate),
      taxOfficeCode: TaxOfficeCode.make(taxOfficeCode),
      email: trimmedEmail === "" ? null : ContactEmail.make(trimmedEmail),
      phone: trimmedPhone === "" ? null : ContactPhone.make(trimmedPhone.slice(0, 16)),
      isVatPayer,
      cashBasisPit,
      settlementPeriod,
      defaultRate,
      accidentRateBps: AccidentRateBps.make(accidentGrosze.value),
      healthCalcMethod,
      priorYearRevenueGrosze:
        Option.isSome(priorRevParsed) && priorRevParsed.value >= 0
          ? NonNegativeGrosze.make(priorRevParsed.value)
          : null,
    });

    if (Exit.isSuccess(exit)) {
      setSavedNotice(true);
    }
  };

  const failure = accountingFailureMessage(saveState);
  const selectedOffice = TAX_OFFICES.find((office) => office.code === taxOfficeCode);

  const officeOptions =
    selectedOffice === undefined || filteredOffices.includes(selectedOffice)
      ? filteredOffices
      : [selectedOffice, ...filteredOffices];

  return (
    <form onSubmit={handleSubmit} className="grid gap-5">
      <Card>
        <CardHeader className="flex items-start gap-3">
          <IconBubble icon={UserRoundIcon} />
          <div className="grid gap-1.5">
            <CardTitle>Dane podatnika</CardTitle>
            <CardDescription>
              Podmiot1 w JPK_EWP(4) i kontekst KSeF. Wymagane do generowania pliku JPK_EWP(4) oraz
              uwierzytelniania w KSeF 2.0.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="NIP (10 cyfr)" htmlFor="prof-nip">
              <Input
                id="prof-nip"
                className="font-mono"
                inputMode="numeric"
                placeholder="5261040828"
                value={nip}
                onChange={(event) => setNip(event.target.value)}
                required
              />
            </Field>
            <Field label="Pierwsze imię" htmlFor="prof-first">
              <Input
                id="prof-first"
                autoComplete="given-name"
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
                required
              />
            </Field>
            <Field label="Nazwisko" htmlFor="prof-last">
              <Input
                id="prof-last"
                autoComplete="family-name"
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
                required
              />
            </Field>
            <Field label="Data urodzenia" htmlFor="prof-birth">
              <Input
                id="prof-birth"
                type="date"
                value={birthDate}
                onChange={(event) => setBirthDate(event.target.value)}
                required
              />
            </Field>
            <Field label="E-mail kontaktowy (opcjonalnie)" htmlFor="prof-email">
              <Input
                id="prof-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>
            <Field label="Telefon (opcjonalnie)" htmlFor="prof-phone">
              <Input
                id="prof-phone"
                type="tel"
                autoComplete="tel"
                maxLength={16}
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            </Field>
          </div>

          <Field
            label="Urząd skarbowy (KodUrzedu — słownik MF)"
            htmlFor="prof-us-filter"
            hint={
              filteredOffices.length === 0
                ? "Żaden urząd nie pasuje do filtra. Wybrany urząd pozostaje bez zmian."
                : undefined
            }
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                id="prof-us-filter"
                type="search"
                placeholder="Filtruj po nazwie lub kodzie (np. Warszawa, 1435)…"
                value={officeFilter}
                onChange={(event) => setOfficeFilter(event.target.value)}
              />
              <div className="sm:col-span-2">
                <Select
                  aria-label="Urząd skarbowy"
                  value={taxOfficeCode}
                  onChange={(event) => setTaxOfficeCode(event.target.value)}
                >
                  {officeOptions.map((office) => (
                    <option key={office.code} value={office.code}>
                      {office.code} — {office.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex items-start gap-3">
          <IconBubble icon={CalculatorIcon} />
          <div className="grid gap-1.5">
            <CardTitle>Ryczałt i składki</CardTitle>
            <CardDescription>
              Wpływają na wyliczanie zaliczek, kwot przelewów ZUS, kwoty netto/brutto przy imporcie
              KSeF oraz znacznik Kasowy_PIT. Rodzaj składek ZUS ustawiasz w okresach ZUS poniżej.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Rozliczanie ryczałtu" htmlFor="prof-period">
              <Select
                id="prof-period"
                value={settlementPeriod}
                onChange={(event) => {
                  const found = SETTLEMENT_PERIODS.find((item) => item === event.target.value);

                  if (found !== undefined) setSettlementPeriod(found);
                }}
              >
                {SETTLEMENT_PERIODS.map((period) => (
                  <option key={period} value={period}>
                    {settlementPeriodLabel(period)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Domyślna stawka ryczałtu" htmlFor="prof-default-rate">
              <Select
                id="prof-default-rate"
                value={defaultRate}
                onChange={(event) => {
                  const found = LUMP_SUM_RATES.find((rate) => rate === event.target.value);

                  if (found !== undefined) setDefaultRate(found);
                }}
              >
                {LUMP_SUM_RATES.map((rate) => (
                  <option key={rate} value={rate}>
                    {formatLumpSumRate(rate)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Stopa wypadkowa (%)" htmlFor="prof-accident" hint="Od 0,67% do 3,33%.">
              <Input
                id="prof-accident"
                className="figure"
                inputMode="decimal"
                value={accidentPercent}
                onChange={(event) => setAccidentPercent(event.target.value)}
              />
            </Field>
            <Field
              label="Sposób opłacania składki zdrowotnej"
              htmlFor="prof-health-method"
              className={healthCalcMethod === "simplified" ? undefined : "sm:col-span-2"}
            >
              <Select
                id="prof-health-method"
                value={healthCalcMethod}
                onChange={(event) => {
                  const found = HEALTH_METHODS.find((item) => item === event.target.value);

                  if (found !== undefined) setHealthCalcMethod(found);
                }}
              >
                {HEALTH_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {healthCalcMethodLabel(method)}
                  </option>
                ))}
              </Select>
            </Field>
            {healthCalcMethod === "simplified" ? (
              <Field label="Przychód z poprzedniego roku (PLN)" htmlFor="prof-prior-rev">
                <Input
                  id="prof-prior-rev"
                  className="figure"
                  inputMode="decimal"
                  placeholder="150000,00"
                  value={priorYearRevenue}
                  onChange={(event) => setPriorYearRevenue(event.target.value)}
                />
              </Field>
            ) : undefined}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <OptionRow
              title="Czynny podatnik VAT"
              checked={isVatPayer}
              onCheckedChange={setIsVatPayer}
            >
              Przychodem z faktury KSeF jest kwota netto. Bez zaznaczenia liczy się kwota brutto.
            </OptionRow>
            <OptionRow title="Kasowy PIT" checked={cashBasisPit} onCheckedChange={setCashBasisPit}>
              Ustawia znacznik Kasowy_PIT w pliku JPK_EWP.
            </OptionRow>
          </div>
        </CardContent>
      </Card>

      {validationError === undefined ? undefined : <Notice tone="error">{validationError}</Notice>}
      {failure === undefined ? undefined : <Notice tone="error">{failure}</Notice>}
      {savedNotice ? <Notice tone="success">Profil podatnika został zapisany.</Notice> : undefined}

      <div className="flex justify-end">
        <Button type="submit" size="lg" disabled={saveState.waiting}>
          {saveState.waiting ? "Zapisywanie…" : "Zapisz profil podatnika"}
        </Button>
      </div>
    </form>
  );
};

export const TaxpayerProfilePage = () => {
  const result = useAtomValue(taxpayerProfile);
  const profile = Option.getOrUndefined(AsyncResult.value(result));

  return (
    <AccountingPage
      yearless
      title="Profil podatnika"
      description="Te dane trafiają do nagłówka JPK_EWP(4), sterują wyliczeniem ryczałtu i składek ZUS oraz importem z KSeF."
    >
      {profile === undefined ? (
        <div className="grid gap-5" aria-busy="true">
          <Skeleton className="h-80 rounded-3xl bg-card" />
          <Skeleton className="h-72 rounded-3xl bg-card" />
        </div>
      ) : (
        <>
          <TaxpayerProfileForm key={profile?.nip ?? "new"} initial={profile} />
          <ZusPeriodsCard />
        </>
      )}
    </AccountingPage>
  );
};
