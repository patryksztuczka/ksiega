import { useAtom } from "@effect/atom-react";
import { effectTsResolver } from "@hookform/resolvers/effect-ts";
import { replaceZusPeriods } from "@ksiega/client-runtime/accounting";
import { IsoDate } from "@ksiega/domain/accounting/money";
import { suggestZusPeriods } from "@ksiega/domain/accounting/zus-period";
import type { ZusPeriod } from "@ksiega/domain/accounting/zus-period";
import { Button } from "@ksiega/ui/components/button";
import { Checkbox } from "@ksiega/ui/components/checkbox";
import { Input } from "@ksiega/ui/components/input";
import { Label } from "@ksiega/ui/components/label";
import { Exit, Schema } from "effect";
import { useState } from "react";
import { Controller, useFieldArray, useForm, useFormState, useWatch } from "react-hook-form";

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
    <p role="alert" className="text-xs text-destructive">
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
    <div className="grid gap-3 rounded-lg border bg-muted/30 p-3">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,12rem)_1fr_auto] sm:items-end">
        <div className="grid gap-1.5">
          <Label htmlFor="zus-suggest-start">Data rozpoczęcia działalności</Label>
          <Input
            id="zus-suggest-start"
            type="date"
            value={businessStartDate}
            onChange={(event) => setBusinessStartDate(event.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-4 pb-2">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={ulgaNaStart}
              onCheckedChange={(checked) => setUlgaNaStart(checked === true)}
            />
            Korzystałem z ulgi na start
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={preferential}
              onCheckedChange={(checked) => setPreferential(checked === true)}
            />
            Korzystałem z preferencyjnego ZUS
          </label>
        </div>
        <Button
          type="button"
          variant="outline"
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
    <form noValidate onSubmit={onSubmit} className="grid gap-4">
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
                className="grid gap-2 rounded-lg border p-3"
              >
                <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr_1fr_1fr_auto] sm:items-end">
                  <div className="grid gap-1.5">
                    <Label htmlFor={id("regime")}>Rodzaj</Label>
                    <select
                      id={id("regime")}
                      className="h-9 rounded-md border bg-background px-2.5 text-sm"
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
                    </select>
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor={id("start")}>Od</Label>
                    <Input
                      id={id("start")}
                      type="date"
                      aria-invalid={rowErrors?.startDate !== undefined}
                      {...form.register(`periods.${index}.startDate`)}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor={id("end")}>Do (puste = bezterminowo)</Label>
                    <Input
                      id={id("end")}
                      type="date"
                      aria-invalid={rowErrors?.endDate !== undefined}
                      {...form.register(`periods.${index}.endDate`)}
                    />
                  </div>
                  {isMalyZusPlus ? (
                    <div className="grid gap-1.5">
                      <Label htmlFor={id("base")}>Podstawa Mały ZUS Plus (PLN)</Label>
                      <Input
                        id={id("base")}
                        className="font-mono"
                        placeholder="2500,00"
                        aria-invalid={rowErrors?.customSocialBasePln !== undefined}
                        {...form.register(`periods.${index}.customSocialBasePln`)}
                      />
                    </div>
                  ) : (
                    <div />
                  )}
                  <Button type="button" variant="ghost" size="sm" onClick={() => remove(index)}>
                    Usuń
                  </Button>
                </div>

                <Controller
                  control={form.control}
                  name={`periods.${index}.voluntarySickness`}
                  render={({ field: checkbox }) => (
                    <label className="flex items-center gap-2 text-sm">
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
                    rowErrors?.startDate === undefined ? undefined : "Podaj datę początku okresu."
                  }
                />
                <FieldError
                  message={
                    rowErrors?.endDate === undefined
                      ? undefined
                      : "Podaj poprawną datę końca albo zostaw pole puste."
                  }
                />
                <FieldError
                  message={
                    rowErrors?.customSocialBasePln === undefined
                      ? undefined
                      : "Podaj miesięczną podstawę Małego ZUS Plus w złotych, większą od zera."
                  }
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

      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setSavedNotice(false);
            append({ ...EMPTY_ROW });
          }}
        >
          Dodaj okres
        </Button>
      </div>

      <FieldError message={failure} />
      {savedNotice ? (
        <p className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm">
          Okresy ZUS zostały zapisane.
        </p>
      ) : undefined}

      <div className="flex justify-end">
        <Button type="submit" disabled={isSubmitting || saveState.waiting}>
          {isSubmitting || saveState.waiting ? "Zapisywanie…" : "Zapisz okresy ZUS"}
        </Button>
      </div>
    </form>
  );
};
