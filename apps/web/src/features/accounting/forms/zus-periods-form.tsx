import { useAtom } from "@effect/atom-react";
import { effectTsResolver } from "@hookform/resolvers/effect-ts";
import { replaceZusPeriods } from "@ksiega/client-runtime/accounting";
import { IsoDate } from "@ksiega/domain/accounting/money";
import { suggestZusPeriods } from "@ksiega/domain/accounting/zus-period";
import type { ZusPeriod } from "@ksiega/domain/accounting/zus-period";
import { Badge } from "@ksiega/ui/components/badge";
import { Button } from "@ksiega/ui/components/button";
import { Checkbox } from "@ksiega/ui/components/checkbox";
import { Field } from "@ksiega/ui/components/field";
import { Input } from "@ksiega/ui/components/input";
import { Select } from "@ksiega/ui/components/select";
import { Exit, Schema } from "effect";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { Controller, useFieldArray, useForm, useFormState, useWatch } from "react-hook-form";

import { Notice } from "../../../shared/feedback/notice.tsx";
import {
  accountingFailureMessage,
  ZUS_REGIMES,
  zusRegimeLabel,
} from "../components/accounting-format.ts";
import { toZusPeriodRow, ZusPeriodsForm } from "./zus-periods-form.schema.ts";
import type { ZusPeriodsFormInput, ZusPeriodsFormValues } from "./zus-periods-form.schema.ts";

const isIsoDate = Schema.is(IsoDate);

const EMPTY_ROW = {
  regime: "full",
  startDate: "",
  endDate: "",
  voluntarySickness: false,
  customSocialBasePln: "",
} as const;

const toFormValues = (periods: ReadonlyArray<ZusPeriod>): ZusPeriodsFormValues => ({
  periods: periods.map(toZusPeriodRow),
});

const FieldError = ({ message }: { readonly message: string | undefined }) =>
  message === undefined ? undefined : (
    <p role="alert" className="text-xs font-medium text-destructive">
      {message}
    </p>
  );

const SuggestPeriods = ({
  initialStartDate,
  onSuggest,
}: {
  readonly initialStartDate: string;
  readonly onSuggest: (
    businessStartDate: IsoDate,
    ulgaNaStart: boolean,
    preferential: boolean,
  ) => void;
}) => {
  const [businessStartDate, setBusinessStartDate] = useState(initialStartDate);
  const [ulgaNaStart, setUlgaNaStart] = useState(false);
  const [preferential, setPreferential] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  return (
    <div className="grid gap-4 rounded-2xl bg-secondary p-4">
      <p className="text-sm font-semibold">Zaproponuj okresy od daty rozpoczęcia</p>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,13rem)_1fr_auto] lg:items-end">
        <Field label="Data rozpoczęcia działalności" htmlFor="zus-suggest-start">
          <Input
            id="zus-suggest-start"
            type="date"
            value={businessStartDate}
            onChange={(event) => setBusinessStartDate(event.target.value)}
          />
        </Field>
        <div className="flex flex-wrap gap-x-6 gap-y-3 lg:pb-2.5">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm">
            <Checkbox
              checked={ulgaNaStart}
              onCheckedChange={(checked) => setUlgaNaStart(checked === true)}
            />
            Korzystałem z ulgi na start
          </label>
          <label className="flex cursor-pointer items-center gap-2.5 text-sm">
            <Checkbox
              checked={preferential}
              onCheckedChange={(checked) => setPreferential(checked === true)}
            />
            Korzystałem z preferencyjnego ZUS
          </label>
        </div>
        <Button
          type="button"
          onClick={() => {
            if (!isIsoDate(businessStartDate)) {
              setError("Podaj datę rozpoczęcia działalności, aby zaproponować okresy.");

              return;
            }

            setError(undefined);
            onSuggest(businessStartDate, ulgaNaStart, preferential);
          }}
        >
          Zaproponuj okresy
        </Button>
      </div>
      <FieldError message={error} />
    </div>
  );
};

