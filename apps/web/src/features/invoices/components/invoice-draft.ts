import type { BuyerId } from "@ksiega/domain/accounting/buyer";
import {
  defaultVatTreatment,
  InvoiceDraftContent,
  InvoiceNotes,
  ItemName,
  ItemUnit,
  lineValueMinor,
  MAX_INVOICE_ITEMS,
  MAX_QUANTITY_THOUSANDTHS,
  MAX_UNIT_PRICE_MINOR,
  QuantityThousandths,
  UnitPriceMinor,
  VatTreatment,
} from "@ksiega/domain/accounting/invoice";
import type { InvoiceBuyerDraft, InvoiceItemDraft } from "@ksiega/domain/accounting/invoice";
import {
  CurrencyCode,
  formatGroszeDecimal,
  IsoDate,
  parseDecimalToGrosze,
} from "@ksiega/domain/accounting/money";
import type { LumpSumRate } from "@ksiega/domain/accounting/money";
import { DocumentNumber } from "@ksiega/domain/accounting/revenue-entry";
import { shiftDays } from "@ksiega/ui/lib/calendar";
import { Option, Schema } from "effect";

export const DUE_IN_DAYS = [7, 14, 30] as const;

export const PaymentDue = Schema.TaggedUnion({
  InDays: { days: Schema.Literals(DUE_IN_DAYS) },
  OnDate: { date: Schema.String },
});

export type PaymentDue = typeof PaymentDue.Type;

export const InvoiceNumberEntry = Schema.TaggedUnion({
  Suggested: { number: Schema.NullOr(Schema.String) },
  Typed: { text: Schema.String },
});

export type InvoiceNumberEntry = typeof InvoiceNumberEntry.Type;

export const VatChoice = Schema.TaggedUnion({
  FollowsBuyer: {},
  Chosen: { treatment: VatTreatment },
});

export type VatChoice = typeof VatChoice.Type;

export interface InvoiceItemForm {
  readonly key: number;
  readonly name: string;
  readonly quantity: string;
  readonly unit: string;
  readonly unitPrice: string;
}

export interface InvoiceForm {
  readonly number: InvoiceNumberEntry;
  readonly issueDate: string;
  readonly saleDate: string;
  readonly paymentDue: PaymentDue;
  readonly currency: CurrencyCode;
  readonly lumpSumRate: LumpSumRate;
  readonly vat: VatChoice;
  readonly buyerId: BuyerId | null;
  readonly buyer: InvoiceBuyerDraft;
  readonly items: ReadonlyArray<InvoiceItemForm>;
  readonly notes: string;
  readonly paidOn: string;
}

export type InvoiceItemField = "name" | "quantity" | "unitPrice";

export type InvoiceFormField =
  | "number"
  | "paymentDueDate"
  | "notes"
  | `items.${number}.${InvoiceItemField}`;

export const itemFieldOf = (key: number, field: InvoiceItemField): InvoiceFormField =>
  `items.${key}.${field}`;

export const DEFAULT_ITEM_UNIT = "godz.";

const DEFAULT_DUE_IN_DAYS = 14;

const PLN = CurrencyCode.make("PLN");

const NO_BUYER: InvoiceBuyerDraft = { name: null, taxIdentifier: null, address: null, email: null };

const isIsoDate = Schema.is(IsoDate);

const isDocumentNumber = Schema.is(DocumentNumber);

const isItemName = Schema.is(ItemName);

const isItemUnit = Schema.is(ItemUnit);

const isQuantity = Schema.is(QuantityThousandths);

const isUnitPrice = Schema.is(UnitPriceMinor);

const isInvoiceNotes = Schema.is(InvoiceNotes);

const QUANTITY_PATTERN = /^(?<whole>\d+)(?:[.,](?<fraction>\d*))?$/u;

const QUANTITY_DECIMALS = 3;

