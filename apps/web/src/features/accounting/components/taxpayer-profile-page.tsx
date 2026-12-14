import { useAtom } from "@effect/atom-react";
import { saveTaxpayerProfile, taxpayerProfile } from "@ksiega/client-runtime/accounting";
import { TAX_OFFICES } from "@ksiega/domain/accounting/tax-offices";
import { parsePkdCode } from "@ksiega/domain/accounting/taxpayer-profile";
import type {
  HealthCalcMethod,
  SettlementPeriod,
  TaxpayerProfile,
  TaxpayerProfileInput,
} from "@ksiega/domain/accounting/taxpayer-profile";
import { ChipInput } from "@ksiega/ui/components/chip-input";
import { Combobox } from "@ksiega/ui/components/combobox";
import { DatePicker } from "@ksiega/ui/components/date-picker";
import { Input } from "@ksiega/ui/components/input";
import { SegmentedControl } from "@ksiega/ui/components/segmented-control";
import { Select } from "@ksiega/ui/components/select";
import { settingLabelId, SettingRow, SettingsSection } from "@ksiega/ui/components/settings";
import { Skeleton } from "@ksiega/ui/components/skeleton";
import { Switch } from "@ksiega/ui/components/switch";
import { cn } from "@ksiega/ui/lib/utils";
import { DateTime, Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import type { ComponentProps } from "react";

import { useCachedAtomValue } from "../../../shared/data/use-cached-atom-value.ts";
import { Notice } from "../../../shared/feedback/notice.tsx";
import { AutosaveIndicator } from "../../../shared/forms/autosave-indicator.tsx";
import type { AutosaveIndicatorState } from "../../../shared/forms/autosave-indicator.tsx";
import { useAutosave } from "../../../shared/forms/use-autosave.ts";
import {
  accountingFailureMessage,
  LUMP_SUM_RATE_OPTIONS,
  settlementPeriodLabel,
} from "./accounting-format.ts";
import { AccountingPage } from "./accounting-page.tsx";
import { enterOtherPkdCodes } from "./pkd-codes-entry.ts";
import { draftOfTaxpayerProfile, resolveTaxpayerProfileDraft } from "./taxpayer-profile-draft.ts";
import type { TaxpayerProfileDraft, TaxpayerProfileField } from "./taxpayer-profile-draft.ts";
import { ZusPeriodsCard } from "./zus-periods-card.tsx";

const AUTOSAVE_DELAY_MS = 600;

const SETTLEMENT_PERIODS: ReadonlyArray<SettlementPeriod> = ["monthly", "quarterly"];

const SETTLEMENT_PERIOD_OPTIONS = SETTLEMENT_PERIODS.map((period) => ({
  value: period,
  label: settlementPeriodLabel(period),
}));

const HEALTH_METHOD_OPTIONS: ReadonlyArray<{
  readonly value: HealthCalcMethod;
  readonly label: string;
}> = [
  { value: "progressive", label: "Progresywna" },
  { value: "simplified", label: "Uproszczona" },
];

const HEALTH_METHOD_HINTS = {
  progressive: "Liczona od przychodu narastająco w bieżącym roku.",
  simplified: "Liczona od przychodu z poprzedniego roku.",
} satisfies Record<HealthCalcMethod, string>;

const TAX_OFFICE_OPTIONS = TAX_OFFICES.map((office) => ({
  value: office.code,
  label: office.name,
  hint: office.code,
}));

const FIELDS = {
  nip: { id: "prof-nip", name: "NIP" },
  firstName: { id: "prof-first", name: "imię" },
  lastName: { id: "prof-last", name: "nazwisko" },
  birthDate: { id: "prof-birth", name: "data urodzenia" },
  taxOfficeCode: { id: "prof-us", name: "urząd skarbowy" },
  email: { id: "prof-email", name: "e-mail" },
  phone: { id: "prof-phone", name: "telefon" },
  mainPkdCode: { id: "prof-pkd-main", name: "główny kod PKD" },
  otherPkdCodes: { id: "prof-pkd-other", name: "pozostałe kody PKD" },
  accidentPercent: { id: "prof-accident", name: "stopa wypadkowa" },
  priorYearRevenue: { id: "prof-prior-rev", name: "przychód z poprzedniego roku" },
} satisfies Record<TaxpayerProfileField, { readonly id: string; readonly name: string }>;

const ALL_FIELDS: ReadonlyArray<TaxpayerProfileField> = [
  "nip",
  "firstName",
  "lastName",
  "birthDate",
  "taxOfficeCode",
  "email",
  "phone",
  "mainPkdCode",
  "otherPkdCodes",
  "accidentPercent",
  "priorYearRevenue",
];

const NAMED_FIELDS_LIMIT = 2;

const namesOf = (fields: ReadonlyArray<TaxpayerProfileField>): string => {
  const named = fields.slice(0, NAMED_FIELDS_LIMIT).map((field) => FIELDS[field].name);
  const rest = fields.length - named.length;

  return rest > 0 ? `${named.join(", ")} +${String(rest)}` : named.join(", ");
};

const fingerprintOf = (input: TaxpayerProfileInput | undefined): string | undefined =>
  input === undefined ? undefined : JSON.stringify(input);

const SuffixInput = ({
  suffix,
  className,
  ...props
}: ComponentProps<typeof Input> & { readonly suffix: string }) => (
  <div className="relative">
    <Input className={cn("figure pr-11", className)} inputMode="decimal" {...props} />
    <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm text-muted-foreground">
      {suffix}
    </span>
  </div>
);

interface TaxpayerProfileFormProps {
  readonly initial: TaxpayerProfile | null;
  readonly onEdited: () => void;
}

const TaxpayerProfileForm = ({ initial, onEdited }: TaxpayerProfileFormProps) => {
  const [draft, setDraft] = useState(() => draftOfTaxpayerProfile(initial));
  const [otherPkdEntry, setOtherPkdEntry] = useState("");
  const [otherPkdEntryError, setOtherPkdEntryError] = useState<string | undefined>(undefined);
  const [touched, setTouched] = useState<ReadonlySet<TaxpayerProfileField>>(() => new Set());
  const [edited, setEdited] = useState(false);

  const [savedFingerprint] = useState(() =>
    fingerprintOf(resolveTaxpayerProfileDraft(draftOfTaxpayerProfile(initial)).input),
  );

  const [saveState, save] = useAtom(saveTaxpayerProfile, { mode: "promiseExit" });

  const { input, errors } = resolveTaxpayerProfileDraft(draft);

  const autosave = useAutosave({
    input,
    fingerprint: fingerprintOf(input),
    savedFingerprint,
    delayMs: AUTOSAVE_DELAY_MS,
    save: async (next: TaxpayerProfileInput, delayMs: number) =>
      Exit.isSuccess(await save({ input: next, delayMs })),
  });

  const set = <Field extends keyof TaxpayerProfileDraft>(
    field: Field,
    value: TaxpayerProfileDraft[Field],
  ) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setEdited(true);
    onEdited();
  };

  const setNow = <Field extends keyof TaxpayerProfileDraft>(
    field: Field,
    value: TaxpayerProfileDraft[Field],
  ) => {
    set(field, value);
    autosave.saveNow();
  };

  const touch = (field: TaxpayerProfileField) => {
    setTouched((current) => new Set(current).add(field));
    autosave.flush();
  };

  const errorOf = (field: TaxpayerProfileField): string | undefined =>
    touched.has(field) ? errors.get(field) : undefined;

  const textField = (
    field: "nip" | "firstName" | "lastName" | "email" | "phone" | "accidentPercent",
  ) => ({
    id: FIELDS[field].id,
    value: draft[field],
    "aria-invalid": errorOf(field) !== undefined,
    onChange: (event: { readonly target: { readonly value: string } }) => {
      set(field, event.target.value);
    },
    onBlur: () => {
      touch(field);
    },
  });

  const mainPkdCode = Option.getOrNull(parsePkdCode(draft.mainPkdCode));

  const enterOtherCodes = (text: string) => {
    const entry = enterOtherPkdCodes(draft.otherPkdCodes, mainPkdCode, text);

    setOtherPkdEntry(entry.draft);
    setOtherPkdEntryError(entry.error);

    if (entry.codes.length !== draft.otherPkdCodes.length) setNow("otherPkdCodes", entry.codes);
  };

  const showBlocked = () => {
    const first = ALL_FIELDS.find((field) => errors.has(field));

    setTouched(new Set(ALL_FIELDS));

    if (first !== undefined) document.querySelector<HTMLElement>(`#${FIELDS[first].id}`)?.focus();
  };

  const blocked = input === undefined && edited;
  const otherPkdError = otherPkdEntryError ?? errors.get("otherPkdCodes");

  const indicatorState = (): AutosaveIndicatorState => {
    if (autosave.status === "saving" || autosave.status === "failed") return autosave.status;

    return blocked ? "blocked" : autosave.status;
  };

  return (
    <div className="grid grid-cols-1 gap-10">
      {initial === null && !edited ? (
        <Notice>
          Podaj NIP, imię, nazwisko, datę urodzenia i urząd skarbowy. Profil zapisze się sam, bez
          przycisku.
        </Notice>
      ) : undefined}

      <SettingsSection
        title="Dane podatnika"
        description="Trafiają do nagłówka pliku JPK_EWP i identyfikują Cię w KSeF."
      >
        <SettingRow label="NIP" htmlFor={FIELDS.nip.id} error={errorOf("nip")}>
          <Input
            {...textField("nip")}
            className="font-mono"
            inputMode="numeric"
            autoComplete="off"
          />
        </SettingRow>
        <SettingRow label="Imię" htmlFor={FIELDS.firstName.id} error={errorOf("firstName")}>
          <Input {...textField("firstName")} autoComplete="given-name" maxLength={30} />
        </SettingRow>
        <SettingRow label="Nazwisko" htmlFor={FIELDS.lastName.id} error={errorOf("lastName")}>
          <Input {...textField("lastName")} autoComplete="family-name" maxLength={81} />
        </SettingRow>
        <SettingRow
          label="Data urodzenia"
          htmlFor={FIELDS.birthDate.id}
          error={errorOf("birthDate")}
        >
          <DatePicker
            id={FIELDS.birthDate.id}
            value={draft.birthDate}
            aria-invalid={errorOf("birthDate") !== undefined}
            onValueChange={(value) => {
              setNow("birthDate", value);
              touch("birthDate");
            }}
          />
        </SettingRow>
        <SettingRow
          label="Urząd skarbowy"
          htmlFor={FIELDS.taxOfficeCode.id}
          hint="Właściwy dla Twojego miejsca zamieszkania."
          error={errorOf("taxOfficeCode")}
        >
          <Combobox
            id={FIELDS.taxOfficeCode.id}
            value={draft.taxOfficeCode}
            aria-invalid={errorOf("taxOfficeCode") !== undefined}
            onValueChange={(value) => {
              setNow("taxOfficeCode", value);
            }}
            options={TAX_OFFICE_OPTIONS}
            placeholder="Wybierz urząd"
            searchPlaceholder="Szukaj po nazwie lub kodzie, np. Warszawa, 1435"
            emptyLabel="Żaden urząd nie pasuje do wyszukiwania."
          />
        </SettingRow>
      </SettingsSection>

      <SettingsSection
        title="Kontakt"
        description="Opcjonalnie. Trafia do pliku JPK_EWP, żeby urząd mógł się z Tobą skontaktować."
      >
        <SettingRow label="E-mail" htmlFor={FIELDS.email.id} error={errorOf("email")}>
          <Input {...textField("email")} type="email" autoComplete="email" />
        </SettingRow>
        <SettingRow label="Telefon" htmlFor={FIELDS.phone.id} error={errorOf("phone")}>
          <Input {...textField("phone")} type="tel" autoComplete="tel" maxLength={16} />
        </SettingRow>
      </SettingsSection>

      <SettingsSection
        title="Działalność"
        description="Kody PKD z Twojego wpisu w CEIDG. Opcjonalnie."
      >
        <SettingRow
          label="Główny kod PKD"
          htmlFor={FIELDS.mainPkdCode.id}
          hint="Przeważająca działalność, na przykład 62.01.Z."
          error={errorOf("mainPkdCode")}
        >
          <Input
            id={FIELDS.mainPkdCode.id}
            className="font-mono"
            autoComplete="off"
            placeholder="62.01.Z"
            value={draft.mainPkdCode}
            aria-invalid={errorOf("mainPkdCode") !== undefined}
            onChange={(event) => {
              set("mainPkdCode", event.target.value);
              setOtherPkdEntryError(undefined);
            }}
            onBlur={() => {
              if (mainPkdCode !== null) set("mainPkdCode", mainPkdCode);

              touch("mainPkdCode");
            }}
          />
        </SettingRow>
        <SettingRow
          layout="stacked"
          label="Pozostałe kody PKD"
          htmlFor={FIELDS.otherPkdCodes.id}
          hint="Wpisz kod i naciśnij Enter albo przecinek. Możesz też wkleić całą listę."
          error={otherPkdError}
        >
          <ChipInput
            id={FIELDS.otherPkdCodes.id}
            className="font-mono"
            placeholder={draft.otherPkdCodes.length === 0 ? "62.02.Z" : undefined}
            values={draft.otherPkdCodes}
            draft={otherPkdEntry}
            aria-invalid={otherPkdError !== undefined}
            onDraftChange={(text) => {
              setOtherPkdEntry(text);
              setOtherPkdEntryError(undefined);
            }}
            onCommit={enterOtherCodes}
            onRemove={(code) => {
              setNow(
                "otherPkdCodes",
                draft.otherPkdCodes.filter((other) => other !== code),
              );
              setOtherPkdEntryError(undefined);
            }}
            removeLabel={(code) => `Usuń kod ${code}`}
          />
        </SettingRow>
      </SettingsSection>

      <SettingsSection
        title="Ryczałt i VAT"
        description="Od tych ustawień zależą zaliczki na ryczałt i kwota przychodu z faktur KSeF."
      >
        <SettingRow
          label="Rozliczanie ryczałtu"
          htmlFor="prof-period"
          hint="Jak często wpłacasz ryczałt do urzędu skarbowego."
        >
          <SegmentedControl
            id="prof-period"
            aria-labelledby={settingLabelId("prof-period")}
            value={draft.settlementPeriod}
            onValueChange={(value) => {
              setNow("settlementPeriod", value);
            }}
            options={SETTLEMENT_PERIOD_OPTIONS}
          />
        </SettingRow>
        <SettingRow
          label="Domyślna stawka ryczałtu"
          htmlFor="prof-default-rate"
          hint="Podpowiadana przy nowym wpisie i przy imporcie z KSeF."
        >
          <Select
            id="prof-default-rate"
            value={draft.defaultRate}
            onValueChange={(value) => {
              setNow("defaultRate", value);
            }}
            options={LUMP_SUM_RATE_OPTIONS}
          />
        </SettingRow>
        <SettingRow
          layout="inline"
          label="Czynny podatnik VAT"
          htmlFor="prof-vat"
          hint="Przychodem z faktury KSeF jest kwota netto. Po wyłączeniu liczy się kwota brutto."
        >
          <Switch
            id="prof-vat"
            checked={draft.isVatPayer}
            onCheckedChange={(checked) => {
              setNow("isVatPayer", checked);
            }}
          />
        </SettingRow>
        <SettingRow
          layout="inline"
          label="Kasowy PIT"
          htmlFor="prof-cash"
          hint="Dodaje znacznik Kasowy_PIT do pliku JPK_EWP."
        >
          <Switch
            id="prof-cash"
            checked={draft.cashBasisPit}
            onCheckedChange={(checked) => {
              setNow("cashBasisPit", checked);
            }}
          />
        </SettingRow>
      </SettingsSection>

      <SettingsSection
        title="Składki"
        description="Stopa wypadkowa i sposób liczenia składki zdrowotnej. Rodzaj składek społecznych wynika z tytułów ubezpieczenia ZUS poniżej."
      >
        <SettingRow
          label="Stopa wypadkowa"
          htmlFor={FIELDS.accidentPercent.id}
          hint="Od 0,67 do 3,33%."
          error={errorOf("accidentPercent")}
        >
          <SuffixInput {...textField("accidentPercent")} suffix="%" />
        </SettingRow>
        <SettingRow
          label="Składka zdrowotna"
          htmlFor="prof-health-method"
          hint={HEALTH_METHOD_HINTS[draft.healthCalcMethod]}
        >
          <SegmentedControl
            id="prof-health-method"
            aria-labelledby={settingLabelId("prof-health-method")}
            value={draft.healthCalcMethod}
            onValueChange={(value) => {
              setNow("healthCalcMethod", value);
            }}
            options={HEALTH_METHOD_OPTIONS}
          />
        </SettingRow>
        {draft.healthCalcMethod === "simplified" ? (
          <SettingRow
            label="Przychód z poprzedniego roku"
            htmlFor={FIELDS.priorYearRevenue.id}
            hint="Od niego zależy próg składki zdrowotnej."
            error={errorOf("priorYearRevenue")}
          >
            <SuffixInput
              id={FIELDS.priorYearRevenue.id}
              placeholder="150000,00"
              suffix="zł"
              value={draft.priorYearRevenue}
              aria-invalid={errorOf("priorYearRevenue") !== undefined}
              onChange={(event) => {
                set("priorYearRevenue", event.target.value);
              }}
              onBlur={() => {
                touch("priorYearRevenue");
              }}
            />
          </SettingRow>
        ) : undefined}
      </SettingsSection>

      <AutosaveIndicator
        state={indicatorState()}
        blockedBy={namesOf(ALL_FIELDS.filter((field) => errors.has(field)))}
        failure={accountingFailureMessage(saveState)}
        onShowBlocked={showBlocked}
        onRetry={autosave.retry}
      />
    </div>
  );
};

