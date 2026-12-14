import type { InvoiceItemDraft } from "@ksiega/domain/accounting/invoice";
import { Button } from "@ksiega/ui/components/button";
import { Field } from "@ksiega/ui/components/field";
import { Input } from "@ksiega/ui/components/input";
import { Select } from "@ksiega/ui/components/select";
import { cn } from "@ksiega/ui/lib/utils";
import { PlusIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { addInvoiceItem, itemFieldOf, itemValueMinor, removeInvoiceItem } from "./invoice-draft.ts";
import type { InvoiceFormField, InvoiceItemForm } from "./invoice-draft.ts";
import {
  currencySuffix,
  formatMinor,
  INVOICE_FIELD_IDS,
  ITEM_UNITS,
  itemFieldId,
  unitPriceLabel,
} from "./invoice-format.ts";
import { DASHED_ACTION, LARGE_FIELD } from "./large-field.ts";

interface InvoiceItemsProps {
  readonly items: ReadonlyArray<InvoiceItemForm>;
  readonly resolved: ReadonlyArray<InvoiceItemDraft>;
  readonly currency: string;
  readonly errorOf: (field: InvoiceFormField) => string | undefined;
  readonly onType: (items: ReadonlyArray<InvoiceItemForm>) => void;
  readonly onPick: (items: ReadonlyArray<InvoiceItemForm>) => void;
  readonly onLeave: (field: InvoiceFormField) => void;
}

const unitOptionsWith = (unit: string) =>
  (ITEM_UNITS.includes(unit) ? ITEM_UNITS : [...ITEM_UNITS, unit]).map((value) => ({
    value,
    label: value,
  }));

export const InvoiceItems = ({
  items,
  resolved,
  currency,
  errorOf,
  onType,
  onPick,
  onLeave,
}: InvoiceItemsProps) => {
  const [addedKey, setAddedKey] = useState<number | undefined>(undefined);
  const addedIndex = items.findIndex((item) => item.key === addedKey);

  useEffect(() => {
    if (addedIndex < 0) return;

    document.querySelector<HTMLElement>(`#${itemFieldId(addedIndex, "name")}`)?.focus();
  }, [addedIndex]);

  const typed = (key: number, change: Partial<InvoiceItemForm>) =>
    items.map((item) => (item.key === key ? { ...item, ...change } : item));

  return (
    <div className="divide-y divide-border/70 rounded-3xl bg-card shadow-card">
      {items.map((item, index) => {
        const value = itemValueMinor(
          resolved[index] ?? { name: null, quantity: null, unit: null, unitPriceMinor: null },
        );

        const nameError = errorOf(itemFieldOf(item.key, "name"));
        const quantityError = errorOf(itemFieldOf(item.key, "quantity"));
        const priceError = errorOf(itemFieldOf(item.key, "unitPrice"));

        return (
          <div
            key={item.key}
            role="group"
            aria-label={`Pozycja ${String(index + 1)}`}
            className="relative grid gap-3.5 p-5 sm:px-[22px]"
          >
            <Field
              label="Nazwa usługi lub towaru"
              htmlFor={itemFieldId(index, "name")}
              error={nameError}
            >
              <Input
                id={itemFieldId(index, "name")}
                className={LARGE_FIELD}
                autoComplete="off"
                maxLength={512}
                placeholder="Usługi programistyczne, grudzień 2026"
                value={item.name}
                aria-invalid={nameError !== undefined}
                onChange={(event) => onType(typed(item.key, { name: event.target.value }))}
                onBlur={() => onLeave(itemFieldOf(item.key, "name"))}
              />
            </Field>
            <div className="grid grid-cols-2 gap-x-3.5 gap-y-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <Field label="Ilość" htmlFor={itemFieldId(index, "quantity")} error={quantityError}>
                <div className="relative">
                  <Input
                    id={itemFieldId(index, "quantity")}
                    className={cn(LARGE_FIELD, "figure pr-[5.25rem]")}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="1"
                    value={item.quantity}
                    aria-invalid={quantityError !== undefined}
                    onChange={(event) => onType(typed(item.key, { quantity: event.target.value }))}
                    onBlur={() => onLeave(itemFieldOf(item.key, "quantity"))}
                  />
                  <Select
                    id={itemFieldId(index, "unit")}
                    aria-label={`Jednostka pozycji ${String(index + 1)}`}
                    className="absolute inset-y-1 right-1 h-auto w-auto gap-1 rounded-[10px] border-transparent bg-transparent px-2.5 text-[13.5px] text-muted-foreground hover:border-transparent hover:bg-accent md:text-[13.5px]"
                    value={item.unit}
                    options={unitOptionsWith(item.unit)}
                    onValueChange={(unit) => onPick(typed(item.key, { unit }))}
                  />
                </div>
              </Field>
              <Field
                label={unitPriceLabel(item.unit)}
                htmlFor={itemFieldId(index, "unitPriceMinor")}
                error={priceError}
              >
                <div className="relative">
                  <Input
                    id={itemFieldId(index, "unitPriceMinor")}
                    className={cn(LARGE_FIELD, "figure pr-14")}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0,00"
                    value={item.unitPrice}
                    aria-invalid={priceError !== undefined}
                    onChange={(event) => onType(typed(item.key, { unitPrice: event.target.value }))}
                    onBlur={() => onLeave(itemFieldOf(item.key, "unitPrice"))}
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-[13.5px] text-muted-foreground">
                    {currencySuffix(currency)}
                  </span>
                </div>
              </Field>
              <div className="col-span-2 flex items-baseline justify-between gap-3 sm:col-span-1 sm:block sm:min-w-28 sm:pt-[30px] sm:text-right">
                <div className="text-xs font-semibold text-muted-foreground">Wartość</div>
                <div className="figure text-lg font-semibold whitespace-nowrap">
                  {value === null ? "—" : formatMinor(value, currency)}
                </div>
              </div>
            </div>
            {items.length > 1 ? (
              <Button
                variant="ghost"
                size="icon-sm"
                className="absolute top-2 right-3 text-muted-foreground hover:text-destructive"
                aria-label={`Usuń pozycję ${String(index + 1)}`}
                onClick={() => onPick(removeInvoiceItem(items, item.key))}
              >
                <XIcon aria-hidden="true" />
              </Button>
            ) : undefined}
          </div>
        );
      })}
      <div className="px-5 py-3.5 sm:px-[22px]">
        <button
          type="button"
          id={INVOICE_FIELD_IDS.addItem}
          className={DASHED_ACTION}
          onClick={() => {
            const added = addInvoiceItem(items);

            onPick(added);
            setAddedKey(added.at(-1)?.key);
          }}
        >
          <PlusIcon aria-hidden="true" className="size-4" />
          Dodaj kolejną pozycję
        </button>
      </div>
    </div>
  );
};