export const parseQuantityThousandths = (raw: string): Option.Option<number> => {
  const groups = QUANTITY_PATTERN.exec(raw.trim().replace(/\s+/gu, ""))?.groups;
  const fraction = groups?.["fraction"] ?? "";

  if (groups === undefined || fraction.length > QUANTITY_DECIMALS) return Option.none();

  const thousandths =
    Number(groups["whole"]) * 1000 + Number(fraction.padEnd(QUANTITY_DECIMALS, "0"));

  return Number.isSafeInteger(thousandths) ? Option.some(thousandths) : Option.none();
};

export const formatQuantity = (thousandths: number): string => {
  const whole = Math.floor(thousandths / 1000);

  const fraction = String(thousandths % 1000)
    .padStart(QUANTITY_DECIMALS, "0")
    .replace(/0+$/u, "");

  return fraction === "" ? String(whole) : `${String(whole)},${fraction}`;
};

const emptyItem = (key: number): InvoiceItemForm => ({
  key,
  name: "",
  quantity: "",
  unit: DEFAULT_ITEM_UNIT,
  unitPrice: "",
});

export const addInvoiceItem = (
  items: ReadonlyArray<InvoiceItemForm>,
): ReadonlyArray<InvoiceItemForm> =>
  items.length >= MAX_INVOICE_ITEMS
    ? items
    : [...items, emptyItem(Math.max(-1, ...items.map((item) => item.key)) + 1)];

export const removeInvoiceItem = (
  items: ReadonlyArray<InvoiceItemForm>,
  key: number,
): ReadonlyArray<InvoiceItemForm> => {
  const kept = items.filter((item) => item.key !== key);

  return kept.length === 0 ? [emptyItem(key + 1)] : kept;
};

interface NewInvoice {
  readonly today: string;
  readonly lumpSumRate: LumpSumRate;
}

export const newInvoiceForm = ({ today, lumpSumRate }: NewInvoice): InvoiceForm => ({
  number: InvoiceNumberEntry.cases.Suggested.make({ number: null }),
  issueDate: today,
  saleDate: today,
  paymentDue: PaymentDue.cases.InDays.make({ days: DEFAULT_DUE_IN_DAYS }),
  currency: PLN,
  lumpSumRate,
  vat: VatChoice.cases.FollowsBuyer.make({}),
  buyerId: null,
  buyer: NO_BUYER,
  items: [emptyItem(0)],
  notes: "",
  paidOn: "",
});

export const vatTreatmentFollowing = (buyer: InvoiceBuyerDraft): VatTreatment =>
  defaultVatTreatment(buyer) ?? "exempt";

export const vatTreatmentOf = ({ vat, buyer }: InvoiceForm): VatTreatment =>
  VatChoice.match(vat, {
    FollowsBuyer: () => vatTreatmentFollowing(buyer),
    Chosen: ({ treatment }) => treatment,
  });

export const paymentDueDateOf = ({ paymentDue, issueDate }: InvoiceForm): string =>
  PaymentDue.match(paymentDue, {
    InDays: ({ days }) => (isIsoDate(issueDate) ? shiftDays(issueDate, days) : ""),
    OnDate: ({ date }) => date,
  });

const paymentDueOf = ({ issueDate, paymentDueDate }: InvoiceDraftContent): PaymentDue => {
  if (paymentDueDate === null) {
    return issueDate === null
      ? PaymentDue.cases.InDays.make({ days: DEFAULT_DUE_IN_DAYS })
      : PaymentDue.cases.OnDate.make({ date: "" });
  }

  const days =
    issueDate === null
      ? undefined
      : DUE_IN_DAYS.find((preset) => shiftDays(issueDate, preset) === paymentDueDate);

  return days === undefined
    ? PaymentDue.cases.OnDate.make({ date: paymentDueDate })
    : PaymentDue.cases.InDays.make({ days });
};

const decimalComma = (minor: number): string => formatGroszeDecimal(minor).replace(".", ",");

