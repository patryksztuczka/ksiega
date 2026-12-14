import { useAtom } from "@effect/atom-react";
import {
  removeInvoiceDraft,
  saveInvoiceDraft,
  suggestInvoiceNumber,
} from "@ksiega/client-runtime/accounting";
import { formatBankAccountNumber } from "@ksiega/domain/accounting/bank-account";
import type {
  InvoiceDraft,
  InvoiceDraftContent,
  InvoiceId,
} from "@ksiega/domain/accounting/invoice";
import type { LumpSumRate } from "@ksiega/domain/accounting/money";
import type { TaxpayerProfile } from "@ksiega/domain/accounting/taxpayer-profile";
import { Button } from "@ksiega/ui/components/button";
import { ConfirmDialog } from "@ksiega/ui/components/confirm-dialog";
import { DatePicker } from "@ksiega/ui/components/date-picker";
import { Field } from "@ksiega/ui/components/field";
import { controlClass, Input } from "@ksiega/ui/components/input";
import { SegmentedControl } from "@ksiega/ui/components/segmented-control";
import { Select } from "@ksiega/ui/components/select";
import { Switch } from "@ksiega/ui/components/switch";
import { cn } from "@ksiega/ui/lib/utils";
import { Exit } from "effect";
import { Atom } from "effect/reactivity";
import { ArrowLeftIcon, ArrowRightIcon, ChevronDownIcon, UserRoundPlusIcon } from "lucide-react";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";

import { Notice } from "../../../shared/feedback/notice.tsx";
import { AutosaveIndicator } from "../../../shared/forms/autosave-indicator.tsx";
import { useAutosave } from "../../../shared/forms/use-autosave.ts";
import {
  BANK_ACCOUNT_CURRENCIES,
  formatDatePl,
  LUMP_SUM_RATE_OPTIONS,
  useSelectedTaxYear,
} from "../../accounting/index.ts";
import { BuyerAvatar, BuyerPicker } from "./buyer-picker.tsx";
import {
  awaitsSuggestedNumber,
  draftFingerprint,
  DUE_IN_DAYS,
  formOfInvoiceDraft,
  InvoiceNumberEntry,
  issueDateChange,
  newInvoiceForm,
  numberTextOf,
  PaymentDue,
  paymentDueDateOf,
  resolveInvoiceForm,
  similarInvoiceForm,
  suggestedNumberArrival,
  suggestedNumberFailure,
  totalMinorOf,
  VatChoice,
  vatTreatmentOf,
} from "./invoice-draft.ts";
import type { InvoiceForm, InvoiceFormField } from "./invoice-draft.ts";
import {
  addressLine,
  failureMessage,
  FIELDS_UNDER_MORE,
  formatMinor,
  INVOICE_FIELD_IDS,
  taxIdentifierLabel,
} from "./invoice-format.ts";
import { InvoiceItems } from "./invoice-items.tsx";
import { LARGE_DATE_FIELD, LARGE_FIELD } from "./large-field.ts";
import { VatLine } from "./vat-line.tsx";

const AUTOSAVE_DELAY_MS = 600;

const RATE_WITHOUT_PROFILE = "12";

const OTHER_DATE = "other";

const PAYMENT_DUE_OPTIONS = [
  ...DUE_IN_DAYS.map((days) => ({ value: String(days), label: `${String(days)} dni` })),
  { value: OTHER_DATE, label: "Inna data" },
];

const CURRENCY_OPTIONS = BANK_ACCOUNT_CURRENCIES.map((currency) => ({
  value: currency,
  label: currency,
}));

const PAYMENT_DUE_DATE_ID = "inv-payment-due-date";

const QUIET_LINK =
  "cursor-pointer rounded-sm font-semibold underline decoration-foreground/25 underline-offset-[3px] outline-none hover:decoration-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40";

const focusField = (fieldId: string) => {
  const element = document.querySelector<HTMLElement>(`#${fieldId}`);

  const target = element?.matches("input, button, textarea, a")
    ? element
    : element?.querySelector<HTMLElement>('[aria-checked="true"], button, input');

  target?.focus();
};

const Section = ({ title, children }: { readonly title: string; readonly children: ReactNode }) => (
  <section className="grid gap-3">
    <h3 className="px-1 text-lg leading-tight font-semibold tracking-tight">{title}</h3>
    {children}
  </section>
);

