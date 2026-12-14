import { useAtom } from "@effect/atom-react";
import { effectTsResolver } from "@hookform/resolvers/effect-ts";
import { replaceZusPeriods } from "@ksiega/client-runtime/accounting";
import { IsoDate } from "@ksiega/domain/accounting/money";
import { suggestZusPeriods } from "@ksiega/domain/accounting/zus-period";
import type { ZusPeriod } from "@ksiega/domain/accounting/zus-period";
import { Badge } from "@ksiega/ui/components/badge";
import { Button } from "@ksiega/ui/components/button";
import { Checkbox } from "@ksiega/ui/components/checkbox";
import { DatePicker } from "@ksiega/ui/components/date-picker";
import { Field } from "@ksiega/ui/components/field";
import { Input } from "@ksiega/ui/components/input";
import { Select } from "@ksiega/ui/components/select";
import { SheetBody, SheetFooter } from "@ksiega/ui/components/sheet";
import { Exit, Schema } from "effect";
import { PlusIcon, Trash2Icon, WandSparklesIcon } from "lucide-react";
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

const REGIME_OPTIONS = ZUS_REGIMES.map((regime) => ({
  value: regime,
  label: zusRegimeLabel(regime),
}));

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
      <div className="grid gap-1">
        <p className="text-sm font-semibold">Ułóż okresy od daty rozpoczęcia</p>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Ulga na start trwa 6 pełnych miesięcy, preferencyjny ZUS kolejne 24. Propozycja zastąpi
          okresy poniżej, a zapisze się dopiero po kliknięciu „Zapisz tytuły ubezpieczenia”.
        </p>
      </div>
      <Field label="Data rozpoczęcia działalności" htmlFor="zus-suggest-start">
        <DatePicker
          id="zus-suggest-start"
          value={businessStartDate}
          onValueChange={setBusinessStartDate}
        />
      </Field>
      <div className="grid gap-3">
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
      <FieldError message={error} />
      <Button
        type="button"
        variant="outline"
        className="justify-self-start"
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
  );
};

export const ZusPeriodsEditor = ({
  initial,
  onSaved,
}: {
  readonly initial: ReadonlyArray<ZusPeriod>;
  readonly onSaved: () => void;
}) => {
  const [suggesting, setSuggesting] = useState(initial.length === 0);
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
    const exit = await save(input);

    if (Exit.isSuccess(exit)) onSaved();
  });

  const failure = accountingFailureMessage(saveState);

  return (
    <form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
      <SheetBody className="grid content-start gap-5">
        {suggesting ? (
          <SuggestPeriods
            initialStartDate={initial[0]?.startDate ?? ""}
            onSuggest={(businessStartDate, ulgaNaStart, preferential) => {
              replace(
                suggestZusPeriods(businessStartDate, { ulgaNaStart, preferential }).map(
                  toZusPeriodRow,
                ),
              );
              setSuggesting(false);
            }}
          />
        ) : (
          <Button
            type="button"
            variant="outline"
            className="justify-self-start"
            onClick={() => setSuggesting(true)}
          >
            <WandSparklesIcon aria-hidden="true" />
            Ułóż od daty rozpoczęcia
          </Button>
        )}

        {fields.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Brak okresów. Dodaj okres albo ułóż okresy od daty rozpoczęcia działalności.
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
                  aria-label={`Okres ${String(index + 1)}`}
                  className="grid gap-4 rounded-2xl border p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <Badge>Okres {index + 1}</Badge>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="-my-1 text-muted-foreground hover:text-destructive"
                      aria-label={`Usuń okres ${String(index + 1)}`}
                      onClick={() => remove(index)}
                    >
                      <Trash2Icon aria-hidden="true" />
                    </Button>
                  </div>

                  <Field label="Tytuł ubezpieczenia" htmlFor={id("regime")}>
                    <Controller
                      control={form.control}
                      name={`periods.${index}.regime`}
                      render={({ field: regime }) => (
                        <Select
                          id={id("regime")}
                          value={regime.value}
                          options={REGIME_OPTIONS}
                          onValueChange={(value) => {
                            regime.onChange(value);

                            if (value !== "maly_zus_plus") {
                              form.setValue(`periods.${index}.customSocialBasePln`, "");
                            }
                          }}
                        />
                      )}
                    />
                  </Field>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      label="Od"
                      htmlFor={id("start")}
                      error={
                        rowErrors?.startDate === undefined
                          ? undefined
                          : "Podaj datę początku okresu."
                      }
                    >
                      <Controller
                        control={form.control}
                        name={`periods.${index}.startDate`}
                        render={({ field: start }) => (
                          <DatePicker
                            id={id("start")}
                            value={start.value}
                            onValueChange={start.onChange}
                            aria-invalid={rowErrors?.startDate !== undefined}
                          />
                        )}
                      />
                    </Field>
                    <Field
                      label="Do"
                      htmlFor={id("end")}
                      error={
                        rowErrors?.endDate === undefined
                          ? undefined
                          : "Podaj poprawną datę końca albo zostaw pole puste."
                      }
                    >
                      <Controller
                        control={form.control}
                        name={`periods.${index}.endDate`}
                        render={({ field: end }) => (
                          <DatePicker
                            id={id("end")}
                            value={end.value}
                            onValueChange={end.onChange}
                            placeholder="bezterminowo"
                            clearable
                            aria-invalid={rowErrors?.endDate !== undefined}
                          />
                        )}
                      />
                    </Field>
                  </div>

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

        <Button
          type="button"
          variant="secondary"
          className="justify-self-start"
          onClick={() => append({ ...EMPTY_ROW })}
        >
          <PlusIcon aria-hidden="true" />
          Dodaj okres
        </Button>

        {failure === undefined ? undefined : <Notice tone="error">{failure}</Notice>}
      </SheetBody>
      <SheetFooter>
        <Button type="submit" disabled={isSubmitting || saveState.waiting}>
          {isSubmitting || saveState.waiting ? "Zapisywanie…" : "Zapisz tytuły ubezpieczenia"}
        </Button>
      </SheetFooter>
    </form>
  );
};