const itemFormOf = (item: InvoiceItemDraft, key: number): InvoiceItemForm => ({
  key,
  name: item.name ?? "",
  quantity: item.quantity === null ? "" : formatQuantity(item.quantity),
  unit: item.unit ?? DEFAULT_ITEM_UNIT,
  unitPrice: item.unitPriceMinor === null ? "" : decimalComma(item.unitPriceMinor),
});

export const formOfInvoiceDraft = (
  content: InvoiceDraftContent,
  defaultRate: LumpSumRate,
): InvoiceForm => ({
  number: InvoiceNumberEntry.cases.Typed.make({ text: content.number ?? "" }),
  issueDate: content.issueDate ?? "",
  saleDate: content.saleDate ?? "",
  paymentDue: paymentDueOf(content),
  currency: content.currency,
  lumpSumRate: content.lumpSumRate ?? defaultRate,
  vat:
    content.vatTreatment === null || content.vatTreatment === vatTreatmentFollowing(content.buyer)
      ? VatChoice.cases.FollowsBuyer.make({})
      : VatChoice.cases.Chosen.make({ treatment: content.vatTreatment }),
  buyerId: content.buyerId,
  buyer: content.buyer,
  items: content.items.length === 0 ? [emptyItem(0)] : content.items.map(itemFormOf),
  notes: content.notes ?? "",
  paidOn: content.paidOn ?? "",
});

export const similarInvoiceForm = (source: InvoiceDraftContent, fresh: NewInvoice): InvoiceForm => {
  const { currency, lumpSumRate, vat, buyerId, buyer, items, paymentDue } = formOfInvoiceDraft(
    source,
    fresh.lumpSumRate,
  );

  const blank = newInvoiceForm(fresh);

  return {
    ...blank,
    currency,
    lumpSumRate,
    vat,
    buyerId,
    buyer,
    items,
    paymentDue: PaymentDue.guards.InDays(paymentDue) ? paymentDue : blank.paymentDue,
  };
};

export const numberTextOf = (entry: InvoiceNumberEntry): string =>
  InvoiceNumberEntry.match(entry, {
    Suggested: ({ number }) => number ?? "",
    Typed: ({ text }) => text,
  });

const quantityError = (typed: string): string => {
  const groups = QUANTITY_PATTERN.exec(typed.replace(/\s+/gu, ""))?.groups;

  if (groups === undefined) return "Wpisz ilość liczbą, na przykład 160 albo 1,5.";

  if ((groups["fraction"] ?? "").length > QUANTITY_DECIMALS) {
    return "Ilość może mieć najwyżej trzy miejsca po przecinku.";
  }

  return Option.exists(parseQuantityThousandths(typed), (value) => value === 0)
    ? "Ilość musi być większa od zera."
    : `Ilość jest za duża. Najwyższa to ${formatQuantity(MAX_QUANTITY_THOUSANDTHS)}.`;
};

const unitPriceError = (minor: Option.Option<number>): string => {
  if (Option.isNone(minor)) return "Wpisz cenę liczbą, na przykład 150,00.";

  return minor.value < 0
    ? "Cena nie może być ujemna."
    : `Cena jest za duża. Najwyższa to ${decimalComma(MAX_UNIT_PRICE_MINOR)}.`;
};

interface ResolvedInvoiceForm {
  readonly content: InvoiceDraftContent;
  readonly errors: ReadonlyMap<InvoiceFormField, string>;
}