export const ZusPeriodsEditor = ({ initial }: { readonly initial: ReadonlyArray<ZusPeriod> }) => {
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveState, save] = useAtom(replaceZusPeriods, { mode: "promiseExit" });

  const form = useForm<ZusPeriodsFormValues, unknown, ZusPeriodsFormInput>({
    resolver: effectTsResolver(ZusPeriodsForm),
    defaultValues: toFormValues(initial),
  });

  const { fields, append, remove, replace } = useFieldArray({
    control: form.control,
    name: "periods",
  });

  const rows = useWatch({ control: form.control, name: "periods" });
  const { errors, isSubmitting } = useFormState({ control: form.control });

  const onSubmit = form.handleSubmit(async (input) => {
    setSavedNotice(false);

    const exit = await save(input);

    if (Exit.isSuccess(exit)) {
      form.reset(toFormValues(exit.value));
      setSavedNotice(true);
    }
  });

  const failure = accountingFailureMessage(saveState);

  return (
    <form noValidate onSubmit={onSubmit} className="grid gap-5">
      <SuggestPeriods
        initialStartDate={initial[0]?.startDate ?? ""}
        onSuggest={(businessStartDate, ulgaNaStart, preferential) => {
          setSavedNotice(false);
          replace(
            suggestZusPeriods(businessStartDate, { ulgaNaStart, preferential }).map(toZusPeriodRow),
          );
        }}
      />

      {fields.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Brak okresów ZUS. Dodaj okres albo zaproponuj okresy od daty rozpoczęcia działalności.
        </p>
      ) : (
        <ol className="grid gap-3">
          {fields.map((field, index) => {
            const rowErrors = errors.periods?.[index];
            const isMalyZusPlus = rows[index]?.regime === "maly_zus_plus";
            const id = (name: string) => `zus-period-${String(index)}-${name}`;

            return (
              <li
                key={field.id}
                aria-label={`Okres ZUS ${String(index + 1)}`}
                className="grid gap-4 rounded-2xl border p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <Badge>Okres {index + 1}</Badge>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="text-muted-foreground hover:text-destructive"
                    aria-label={`Usuń okres ${String(index + 1)}`}
                    onClick={() => remove(index)}
                  >
                    <Trash2Icon aria-hidden="true" />
                  </Button>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Rodzaj" htmlFor={id("regime")}>
                    <Select
                      id={id("regime")}
                      {...form.register(`periods.${index}.regime`, {
                        onChange: (event: { target: { value: string } }) => {
                          if (event.target.value !== "maly_zus_plus") {
                            form.setValue(`periods.${index}.customSocialBasePln`, "");
                          }
                        },
                      })}
                    >
                      {ZUS_REGIMES.map((regime) => (
                        <option key={regime} value={regime}>
                          {zusRegimeLabel(regime)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field
                    label="Od"
                    htmlFor={id("start")}
                    error={
                      rowErrors?.startDate === undefined ? undefined : "Podaj datę początku okresu."
                    }
                  >
                    <Input
                      id={id("start")}
                      type="date"
                      aria-invalid={rowErrors?.startDate !== undefined}
                      {...form.register(`periods.${index}.startDate`)}
                    />
                  </Field>
                  <Field
                    label="Do (puste = bezterminowo)"
                    htmlFor={id("end")}
                    error={
                      rowErrors?.endDate === undefined
                        ? undefined
                        : "Podaj poprawną datę końca albo zostaw pole puste."
                    }
                  >
                    <Input
                      id={id("end")}
                      type="date"
                      aria-invalid={rowErrors?.endDate !== undefined}
                      {...form.register(`periods.${index}.endDate`)}
                    />
                  </Field>
                  {isMalyZusPlus ? (
                    <Field
                      label="Podstawa Mały ZUS Plus (PLN)"
                      htmlFor={id("base")}
                      error={
                        rowErrors?.customSocialBasePln === undefined
                          ? undefined
                          : "Podaj miesięczną podstawę Małego ZUS Plus w złotych, większą od zera."
                      }
                    >
                      <Input
                        id={id("base")}
                        className="figure"
                        inputMode="decimal"
                        placeholder="2500,00"
                        aria-invalid={rowErrors?.customSocialBasePln !== undefined}
                        {...form.register(`periods.${index}.customSocialBasePln`)}
                      />
                    </Field>
                  ) : undefined}
                </div>

                <Controller
                  control={form.control}
                  name={`periods.${index}.voluntarySickness`}
                  render={({ field: checkbox }) => (
                    <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                      <Checkbox
                        checked={checkbox.value}
                        onCheckedChange={(checked) => checkbox.onChange(checked === true)}
                      />
                      Dobrowolne chorobowe (2,45%)
                    </label>
                  )}
                />

                <FieldError
                  message={
                    rowErrors?.message === undefined
                      ? undefined
                      : "Okres nie może kończyć się przed dniem, w którym się zaczyna."
                  }
                />
              </li>
            );
          })}
        </ol>
      )}

      {failure === undefined ? undefined : <Notice tone="error">{failure}</Notice>}
      {savedNotice ? <Notice tone="success">Okresy ZUS zostały zapisane.</Notice> : undefined}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            setSavedNotice(false);
            append({ ...EMPTY_ROW });
          }}
        >
          <PlusIcon aria-hidden="true" />
          Dodaj okres
        </Button>
        <Button type="submit" disabled={isSubmitting || saveState.waiting}>
          {isSubmitting || saveState.waiting ? "Zapisywanie…" : "Zapisz okresy ZUS"}
        </Button>
      </div>
    </form>
  );
};
