import { useAtom } from "@effect/atom-react";
import { buyers, removeBuyer, saveBuyer, saveNewBuyer } from "@ksiega/client-runtime/accounting";
import { Buyer } from "@ksiega/domain/accounting/buyer";
import type { BuyerId, BuyerListing } from "@ksiega/domain/accounting/buyer";
import type { InvoiceBuyerDraft } from "@ksiega/domain/accounting/invoice";
import { Button } from "@ksiega/ui/components/button";
import { Combobox } from "@ksiega/ui/components/combobox";
import { ConfirmDialog } from "@ksiega/ui/components/confirm-dialog";
import { Field } from "@ksiega/ui/components/field";
import { Input } from "@ksiega/ui/components/input";
import { SegmentedControl } from "@ksiega/ui/components/segmented-control";
import { Sheet, SheetBody, SheetContent, SheetFooter } from "@ksiega/ui/components/sheet";
import { Skeleton } from "@ksiega/ui/components/skeleton";
import { Switch } from "@ksiega/ui/components/switch";
import { cn } from "@ksiega/ui/lib/utils";
import { Exit, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { ArrowLeftIcon, PencilIcon, PlusIcon, SearchIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import type { ComponentProps } from "react";

import { useCachedAtomValue } from "../../../shared/data/use-cached-atom-value.ts";
import { Notice } from "../../../shared/feedback/notice.tsx";
import { formatDatePl } from "../../accounting/index.ts";
import {
  buyerIdentifierEntry,
  buyerIdentifierKindChange,
  emptyBuyerForm,
  formOfBuyer,
  resolveBuyerForm,
  tidyBuyerPostalCode,
} from "./buyer-draft.ts";
import type {
  BuyerDetails,
  BuyerForm,
  BuyerFormField,
  BuyerIdentifierKind,
} from "./buyer-draft.ts";
import { COUNTRY_OPTIONS, countryName } from "./countries.ts";
import { failureMessage, invoiceCountLabel, taxIdentifierLabel } from "./invoice-format.ts";
import { DASHED_ACTION, LARGE_FIELD } from "./large-field.ts";

export interface PickedBuyer {
  readonly buyerId: BuyerId | null;
  readonly buyer: BuyerDetails;
}

interface CurrentBuyer {
  readonly buyerId: BuyerId | null;
  readonly buyer: InvoiceBuyerDraft;
}

const PickerView = Schema.TaggedUnion({
  SavedBuyers: {},
  NewBuyer: { fromInvoice: Schema.Boolean },
  SavedBuyer: { buyer: Buyer },
});

type PickerView = typeof PickerView.Type;

const FIELD_IDS = {
  identifier: "buyer-identifier",
  name: "buyer-name",
  countryCode: "buyer-country",
  street: "buyer-street",
  postalCode: "buyer-postal-code",
  city: "buyer-city",
  email: "buyer-email",
} satisfies Record<BuyerFormField, string>;

const FIELD_ORDER: ReadonlyArray<BuyerFormField> = [
  "identifier",
  "name",
  "countryCode",
  "street",
  "postalCode",
  "city",
  "email",
];

const IDENTIFIER_KINDS: ReadonlyArray<{
  readonly value: BuyerIdentifierKind;
  readonly label: string;
}> = [
  { value: "PolishNip", label: "NIP" },
  { value: "EuVat", label: "VAT UE" },
  { value: "Foreign", label: "Inny numer" },
  { value: "None", label: "Bez numeru" },
];

interface IdentifierCopy {
  readonly hint: string;
  readonly label: string;
  readonly placeholder: string;
}

const IDENTIFIER_COPY = {
  PolishNip: { hint: "Polska firma.", label: "NIP", placeholder: "5261040828" },
  EuVat: {
    hint: "Firma z innego kraju Unii. Numer zaczyna się od liter kraju.",
    label: "Numer VAT UE",
    placeholder: "DE123456789",
  },
  Foreign: {
    hint: "Firma spoza Unii albo taka, która nie ma numeru VAT UE.",
    label: "Numer podatkowy",
    placeholder: "",
  },
  None: {
    hint: "Osoba prywatna. Na fakturze nie będzie numeru podatkowego nabywcy.",
    label: "",
    placeholder: "",
  },
} satisfies Record<BuyerIdentifierKind, IdentifierCopy>;

export const BuyerAvatar = ({
  name,
  accent = false,
}: {
  readonly name: string | null;
  readonly accent?: boolean;
}) => (
  <span
    aria-hidden="true"
    className={cn(
      "flex size-12 shrink-0 items-center justify-center rounded-[15px] text-[17px] font-bold",
      accent ? "bg-brand-soft text-brand-soft-foreground" : "bg-secondary text-foreground/70",
    )}
  >
    {(name ?? "?").trim().charAt(0).toUpperCase() || "?"}
  </span>
);

const matchesSearch = ({ buyer }: BuyerListing, needle: string): boolean =>
  [buyer.name, taxIdentifierLabel(buyer.taxIdentifier) ?? "", buyer.address.city].some((text) =>
    text.toLowerCase().includes(needle),
  );

interface SavedBuyerRowProps {
  readonly listing: BuyerListing;
  readonly onInvoice: boolean;
  readonly onPick: () => void;
  readonly onEdit: () => void;
  readonly onRemoved: () => void;
}

const SavedBuyerRow = ({ listing, onInvoice, onPick, onEdit, onRemoved }: SavedBuyerRowProps) => {
  const { buyer, invoiceCount, lastInvoiceDate } = listing;
  const [removed, remove] = useAtom(removeBuyer(buyer.id), { mode: "promiseExit" });

  const place =
    buyer.address.countryCode === "PL"
      ? buyer.address.city
      : `${buyer.address.city}, ${countryName(buyer.address.countryCode)}`;

  return (
    <li className={cn("flex items-center gap-0.5 pr-2", onInvoice && "bg-background/60")}>
      <button
        type="button"
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 rounded-2xl py-3.5 pr-2 pl-4 text-left outline-none hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/40"
        onClick={onPick}
      >
        <BuyerAvatar name={buyer.name} accent={onInvoice} />
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="truncate text-[15px] font-semibold">{buyer.name}</span>
          <span className="truncate text-[13px] text-muted-foreground">
            {[place, taxIdentifierLabel(buyer.taxIdentifier)]
              .filter((part) => part !== undefined)
              .join(" · ")}
          </span>
          <span className="text-[12.5px] text-muted-foreground">
            {invoiceCountLabel(invoiceCount)}
            {lastInvoiceDate === null ? undefined : `, ostatnia ${formatDatePl(lastInvoiceDate)}`}
          </span>
        </span>
      </button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-muted-foreground"
        aria-label={`Edytuj nabywcę ${buyer.name}`}
        onClick={onEdit}
      >
        <PencilIcon aria-hidden="true" />
      </Button>
      <ConfirmDialog
        trigger={
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground hover:text-destructive"
            disabled={removed.waiting}
            aria-label={`Usuń nabywcę ${buyer.name}`}
          >
            <Trash2Icon aria-hidden="true" />
          </Button>
        }
        title="Usunąć nabywcę z listy?"
        description={`${buyer.name} zniknie z zapisanych nabywców. Faktury i wersje robocze zachowają jego dane.`}
        confirmLabel="Usuń nabywcę"
        cancelLabel="Zostaw"
        onConfirm={() => {
          void remove().then((exit) => {
            if (Exit.isSuccess(exit)) onRemoved();
          });
        }}
      />
    </li>
  );
};

interface SavedBuyersProps {
  readonly saved: ReadonlyArray<BuyerListing> | undefined;
  readonly current: CurrentBuyer;
  readonly onPick: (picked: PickedBuyer) => void;
  readonly onEdit: (buyer: Buyer) => void;
  readonly onAdd: () => void;
  readonly onUnlink: () => void;
}

const SavedBuyers = ({ saved, current, onPick, onEdit, onAdd, onUnlink }: SavedBuyersProps) => {
  const [search, setSearch] = useState("");
  const needle = search.trim().toLowerCase();

  const visible =
    needle === "" ? saved : saved?.filter((listing) => matchesSearch(listing, needle));

  return (
    <SheetBody className="grid content-start gap-5">
      <div className="relative">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted-foreground"
        />
        <Input
          id="buyer-search"
          type="search"
          autoComplete="off"
          aria-label="Szukaj nabywcy"
          placeholder="Szukaj po nazwie albo NIP"
          className={cn(LARGE_FIELD, "pl-11")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      <section className="grid gap-2.5" aria-busy={saved === undefined}>
        <h3 className="flex items-baseline justify-between px-1 text-[15px] font-semibold">
          Zapisani nabywcy
          {saved === undefined || visible === undefined ? undefined : (
            <span className="text-[13px] font-medium text-muted-foreground">
              {visible.length === saved.length
                ? saved.length
                : `${String(visible.length)} z ${String(saved.length)}`}
            </span>
          )}
        </h3>
        {visible === undefined ? (
          <Skeleton className="h-36 rounded-3xl" />
        ) : visible.length === 0 ? (
          <p className="rounded-3xl bg-background/70 px-5 py-6 text-sm text-pretty text-muted-foreground">
            {needle === ""
              ? "Nie masz jeszcze zapisanych nabywców. Dodaj pierwszego poniżej."
              : `Żaden zapisany nabywca nie pasuje do „${search.trim()}”.`}
          </p>
        ) : (
          <ul className="divide-y divide-border/70 overflow-hidden rounded-3xl border border-border/70">
            {visible.map((listing) => (
              <SavedBuyerRow
                key={listing.buyer.id}
                listing={listing}
                onInvoice={listing.buyer.id === current.buyerId}
                onPick={() => {
                  const { name, taxIdentifier, address, email } = listing.buyer;

                  onPick({
                    buyerId: listing.buyer.id,
                    buyer: { name, taxIdentifier, address, email },
                  });
                }}
                onEdit={() => onEdit(listing.buyer)}
                onRemoved={() => {
                  if (listing.buyer.id === current.buyerId) onUnlink();
                }}
              />
            ))}
          </ul>
        )}
      </section>

      <button type="button" className={DASHED_ACTION} onClick={onAdd}>
        <PlusIcon aria-hidden="true" className="size-4" />
        Nowy nabywca
      </button>
    </SheetBody>
  );
};

interface BuyerEntryProps {
  readonly initial: BuyerForm;
  readonly saved: Buyer | null;
  readonly onBack: (() => void) | undefined;
  readonly onPick: (picked: PickedBuyer) => void;
  readonly onSaved: (picked: PickedBuyer) => void;
}

const BuyerEntry = ({ initial, saved, onBack, onPick, onSaved }: BuyerEntryProps) => {
  const [form, setForm] = useState(initial);
  const [touched, setTouched] = useState<ReadonlySet<BuyerFormField>>(() => new Set());
  const [keep, setKeep] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saveState, save] = useAtom(saveBuyer, { mode: "promiseExit" });
  const [saveNewState, saveNew] = useAtom(saveNewBuyer, { mode: "promiseExit" });

  const { buyer, errors } = resolveBuyerForm(form);
  const copy = IDENTIFIER_COPY[form.identifierKind];

  const errorOf = (field: BuyerFormField): string | undefined =>
    touched.has(field) ? errors.get(field) : undefined;

  const touch = (field: BuyerFormField) => {
    setTouched((current) => new Set(current).add(field));
  };

  const textField = (field: "name" | "street" | "city" | "email") => ({
    id: FIELD_IDS[field],
    value: form[field],
    "aria-invalid": errorOf(field) !== undefined,
    className: LARGE_FIELD,
    onChange: (event: { readonly target: { readonly value: string } }) => {
      setForm((current) => ({ ...current, [field]: event.target.value }));
    },
    onBlur: () => {
      touch(field);
    },
  });

  const submit = async () => {
    if (buyer === undefined) {
      const first = FIELD_ORDER.find((field) => errors.has(field));

      setTouched(new Set(FIELD_ORDER));

      if (first !== undefined) document.querySelector<HTMLElement>(`#${FIELD_IDS[first]}`)?.focus();

      return;
    }

    if (saved === null && !keep) {
      onPick({ buyerId: null, buyer });

      return;
    }

    const stored = saved === null ? await saveNew(buyer) : await save({ id: saved.id, ...buyer });

    setFailed(Exit.isFailure(stored));

    if (Exit.isFailure(stored)) return;

    const picked = { buyerId: stored.value.id, buyer };

    if (saved === null) onPick(picked);
    else onSaved(picked);
  };

  const formProps: ComponentProps<"form"> = {
    noValidate: true,
    className: "flex min-h-0 flex-1 flex-col",
    onSubmit: (event) => {
      event.preventDefault();
      void submit();
    },
  };

  return (
    <form {...formProps}>
      <SheetBody className="grid content-start gap-5">
        {onBack === undefined ? undefined : (
          <button
            type="button"
            className="-mt-1 inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-full text-[13px] font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40"
            onClick={onBack}
          >
            <ArrowLeftIcon aria-hidden="true" className="size-3.5" />
            Zapisani nabywcy
          </button>
        )}

        <div className="grid gap-1.5">
          <h3 className="text-[15px] font-semibold">
            {saved === null ? "Nowy nabywca" : "Edytuj nabywcę"}
          </h3>
          {saved === null ? undefined : (
            <p className="text-[13px] leading-relaxed text-pretty text-muted-foreground">
              Zmiana nie dotyczy wystawionych faktur. Każda faktura ma własną kopię danych nabywcy.
            </p>
          )}
        </div>

        <div className="grid gap-2">
          <span id="buyer-kind-label" className="text-[13px] font-medium text-foreground/80">
            Czym identyfikuje się nabywca
          </span>
          <SegmentedControl
            aria-labelledby="buyer-kind-label"
            className="h-auto grid-flow-row auto-rows-[2.25rem] grid-cols-2 sm:h-11 sm:auto-rows-auto sm:grid-flow-col sm:grid-cols-none"
            value={form.identifierKind}
            options={IDENTIFIER_KINDS}
            onValueChange={(kind) => {
              setForm((current) => buyerIdentifierKindChange(current, kind));
              setTouched((current) => {
                const kept = new Set(current);

                kept.delete("identifier");

                return kept;
              });
            }}
          />
          <p className="text-xs leading-relaxed text-muted-foreground">{copy.hint}</p>
        </div>

        {form.identifierKind === "None" ? undefined : (
          <Field label={copy.label} htmlFor={FIELD_IDS.identifier} error={errorOf("identifier")}>
            <Input
              id={FIELD_IDS.identifier}
              className={cn(LARGE_FIELD, "font-mono")}
              autoComplete="off"
              placeholder={copy.placeholder}
              value={form.identifier}
              aria-invalid={errorOf("identifier") !== undefined}
              onChange={(event) => {
                setForm((current) => buyerIdentifierEntry(current, event.target.value));
              }}
              onBlur={() => {
                touch("identifier");
              }}
            />
          </Field>
        )}

        <Field label="Nazwa" htmlFor={FIELD_IDS.name} error={errorOf("name")}>
          <Input {...textField("name")} autoComplete="off" maxLength={512} />
        </Field>

        <Field label="Kraj" htmlFor={FIELD_IDS.countryCode} error={errorOf("countryCode")}>
          <Combobox
            id={FIELD_IDS.countryCode}
            className={LARGE_FIELD}
            value={form.countryCode}
            options={COUNTRY_OPTIONS}
            placeholder="Wybierz kraj"
            searchPlaceholder="Szukaj kraju"
            emptyLabel="Żaden kraj nie pasuje do wyszukiwania."
            aria-invalid={errorOf("countryCode") !== undefined}
            onValueChange={(countryCode) => {
              setForm((current) => ({ ...current, countryCode }));
            }}
          />
        </Field>

        <Field label="Ulica i numer" htmlFor={FIELD_IDS.street} error={errorOf("street")}>
          <Input {...textField("street")} autoComplete="off" maxLength={200} />
        </Field>

        <div className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-4">
          <Field label="Kod pocztowy" htmlFor={FIELD_IDS.postalCode} error={errorOf("postalCode")}>
            <Input
              id={FIELD_IDS.postalCode}
              className={cn(LARGE_FIELD, "figure")}
              autoComplete="off"
              maxLength={16}
              value={form.postalCode}
              aria-invalid={errorOf("postalCode") !== undefined}
              onChange={(event) => {
                setForm((current) => ({ ...current, postalCode: event.target.value }));
              }}
              onBlur={() => {
                setForm((current) => ({ ...current, postalCode: tidyBuyerPostalCode(current) }));
                touch("postalCode");
              }}
            />
          </Field>
          <Field label="Miejscowość" htmlFor={FIELD_IDS.city} error={errorOf("city")}>
            <Input {...textField("city")} autoComplete="off" maxLength={100} />
          </Field>
        </div>

        <Field
          label="E-mail"
          htmlFor={FIELD_IDS.email}
          hint="Opcjonalnie. Przyda się, gdy zechcesz wysłać nabywcy fakturę."
          error={errorOf("email")}
        >
          <Input {...textField("email")} type="email" autoComplete="off" />
        </Field>

        {failed ? (
          <Notice tone="error">{failureMessage(saved === null ? saveNewState : saveState)}</Notice>
        ) : undefined}
      </SheetBody>

      <SheetFooter className="grid justify-stretch gap-4">
        {saved === null ? (
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="buyer-keep" className="grid gap-0.5">
              <span className="text-[14.5px] font-semibold">Zapisz na przyszłość</span>
              <span className="text-[13px] text-muted-foreground">
                Pojawi się na liście przy następnej fakturze.
              </span>
            </label>
            <Switch id="buyer-keep" checked={keep} onCheckedChange={setKeep} />
          </div>
        ) : undefined}
        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={saveState.waiting || saveNewState.waiting}
        >
          {saved === null ? "Wybierz tego nabywcę" : "Zapisz zmiany"}
        </Button>
      </SheetFooter>
    </form>
  );
};

const hasDetails = ({ name, taxIdentifier, address }: InvoiceBuyerDraft): boolean =>
  name !== null || taxIdentifier !== null || address !== null;

interface BuyerPickerBodyProps {
  readonly current: CurrentBuyer;
  readonly onPick: (picked: PickedBuyer) => void;
  readonly onRefresh: (picked: PickedBuyer) => void;
  readonly onUnlink: () => void;
}

const BuyerPickerBody = ({ current, onPick, onRefresh, onUnlink }: BuyerPickerBodyProps) => {
  const savedResult = useCachedAtomValue(buyers);
  const saved = Option.getOrUndefined(AsyncResult.value(savedResult));
  const [chosenView, setChosenView] = useState<PickerView | undefined>(undefined);
  const unsavedOnInvoice = current.buyerId === null && hasDetails(current.buyer);

  const view =
    chosenView ??
    (unsavedOnInvoice || saved?.length === 0
      ? PickerView.cases.NewBuyer.make({ fromInvoice: unsavedOnInvoice })
      : PickerView.cases.SavedBuyers.make({}));

  const backToSaved =
    saved === undefined || saved.length === 0
      ? undefined
      : () => setChosenView(PickerView.cases.SavedBuyers.make({}));

  return PickerView.match(view, {
    SavedBuyers: () => (
      <SavedBuyers
        saved={saved}
        current={current}
        onPick={onPick}
        onEdit={(buyer) => setChosenView(PickerView.cases.SavedBuyer.make({ buyer }))}
        onAdd={() => setChosenView(PickerView.cases.NewBuyer.make({ fromInvoice: false }))}
        onUnlink={onUnlink}
      />
    ),
    NewBuyer: ({ fromInvoice }) => (
      <BuyerEntry
        key={String(fromInvoice)}
        initial={fromInvoice ? formOfBuyer(current.buyer) : emptyBuyerForm}
        saved={null}
        onBack={backToSaved}
        onPick={onPick}
        onSaved={onPick}
      />
    ),
    SavedBuyer: ({ buyer }) => (
      <BuyerEntry
        key={buyer.id}
        initial={formOfBuyer(buyer)}
        saved={buyer}
        onBack={backToSaved}
        onPick={onPick}
        onSaved={(picked) => {
          if (picked.buyerId === current.buyerId) onRefresh(picked);

          setChosenView(PickerView.cases.SavedBuyers.make({}));
        }}
      />
    ),
  });
};

interface BuyerPickerProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly current: CurrentBuyer;
  readonly returnFocusTo: string;
  readonly onPick: (picked: PickedBuyer) => void;
  readonly onUnlink: () => void;
}

export const BuyerPicker = ({
  open,
  onOpenChange,
  current,
  returnFocusTo,
  onPick,
  onUnlink,
}: BuyerPickerProps) => (
  <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent
      title="Nabywca"
      description="Wybierz zapisanego albo dodaj nowego."
      closeLabel="Zamknij wybór nabywcy"
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        document
          .querySelector<HTMLElement>("#buyer-search, #buyer-identifier, #buyer-name")
          ?.focus();
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        document.querySelector<HTMLElement>(`#${returnFocusTo}`)?.focus();
      }}
    >
      <BuyerPickerBody
        current={current}
        onPick={(picked) => {
          onPick(picked);
          onOpenChange(false);
        }}
        onRefresh={onPick}
        onUnlink={onUnlink}
      />
    </SheetContent>
  </Sheet>
);