interface InvoiceComposerProps {
  readonly id: InvoiceId;
  readonly draft: InvoiceDraft | undefined;
  readonly template?: InvoiceDraftContent | undefined;
  readonly profile: TaxpayerProfile | null;
  readonly today: string;
  readonly onEdited: () => void;
}

const formAtOpening = (
  { draft, template, today }: Pick<InvoiceComposerProps, "draft" | "template" | "today">,
  lumpSumRate: LumpSumRate,
): InvoiceForm => {
  if (draft !== undefined) return formOfInvoiceDraft(draft.content, lumpSumRate);

  return template === undefined
    ? newInvoiceForm({ today, lumpSumRate })
    : similarInvoiceForm(template, { today, lumpSumRate });
};

export const InvoiceComposer = ({
  id,
  draft,
  template,
  profile,
  today,
  onEdited,
}: InvoiceComposerProps) => {
  const navigate = useNavigate();
  const targetId = useLocation().hash.slice(1);
  const { year } = useSelectedTaxYear();
  const yearQuery = `?rok=${String(year)}`;
  const defaultRate = profile?.defaultRate ?? RATE_WITHOUT_PROFILE;

  const [form, setForm] = useState(() => formAtOpening({ draft, template, today }, defaultRate));

  const [savedFingerprint] = useState(() =>
    draft === undefined ? undefined : draftFingerprint(draft.content),
  );

  const [edited, setEdited] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [touched, setTouched] = useState<ReadonlySet<InvoiceFormField>>(() => new Set());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(() => FIELDS_UNDER_MORE.includes(targetId));
  const [numberOpen, setNumberOpen] = useState(targetId === INVOICE_FIELD_IDS.number);

  const [saveState, save] = useAtom(saveInvoiceDraft(id), { mode: "promiseExit" });
  const [suggestState, suggest] = useAtom(suggestInvoiceNumber, { mode: "promiseExit" });
  const [removeState, remove] = useAtom(removeInvoiceDraft(id), { mode: "promiseExit" });

  const { content, errors } = resolveInvoiceForm(form);
  const stored = draft !== undefined;
  const saving = !removing && (edited || stored);
  const awaitingNumber = awaitsSuggestedNumber(form);
  const numberText = numberTextOf(form.number);
  const numberError = touched.has("number") ? errors.get("number") : undefined;
  const treatment = vatTreatmentOf(form);
  const paymentDueDate = paymentDueDateOf(form);
  const account = profile?.bankAccounts.find((candidate) => candidate.currency === form.currency);
  const paid = form.paidOn !== "";

  const autosave = useAutosave({
    input: content,
    fingerprint: saving ? draftFingerprint(content) : undefined,
    savedFingerprint,
    delayMs: AUTOSAVE_DELAY_MS,
    save: async (next, delayMs) => Exit.isSuccess(await save({ content: next, delayMs })),
  });

  const { issueDate } = content;
  const settled = autosave.status !== "saving" && autosave.status !== "failed";

  useEffect(() => {
    if (!awaitingNumber || issueDate === null || !settled) return;

    void suggest(issueDate).then((suggested) => {
      setForm((current) =>
        Exit.isSuccess(suggested)
          ? suggestedNumberArrival(current, { issueDate, number: suggested.value })
          : suggestedNumberFailure(current),
      );
    });
  }, [awaitingNumber, issueDate, settled, suggest]);

  useEffect(() => {
    if (targetId !== "") focusField(targetId);
  }, [targetId]);

  useEffect(() => {
    if (numberOpen) focusField(INVOICE_FIELD_IDS.number);
  }, [numberOpen]);

  const change = (next: (current: InvoiceForm) => InvoiceForm) => {
    setForm(next);
    setEdited(true);
    onEdited();
  };

  const changeNow = (next: (current: InvoiceForm) => InvoiceForm) => {
    change(next);
    autosave.saveNow();
  };

  const leave = (field: InvoiceFormField) => {
    setTouched((current) => new Set(current).add(field));
    autosave.flush();
  };

  const errorOf = (field: InvoiceFormField): string | undefined =>
    touched.has(field) ? errors.get(field) : undefined;

  const review = async () => {
    setLeaving(true);

    if (Exit.isSuccess(await save({ content, delayMs: 0 }))) {
      await navigate(`/faktury/${id}/sprawdz${yearQuery}`);

      return;
    }

    setEdited(true);
    setLeaving(false);
  };

  const removeDraft = async () => {
    setRemoving(true);
    void save(Atom.Interrupt);

    if (Exit.isSuccess(await remove())) {
      await navigate(`/faktury${yearQuery}`);

      return;
    }

    setRemoving(false);
  };

  const blocker =
    profile === null
      ? "Nie masz jeszcze profilu podatnika. Bez danych sprzedawcy, adresu działalności i rachunku faktury nie da się wysłać."
      : profile.isVatPayer
        ? "W profilu jesteś czynnym podatnikiem VAT. Faktur ze stawkami VAT jeszcze tu nie wystawisz, więc tej faktury nie da się wysłać."
        : undefined;

  return (
    <div className="mx-auto grid w-full max-w-[640px] grid-cols-1 gap-7 pb-6">
      <div className="grid gap-4">
        <Link
          to={`/faktury${yearQuery}`}
          className="inline-flex w-fit items-center gap-1.5 rounded-full text-sm font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40"
        >
          <ArrowLeftIcon aria-hidden="true" className="size-4" />
          Faktury
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <div className="grid min-w-0 gap-1.5">
            <h2 className="text-[32px] leading-[1.1] font-semibold tracking-tight break-words sm:text-[40px]">
              {stored
                ? `Faktura ${awaitingNumber ? "…" : numberText || "bez numeru"}`
                : "Nowa faktura"}
            </h2>
            {numberOpen || (numberText === "" && !awaitingNumber) ? (
              <Field
                label="Numer faktury"
                htmlFor={INVOICE_FIELD_IDS.number}
                error={numberError}
                className="max-w-64"
              >
                <Input
                  id={INVOICE_FIELD_IDS.number}
                  autoComplete="off"
                  placeholder="1/12/2026"
                  value={numberText}
                  aria-invalid={numberError !== undefined}
                  onChange={(event) => {
                    const text = event.target.value;

                    change((current) => ({
                      ...current,
                      number: InvoiceNumberEntry.cases.Typed.make({ text }),
                    }));
                  }}
                  onBlur={() => {
                    leave("number");
                    setNumberOpen(false);
                  }}
                />
              </Field>
            ) : (
              <p className="text-[15px] text-muted-foreground">
                {stored ? undefined : (
                  <>
                    Numer{" "}
                    <b className="figure font-semibold text-foreground">
                      {awaitingNumber ? "…" : numberText}
                    </b>
                  </>
                )}
                {awaitingNumber ? undefined : (
                  <>
                    {stored ? undefined : " · "}
                    <button
                      type="button"
                      className={cn(QUIET_LINK, "text-foreground")}
                      onClick={() => {
                        setNumberOpen(true);
                      }}
                    >
                      {stored ? "Zmień numer" : "zmień"}
                    </button>
                  </>
                )}
              </p>
            )}
          </div>
          <span className="inline-flex h-8 items-center gap-2 rounded-full bg-card px-3.5 text-[13px] font-medium text-muted-foreground shadow-card">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-success" />
            Wersja robocza · zapisuje się sama
          </span>
        </div>
      </div>

      {draft?.rejection ? (
        <Notice
          tone="error"
          action={
            <Button asChild variant="outline" size="sm">
              <Link to={`/faktury/import${yearQuery}`}>Połączenie z KSeF</Link>
            </Button>
          }
        >
          <p className="font-semibold">KSeF nie przyjął tej faktury</p>
          <p className="mt-1">{draft.rejection.reason}</p>
          <p className="mt-1">
            Faktura wróciła do wersji roboczej. Popraw ją i wyślij jeszcze raz. Jeśli powodem jest
            token albo jego uprawnienia, zmień token w połączeniu z KSeF.
          </p>
        </Notice>
      ) : undefined}

      {blocker === undefined ? undefined : (
        <Notice
          tone="warning"
          action={
            <Button asChild size="sm">
              <Link to={`/profil${yearQuery}`}>Otwórz profil</Link>
            </Button>
          }
        >
          {blocker}
        </Notice>
      )}

      <Section title="Nabywca">
        {form.buyer.name === null ? (
          <button
            type="button"
            id={INVOICE_FIELD_IDS.buyer}
            className="flex w-full cursor-pointer items-center gap-4 rounded-3xl border-[1.5px] border-dashed border-input px-5 py-5 text-left transition-colors outline-none hover:border-foreground/40 focus-visible:ring-[3px] focus-visible:ring-ring/40"
            onClick={() => {
              setPickerOpen(true);
            }}
          >
            <span className="flex size-12 shrink-0 items-center justify-center rounded-[15px] bg-card shadow-card">
              <UserRoundPlusIcon aria-hidden="true" className="size-5" />
            </span>
            <span className="grid gap-0.5">
              <span className="text-[15px] font-semibold">Wybierz nabywcę</span>
              <span className="text-sm text-muted-foreground">
                Z zapisanych albo nowego. Nowego możesz zapisać na przyszłość.
              </span>
            </span>
          </button>
        ) : (
          <div className="flex items-center gap-4 rounded-3xl bg-card p-5 shadow-card">
            <BuyerAvatar name={form.buyer.name} accent />
            <div className="grid min-w-0 flex-1 gap-0.5 text-sm text-muted-foreground">
              <b className="text-[15.5px] font-semibold text-pretty text-foreground">
                {form.buyer.name}
              </b>
              {form.buyer.address === null ? undefined : (
                <span className="text-pretty">{addressLine(form.buyer.address)}</span>
              )}
              {form.buyer.taxIdentifier === null ? undefined : (
                <span className="figure">{taxIdentifierLabel(form.buyer.taxIdentifier)}</span>
              )}
            </div>
            <Button
              id={INVOICE_FIELD_IDS.buyer}
              variant="secondary"
              size="sm"
              className="shrink-0"
              onClick={() => {
                setPickerOpen(true);
              }}
            >
              Zmień
            </Button>
          </div>
        )}
      </Section>

      <Section title="Za co">
        <InvoiceItems
          items={form.items}
          resolved={content.items}
          currency={form.currency}
          errorOf={errorOf}
          onType={(items) => {
            change((current) => ({ ...current, items }));
          }}
          onPick={(items) => {
            changeNow((current) => ({ ...current, items }));
          }}
          onLeave={leave}
        />
        <VatLine
          treatment={treatment}
          followsBuyer={VatChoice.guards.FollowsBuyer(form.vat)}
          exemptionBasis={profile?.vatExemptionBasis ?? "art113_1"}
          onChoose={(chosen) => {
            changeNow((current) => ({
              ...current,
              vat: VatChoice.cases.Chosen.make({ treatment: chosen }),
            }));
          }}
        />
      </Section>

      <Section title="Daty i płatność">
        <div className="grid gap-5 rounded-3xl bg-card p-5 shadow-card sm:px-[22px]">
          <div className="grid gap-x-3.5 gap-y-4 sm:grid-cols-2">
            <Field label="Data wystawienia" htmlFor={INVOICE_FIELD_IDS.issueDate}>
              <DatePicker
                id={INVOICE_FIELD_IDS.issueDate}
                className={LARGE_DATE_FIELD}
                value={form.issueDate}
                onValueChange={(value) => {
                  changeNow((current) => issueDateChange(current, value));
                }}
              />
            </Field>
            <Field label="Data sprzedaży" htmlFor={INVOICE_FIELD_IDS.saleDate}>
              <DatePicker
                id={INVOICE_FIELD_IDS.saleDate}
                className={LARGE_DATE_FIELD}
                value={form.saleDate}
                onValueChange={(saleDate) => {
                  changeNow((current) => ({ ...current, saleDate }));
                }}
              />
            </Field>
          </div>

          <div className="grid gap-2">
            <span id="inv-payment-due-label" className="text-sm leading-none font-medium">
              Termin płatności
            </span>
            <SegmentedControl
              id={INVOICE_FIELD_IDS.paymentDue}
              aria-labelledby="inv-payment-due-label"
              className="h-12 rounded-[14px] [&>button]:rounded-[10px] [&>button]:px-1.5"
              value={PaymentDue.match(form.paymentDue, {
                InDays: ({ days }) => String(days),
                OnDate: () => OTHER_DATE,
              })}
              options={PAYMENT_DUE_OPTIONS}
              onValueChange={(value) => {
                const days = DUE_IN_DAYS.find((preset) => String(preset) === value);

                changeNow((current) => ({
                  ...current,
                  paymentDue:
                    days === undefined
                      ? PaymentDue.cases.OnDate.make({ date: paymentDueDateOf(current) })
                      : PaymentDue.cases.InDays.make({ days }),
                }));
              }}
            />
            {PaymentDue.guards.OnDate(form.paymentDue) ? (
              <DatePicker
                id={PAYMENT_DUE_DATE_ID}
                aria-label="Termin płatności, data"
                aria-invalid={errors.has("paymentDueDate")}
                className={LARGE_DATE_FIELD}
                value={form.paymentDue.date}
                onValueChange={(date) => {
                  changeNow((current) => ({
                    ...current,
                    paymentDue: PaymentDue.cases.OnDate.make({ date }),
                  }));
                }}
              />
            ) : undefined}
            {errors.has("paymentDueDate") ? (
              <p role="alert" className="text-sm text-destructive">
                {errors.get("paymentDueDate")}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {paymentDueDate === ""
                  ? "Wybierz datę, do której nabywca ma zapłacić."
                  : `Do ${formatDatePl(paymentDueDate)}, przelewem.`}
              </p>
            )}
          </div>

          <div className="grid gap-2">
            <span className="text-sm leading-none font-medium">Na rachunek</span>
            {account === undefined ? (
              <Notice
                tone="warning"
                action={
                  <Button asChild size="sm">
                    <Link to={`/profil${yearQuery}`}>Dodaj rachunek</Link>
                  </Button>
                }
              >
                W profilu nie ma rachunku w {form.currency}. Dodaj go albo zmień walutę faktury.
              </Notice>
            ) : (
              <>
                <div className="grid gap-0.5 rounded-[14px] bg-secondary px-4 py-3">
                  <span className="font-mono text-[13.5px] leading-snug break-words">
                    {formatBankAccountNumber(account.accountNumber)}
                  </span>
                  <span className="text-[13px] text-muted-foreground">
                    {account.currency}
                    {account.bankName === null ? "" : ` · ${account.bankName}`}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  Rachunek z profilu. Zmienisz go w{" "}
                  <Link to={`/profil${yearQuery}`} className={QUIET_LINK}>
                    profilu
                  </Link>
                  .
                </p>
              </>
            )}
          </div>
        </div>
      </Section>

      <section className="rounded-3xl bg-card shadow-card">
        <h3>
          <button
            type="button"
            aria-expanded={moreOpen}
            aria-controls="inv-more"
            className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-3xl px-5 py-4 text-left text-[14.5px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 sm:px-[22px]"
            onClick={() => {
              setMoreOpen(!moreOpen);
            }}
          >
            <span>
              <b className="font-semibold">Więcej</b>
              <span className="text-muted-foreground">
                {" "}
                · waluta, stawka ryczałtu, uwagi, zapłacono
              </span>
            </span>
            <ChevronDownIcon
              aria-hidden="true"
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
                moreOpen && "rotate-180",
              )}
            />
          </button>
        </h3>
        {moreOpen ? (
          <div id="inv-more" className="grid gap-5 px-5 pt-1 pb-5 sm:px-[22px]">
            <div className="grid gap-x-3.5 gap-y-4 sm:grid-cols-2">
              <Field label="Waluta" htmlFor="inv-currency">
                <Select
                  id="inv-currency"
                  className={LARGE_FIELD}
                  value={form.currency}
                  options={CURRENCY_OPTIONS}
                  onValueChange={(currency) => {
                    changeNow((current) => ({ ...current, currency }));
                  }}
                />
              </Field>
              <Field
                label="Stawka ryczałtu"
                htmlFor={INVOICE_FIELD_IDS.lumpSumRate}
                hint="Według niej przychód trafi do ewidencji."
              >
                <Select
                  id={INVOICE_FIELD_IDS.lumpSumRate}
                  className={LARGE_FIELD}
                  value={form.lumpSumRate}
                  options={LUMP_SUM_RATE_OPTIONS}
                  onValueChange={(lumpSumRate) => {
                    changeNow((current) => ({ ...current, lumpSumRate }));
                  }}
                />
              </Field>
            </div>
            <Field
              label="Uwagi na fakturze"
              htmlFor={INVOICE_FIELD_IDS.notes}
              error={errorOf("notes")}
            >
              <textarea
                id={INVOICE_FIELD_IDS.notes}
                rows={3}
                className={cn(controlClass, "h-auto min-h-24 resize-y rounded-[14px] px-4 py-3")}
                placeholder="Na przykład numer zamówienia albo umowy."
                value={form.notes}
                aria-invalid={errorOf("notes") !== undefined}
                onChange={(event) => {
                  const notes = event.target.value;

                  change((current) => ({ ...current, notes }));
                }}
                onBlur={() => {
                  leave("notes");
                }}
              />
            </Field>
            <div className="grid gap-3">
              <div className="flex items-center justify-between gap-4">
                <label htmlFor="inv-paid" className="grid gap-0.5">
                  <span className="text-[14.5px] font-semibold">Faktura już zapłacona</span>
                  <span className="text-sm text-muted-foreground">
                    Na fakturze zamiast terminu pojawi się data zapłaty.
                  </span>
                </label>
                <Switch
                  id="inv-paid"
                  checked={paid}
                  onCheckedChange={(checked) => {
                    changeNow((current) => ({ ...current, paidOn: checked ? today : "" }));
                  }}
                />
              </div>
              {paid ? (
                <Field
                  label="Data zapłaty"
                  htmlFor="inv-paid-on"
                  className="sm:max-w-[calc(50%-0.4375rem)]"
                >
                  <DatePicker
                    id="inv-paid-on"
                    className={LARGE_DATE_FIELD}
                    max={today}
                    value={form.paidOn}
                    onValueChange={(paidOn) => {
                      changeNow((current) => ({ ...current, paidOn }));
                    }}
                  />
                </Field>
              ) : undefined}
            </div>
          </div>
        ) : undefined}
      </section>

      {stored ? (
        <div className="grid justify-items-start gap-2 px-1">
          <ConfirmDialog
            trigger={
              <Button
                variant="ghost"
                size="sm"
                className="-ml-3 text-muted-foreground hover:text-destructive"
                disabled={removeState.waiting}
              >
                Usuń wersję roboczą
              </Button>
            }
            title="Usunąć wersję roboczą?"
            description="Ta wersja robocza zniknie na dobre. Wysłanych faktur to nie dotyczy."
            confirmLabel="Usuń wersję roboczą"
            cancelLabel="Zostaw"
            onConfirm={() => void removeDraft()}
          />
          {removing || failureMessage(removeState) === undefined ? undefined : (
            <Notice tone="error">{failureMessage(removeState)}</Notice>
          )}
        </div>
      ) : undefined}

      <div className="sticky bottom-4 z-30 flex items-center justify-between gap-4 rounded-[26px] bg-primary py-3 pr-3 pl-6 text-primary-foreground shadow-pop">
        <div className="grid min-w-0 gap-0.5">
          <span className="text-xs text-primary-foreground/60">Do zapłaty</span>
          <b className="figure truncate text-xl leading-tight font-semibold sm:text-[22px]">
            {formatMinor(totalMinorOf(content.items), form.currency)}
          </b>
        </div>
        <Button
          size="lg"
          className="shrink-0 bg-white text-foreground hover:bg-white/85"
          disabled={leaving}
          onClick={() => void review()}
        >
          Sprawdź i wyślij
          <ArrowRightIcon aria-hidden="true" />
        </Button>
      </div>

      <BuyerPicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        current={{ buyerId: form.buyerId, buyer: form.buyer }}
        returnFocusTo={INVOICE_FIELD_IDS.buyer}
        onPick={({ buyerId, buyer }) => {
          changeNow((current) => ({ ...current, buyerId, buyer }));
        }}
        onUnlink={() => {
          changeNow((current) => ({ ...current, buyerId: null }));
        }}
      />

      <AutosaveIndicator
        className="bottom-[6.5rem]"
        state={autosave.status}
        failure={failureMessage(saveState) ?? failureMessage(suggestState)}
        onShowBlocked={() => undefined}
        onRetry={autosave.retry}
      />
    </div>
  );
};