export const resolveInvoiceForm = (form: InvoiceForm): ResolvedInvoiceForm => {
  const errors = new Map<InvoiceFormField, string>();

  const number = numberTextOf(form.number).trim();
  const notes = form.notes.trim();
  const paymentDueDate = paymentDueDateOf(form);

  if (number !== "" && !isDocumentNumber(number)) {
    errors.set("number", "Numer faktury mieści najwyżej 256 znaków.");
  }

  if (notes !== "" && !isInvoiceNotes(notes)) {
    errors.set("notes", "Uwagi mieszczą najwyżej 256 znaków.");
  }

  if (isIsoDate(paymentDueDate) && isIsoDate(form.issueDate) && paymentDueDate < form.issueDate) {
    errors.set("paymentDueDate", "Termin płatności wypada przed datą wystawienia.");
  }

  const items = form.items.map((item): InvoiceItemDraft => {
    const name = item.name.trim();
    const unit = item.unit.trim();
    const typedQuantity = item.quantity.trim();
    const typedPrice = item.unitPrice.trim();
    const quantity = Option.getOrUndefined(parseQuantityThousandths(typedQuantity));
    const unitPrice = parseDecimalToGrosze(typedPrice);
    const unitPriceMinor = Option.getOrUndefined(unitPrice);

    if (name !== "" && !isItemName(name)) {
      errors.set(itemFieldOf(item.key, "name"), "Nazwa mieści najwyżej 512 znaków.");
    }

    if (typedQuantity !== "" && !isQuantity(quantity)) {
      errors.set(itemFieldOf(item.key, "quantity"), quantityError(typedQuantity));
    }

    if (typedPrice !== "" && !isUnitPrice(unitPriceMinor)) {
      errors.set(itemFieldOf(item.key, "unitPrice"), unitPriceError(unitPrice));
    }

    return {
      name: isItemName(name) ? name : null,
      quantity: isQuantity(quantity) ? quantity : null,
      unit: isItemUnit(unit) ? unit : null,
      unitPriceMinor: isUnitPrice(unitPriceMinor) ? unitPriceMinor : null,
    };
  });

  return {
    content: {
      number: isDocumentNumber(number) ? number : null,
      issueDate: isIsoDate(form.issueDate) ? form.issueDate : null,
      saleDate: isIsoDate(form.saleDate) ? form.saleDate : null,
      paymentDueDate: isIsoDate(paymentDueDate) ? paymentDueDate : null,
      lumpSumRate: form.lumpSumRate,
      vatTreatment: vatTreatmentOf(form),
      currency: form.currency,
      buyerId: form.buyerId,
      buyer: form.buyer,
      items,
      notes: isInvoiceNotes(notes) ? notes : null,
      paidOn: isIsoDate(form.paidOn) ? form.paidOn : null,
    },
    errors,
  };
};

const encodeContent = Schema.encodeOption(InvoiceDraftContent);

export const draftFingerprint = (content: InvoiceDraftContent): string =>
  JSON.stringify(Option.getOrElse(encodeContent(content), () => content));

export const itemValueMinor = ({ quantity, unitPriceMinor }: InvoiceItemDraft): number | null =>
  quantity === null || unitPriceMinor === null ? null : lineValueMinor(quantity, unitPriceMinor);

export const totalMinorOf = (items: ReadonlyArray<InvoiceItemDraft>): number =>
  items.reduce((sum, item) => sum + (itemValueMinor(item) ?? 0), 0);

export const issueDateChange = (form: InvoiceForm, issueDate: string): InvoiceForm => ({
  ...form,
  issueDate,
  number:
    InvoiceNumberEntry.guards.Suggested(form.number) &&
    isIsoDate(issueDate) &&
    issueDate !== form.issueDate
      ? InvoiceNumberEntry.cases.Suggested.make({ number: null })
      : form.number,
});

export const awaitsSuggestedNumber = ({ number }: InvoiceForm): boolean =>
  InvoiceNumberEntry.guards.Suggested(number) && number.number === null;

export const suggestedNumberArrival = (
  form: InvoiceForm,
  arrival: { readonly issueDate: string; readonly number: string },
): InvoiceForm =>
  awaitsSuggestedNumber(form) && form.issueDate === arrival.issueDate
    ? { ...form, number: InvoiceNumberEntry.cases.Suggested.make({ number: arrival.number }) }
    : form;

export const suggestedNumberFailure = (form: InvoiceForm): InvoiceForm =>
  awaitsSuggestedNumber(form)
    ? { ...form, number: InvoiceNumberEntry.cases.Typed.make({ text: "" }) }
    : form;