const SectionSkeleton = ({ rows }: { readonly rows: number }) => (
  <div className="grid grid-cols-1 gap-x-10 gap-y-4 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]">
    <div className="grid content-start gap-2 px-1 lg:pt-4">
      <Skeleton className="h-6 w-40 bg-card" />
      <Skeleton className="h-4 w-56 bg-card" />
    </div>
    <Skeleton className="rounded-3xl bg-card" style={{ height: `${String(rows * 4.25)}rem` }} />
  </div>
);

export const TaxpayerProfilePage = () => {
  const result = useCachedAtomValue(taxpayerProfile);
  const profile = Option.getOrUndefined(AsyncResult.value(result));
  const [editedVersion, setEditedVersion] = useState<string | undefined>(undefined);
  const version = profile ? DateTime.formatIso(profile.updatedAt) : "new";

  return (
    <AccountingPage
      yearless
      title="Profil podatnika"
      description="Dane do pliku JPK_EWP oraz ustawienia ryczałtu i składek. Zmiany zapisują się same."
    >
      <div className="grid grid-cols-1 gap-10 pt-2 pb-16">
        {profile === undefined ? (
          <div className="grid grid-cols-1 gap-10" aria-busy="true">
            <SectionSkeleton rows={5} />
            <SectionSkeleton rows={2} />
            <SectionSkeleton rows={4} />
          </div>
        ) : (
          <>
            <TaxpayerProfileForm
              key={editedVersion ?? version}
              initial={profile}
              onEdited={() => {
                setEditedVersion((current) => current ?? version);
              }}
            />
            <ZusPeriodsCard />
          </>
        )}
      </div>
    </AccountingPage>
  );
};
