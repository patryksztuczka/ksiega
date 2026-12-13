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
  ZusRegime,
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
import { Input } from "@ksiega/ui/components/input";
import { Label } from "@ksiega/ui/components/label";
import { Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import type { FormEvent } from "react";

import {
  accountingFailureMessage,
  formatLumpSumRate,
  healthCalcMethodLabel,
  settlementPeriodLabel,
  zusRegimeLabel,
} from "./accounting-format.ts";

const SETTLEMENT_PERIODS: ReadonlyArray<SettlementPeriod> = ["monthly", "quarterly"];

const ZUS_REGIMES: ReadonlyArray<ZusRegime> = [
  "ulga_na_start",
  "preferential",
  "maly_zus_plus",
  "full",
];

const HEALTH_METHODS: ReadonlyArray<HealthCalcMethod> = ["progressive", "simplified"];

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
  const [zusRegime, setZusRegime] = useState<ZusRegime>(initial?.zusRegime ?? "full");

  const [voluntarySickness, setVoluntarySickness] = useState<boolean>(
    initial?.voluntarySickness ?? false,
  );

  const [accidentPercent, setAccidentPercent] = useState<string>(
    ((initial?.accidentRateBps ?? 167) / 100).toFixed(2).replace(".", ","),
  );

  const [customSocialBase, setCustomSocialBase] = useState<string>(
    initial?.customSocialBaseGrosze === null || initial?.customSocialBaseGrosze === undefined
      ? ""
      : formatGroszeDecimal(initial.customSocialBaseGrosze).replace(".", ","),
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

    const customBaseParsed =
      customSocialBase.trim() === "" ? Option.none() : parseDecimalToGrosze(customSocialBase);

    if (
      zusRegime === "maly_zus_plus" &&
      (Option.isNone(customBaseParsed) || customBaseParsed.value <= 0)
    ) {
      setValidationError(
        "Dla Małego ZUS Plus podaj miesięczną podstawę wymiaru składek społecznych.",
      );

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
      zusRegime,
      voluntarySickness,
      accidentRateBps: AccidentRateBps.make(accidentGrosze.value),
      customSocialBaseGrosze:
        Option.isSome(customBaseParsed) && customBaseParsed.value >= 0
          ? NonNegativeGrosze.make(customBaseParsed.value)
          : null,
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

  return (
    <form onSubmit={handleSubmit} className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Dane podatnika (Podmiot1 w JPK_EWP(4) i kontekst KSeF)</CardTitle>
          <CardDescription>
            Wymagane do generowania pliku JPK_EWP(4) oraz uwierzytelniania w KSeF 2.0.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="prof-nip">NIP (10 cyfr)</Label>
              <Input
                id="prof-nip"
                className="font-mono"
                placeholder="5261040828"
                value={nip}
                onChange={(event) => setNip(event.target.value)}
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="prof-first">Pierwsze imię</Label>
              <Input
                id="prof-first"
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="prof-last">Nazwisko</Label>
              <Input
                id="prof-last"
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="prof-birth">Data urodzenia</Label>
              <Input
                id="prof-birth"
                type="date"
                value={birthDate}
                onChange={(event) => setBirthDate(event.target.value)}
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="prof-email">E-mail kontaktowy (opcjonalnie)</Label>
              <Input
                id="prof-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="prof-phone">Telefon (opcjonalnie)</Label>
              <Input
                id="prof-phone"
                maxLength={16}
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="prof-us-filter">Urząd skarbowy (KodUrzedu — słownik MF)</Label>
            <div className="grid gap-2 sm:grid-cols-3">
              <Input
                id="prof-us-filter"
                placeholder="Filtruj po nazwie lub kodzie (np. Warszawa, 1435)…"
                value={officeFilter}
                onChange={(event) => setOfficeFilter(event.target.value)}
              />
              <select
                aria-label="Urząd skarbowy"
                value={taxOfficeCode}
                onChange={(event) => setTaxOfficeCode(event.target.value)}
                className="h-9 rounded-md border bg-background px-2.5 text-sm sm:col-span-2"
              >
                {filteredOffices.map((office) => (
                  <option key={office.code} value={office.code}>
                    {office.code} — {office.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Parametry ryczałtu i składek ZUS</CardTitle>
          <CardDescription>
            Wpływają na wyliczanie zaliczek, kwot przelewów ZUS, kwoty netto/brutto przy imporcie
            KSeF oraz znacznik Kasowy_PIT.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="prof-period">Rozliczanie ryczałtu</Label>
              <select
                id="prof-period"
                value={settlementPeriod}
                onChange={(event) => {
                  const found = SETTLEMENT_PERIODS.find((item) => item === event.target.value);

                  if (found !== undefined) setSettlementPeriod(found);
                }}
                className="h-9 rounded-md border bg-background px-2.5 text-sm"
              >
                {SETTLEMENT_PERIODS.map((period) => (
                  <option key={period} value={period}>
                    {settlementPeriodLabel(period)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="prof-default-rate">Domyślna stawka ryczałtu</Label>
              <select
                id="prof-default-rate"
                value={defaultRate}
                onChange={(event) => {
                  const found = LUMP_SUM_RATES.find((rate) => rate === event.target.value);

                  if (found !== undefined) setDefaultRate(found);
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

            <div className="grid gap-1.5">
              <Label htmlFor="prof-zus">Rodzaj składek ZUS</Label>
              <select
                id="prof-zus"
                value={zusRegime}
                onChange={(event) => {
                  const found = ZUS_REGIMES.find((item) => item === event.target.value);

                  if (found !== undefined) setZusRegime(found);
                }}
                className="h-9 rounded-md border bg-background px-2.5 text-sm"
              >
                {ZUS_REGIMES.map((regime) => (
                  <option key={regime} value={regime}>
                    {zusRegimeLabel(regime)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="prof-accident">Stopa wypadkowa (%)</Label>
              <Input
                id="prof-accident"
                className="font-mono"
                value={accidentPercent}
                onChange={(event) => setAccidentPercent(event.target.value)}
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="prof-health-method">Sposób opłacania składki zdrowotnej</Label>
              <select
                id="prof-health-method"
                value={healthCalcMethod}
                onChange={(event) => {
                  const found = HEALTH_METHODS.find((item) => item === event.target.value);

                  if (found !== undefined) setHealthCalcMethod(found);
                }}
                className="h-9 rounded-md border bg-background px-2.5 text-sm"
              >
                {HEALTH_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {healthCalcMethodLabel(method)}
                  </option>
                ))}
              </select>
            </div>

            {healthCalcMethod === "simplified" ? (
              <div className="grid gap-1.5">
                <Label htmlFor="prof-prior-rev">Przychód z poprzedniego roku (PLN)</Label>
                <Input
                  id="prof-prior-rev"
                  className="font-mono"
                  placeholder="150000,00"
                  value={priorYearRevenue}
                  onChange={(event) => setPriorYearRevenue(event.target.value)}
                />
              </div>
            ) : undefined}

            {zusRegime === "maly_zus_plus" ? (
              <div className="grid gap-1.5">
                <Label htmlFor="prof-custom-base">Podstawa Mały ZUS Plus (PLN)</Label>
                <Input
                  id="prof-custom-base"
                  className="font-mono"
                  placeholder="2500,00"
                  value={customSocialBase}
                  onChange={(event) => setCustomSocialBase(event.target.value)}
                />
              </div>
            ) : undefined}
          </div>

          <div className="flex flex-wrap gap-6 pt-1">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={isVatPayer}
                onCheckedChange={(checked) => setIsVatPayer(checked === true)}
              />
              Czynny podatnik VAT (przychód = netto z KSeF)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={voluntarySickness}
                onCheckedChange={(checked) => setVoluntarySickness(checked === true)}
              />
              Dobrowolna składka chorobowa (2,45%)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={cashBasisPit}
                onCheckedChange={(checked) => setCashBasisPit(checked === true)}
              />
              Kasowy PIT (znacznik Kasowy_PIT w JPK_EWP)
            </label>
          </div>
        </CardContent>
      </Card>

      {validationError === undefined ? undefined : (
        <p role="alert" className="text-sm text-destructive">
          {validationError}
        </p>
      )}
      {failure === undefined ? undefined : (
        <p role="alert" className="text-sm text-destructive">
          {failure}
        </p>
      )}
      {savedNotice ? (
        <p className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm">
          Profil podatnika został zapisany.
        </p>
      ) : undefined}

      <div className="flex justify-end">
        <Button type="submit" disabled={saveState.waiting}>
          {saveState.waiting ? "Zapisywanie…" : "Zapisz profil podatnika"}
        </Button>
      </div>
    </form>
  );
};

export const TaxpayerProfilePage = () => {
  const result = useAtomValue(taxpayerProfile);
  const profile = Option.getOrUndefined(AsyncResult.value(result));

  if (profile === undefined) {
    return <p className="text-sm text-muted-foreground">Wczytywanie profilu podatnika…</p>;
  }

  return <TaxpayerProfileForm key={profile?.nip ?? "new"} initial={profile} />;
};
