import type { AccountingClientError } from "@ksiega/client-runtime/accounting";
import type {
  BuyerNotFoundError,
  InvoiceNotEditableError,
  InvoiceNotFoundError,
  NbpRateUnavailableError,
  TaxpayerProfileRequiredError,
} from "@ksiega/domain/accounting/accounting.errors";
import { BuyerTaxIdentifier } from "@ksiega/domain/accounting/buyer";
import { Invoice, InvoiceIssue, InvoiceVat } from "@ksiega/domain/accounting/invoice";
import type { InvoiceField, VatTreatment } from "@ksiega/domain/accounting/invoice";
import type { KsefEnvironment } from "@ksiega/domain/accounting/ksef";
import { formatGroszeDecimal } from "@ksiega/domain/accounting/money";
import type { PostalAddress } from "@ksiega/domain/accounting/postal-address";
import type { VatExemptionBasis } from "@ksiega/domain/accounting/taxpayer-profile";
import { DateTime, Match, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";

import { m } from "../../../paraglide/messages.js";
import { describeAccountingError, formatDatePl } from "../../accounting/index.ts";
import { countryName } from "./countries.ts";
import { formatQuantity } from "./invoice-draft.ts";

const DOMESTIC_CURRENCY = "PLN";

export const currencySuffix = (currency: string): string =>
  currency === DOMESTIC_CURRENCY ? "zł" : currency;

export const formatMinor = (minor: number, currency: string): string => {
  const [whole = "0", fraction = "00"] = formatGroszeDecimal(Math.abs(minor)).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/gu, "\u00a0");

  return `${minor < 0 ? "-" : ""}${grouped},${fraction}\u00a0${currencySuffix(currency)}`;
};

export const formatQuantityWithUnit = (thousandths: number, unit: string): string =>
  `${formatQuantity(thousandths)}\u00a0${unit}`;

const UNIT_PRICE_LABELS: ReadonlyMap<string, string> = new Map([
  ["godz.", "Cena za godzinę"],
  ["dzień", "Cena za dzień"],
  ["mies.", "Cena za miesiąc"],
  ["szt.", "Cena za sztukę"],
  ["usł.", "Cena za usługę"],
  ["kpl.", "Cena za komplet"],
  ["km", "Cena za kilometr"],
]);

export const ITEM_UNITS: ReadonlyArray<string> = [...UNIT_PRICE_LABELS.keys()];

export const unitPriceLabel = (unit: string): string =>
  UNIT_PRICE_LABELS.get(unit) ?? "Cena jednostkowa";

const EXEMPTION_BASIS = {
  art113_1: "art. 113 ust. 1 ustawy o VAT",
  art113_9: "art. 113 ust. 9 ustawy o VAT",
} satisfies Record<VatExemptionBasis, string>;

interface VatTreatmentCopy {
  readonly title: string;
  readonly choice: string;
  readonly explanation: string;
}

const VAT_TREATMENTS = {
  exempt: {
    title: "Sprzedaż zwolniona z VAT",
    choice: "Zwolniona z VAT",
    explanation:
      "Sprzedaż w Polsce albo dla osoby prywatnej. Korzystasz ze zwolnienia ustawionego w profilu.",
  },
  reverse_charge_eu: {
    title: "Usługa dla firmy z UE, VAT rozlicza nabywca",
    choice: "Usługa dla firmy z UE",
    explanation:
      "Nabywca ma numer VAT UE z innego kraju. Na fakturze nie ma polskiego VAT, a nabywca rozlicza go u siebie.",
  },
  outside_eu: {
    title: "Usługa dla nabywcy spoza UE, bez polskiego VAT",
    choice: "Usługa dla nabywcy spoza UE",
    explanation: "Nabywca ma siedzibę poza Unią. Usługa nie podlega polskiemu VAT.",
  },
} satisfies Record<VatTreatment, VatTreatmentCopy>;

const VAT_TREATMENT_ORDER: ReadonlyArray<VatTreatment> = [
  "exempt",
  "reverse_charge_eu",
  "outside_eu",
];

export const VAT_TREATMENT_OPTIONS = VAT_TREATMENT_ORDER.map((value) => ({
  value,
  label: VAT_TREATMENTS[value].choice,
  description: VAT_TREATMENTS[value].explanation,
}));

const VAT_BASIS_OF_TREATMENT = {
  exempt: (basis) => EXEMPTION_BASIS[basis],
  reverse_charge_eu: () => "odwrotne obciążenie",
  outside_eu: () => "sprzedaż poza Polską",
} satisfies Record<VatTreatment, (basis: VatExemptionBasis) => string>;

export const vatTreatmentTitle = (treatment: VatTreatment): string =>
  VAT_TREATMENTS[treatment].title;

export const vatTreatmentBasis = (treatment: VatTreatment, basis: VatExemptionBasis): string =>
  VAT_BASIS_OF_TREATMENT[treatment](basis);

export const vatSentence = (vat: InvoiceVat): string =>
  InvoiceVat.match(vat, {
    Exempt: ({ basis }) => `Sprzedaż zwolniona z VAT, ${EXEMPTION_BASIS[basis]}`,
    ReverseChargeEu: () => "Odwrotne obciążenie. VAT rozlicza nabywca.",
    OutsideEu: () => "Usługa nie podlega VAT w Polsce.",
  });

export const taxIdentifierLabel = (taxIdentifier: BuyerTaxIdentifier): string | undefined =>
  BuyerTaxIdentifier.match(taxIdentifier, {
    PolishNip: ({ nip }) => `NIP ${nip}`,
    EuVat: ({ number }) => `VAT UE ${number}`,
    Foreign: ({ value }) => `Nr podatkowy ${value}`,
    None: () => undefined,
  });

export const addressLines = ({
  street,
  postalCode,
  city,
  countryCode,
}: PostalAddress): ReadonlyArray<string> => [
  street,
  `${postalCode} ${city}`,
  ...(countryCode === "PL" ? [] : [countryName(countryCode)]),
];

export const addressLine = (address: PostalAddress): string => addressLines(address).join(", ");

export const invoiceCountLabel = (count: number): string => {
  if (count === 0) return "bez faktur";

  if (count === 1) return "1 faktura";

  const lastTwo = count % 100;
  const last = count % 10;

  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)
    ? `${String(count)} faktury`
    : `${String(count)} faktur`;
};

const changeFormat = new Intl.DateTimeFormat("pl-PL", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export const formatChangedAt = (changedAt: DateTime.Utc): string =>
  changeFormat.format(DateTime.toEpochMillis(changedAt));

export type SentInvoice = Exclude<Invoice, { readonly _tag: "Draft" }>;

interface SentStatus {
  readonly label: string;
  readonly tone: "neutral" | "brand" | "success";
}

const SENT_STATUS = {
  Sending: { label: "W drodze do KSeF", tone: "neutral" },
  Processing: { label: "KSeF sprawdza", tone: "brand" },
  Accepted: { label: "Przyjęta", tone: "success" },
} satisfies Record<SentInvoice["_tag"], SentStatus>;

export const sentStatus = (invoice: SentInvoice): SentStatus => SENT_STATUS[invoice._tag];

export const isTestEnvironment = (environment: KsefEnvironment): boolean => environment !== "prod";

export const KSEF_ENVIRONMENT_NAMES = {
  test: "środowisko testowe",
  demo: "środowisko demo",
  prod: "środowisko produkcyjne",
} satisfies Record<KsefEnvironment, string>;

export const SIMILAR_TO_PARAM = "wzor";

export const INVOICE_FIELD_IDS = {
  number: "inv-number",
  buyer: "inv-buyer",
  vat: "inv-vat",
  issueDate: "inv-issue-date",
  saleDate: "inv-sale-date",
  paymentDue: "inv-payment-due",
  lumpSumRate: "inv-rate",
  notes: "inv-notes",
  addItem: "inv-add-item",
} as const;

export type InvoiceItemPart = "name" | "quantity" | "unit" | "unitPriceMinor";

export const itemFieldId = (index: number, part: InvoiceItemPart): string =>
  `inv-item-${String(index)}-${part}`;

export const FIELDS_UNDER_MORE: ReadonlyArray<string> = [
  INVOICE_FIELD_IDS.lumpSumRate,
  INVOICE_FIELD_IDS.notes,
];

export const IssueFix = Schema.TaggedUnion({
  InvoiceField: { fieldId: Schema.String },
  Profile: {},
});

export type IssueFix = typeof IssueFix.Type;

export interface IssueLine {
  readonly sentence: string;
  readonly fix: IssueFix;
}

const inField = (fieldId: string): IssueFix => IssueFix.cases.InvoiceField.make({ fieldId });

const inProfile = IssueFix.cases.Profile.make({});

const MISSING_FIELDS = {
  number: { sentence: "Podaj numer faktury.", fix: inField(INVOICE_FIELD_IDS.number) },
  issueDate: { sentence: "Podaj datę wystawienia.", fix: inField(INVOICE_FIELD_IDS.issueDate) },
  saleDate: { sentence: "Podaj datę sprzedaży.", fix: inField(INVOICE_FIELD_IDS.saleDate) },
  paymentDueDate: {
    sentence: "Podaj termin płatności.",
    fix: inField(INVOICE_FIELD_IDS.paymentDue),
  },
  lumpSumRate: {
    sentence: "Wybierz stawkę ryczałtu, według której zaksięgujesz przychód.",
    fix: inField(INVOICE_FIELD_IDS.lumpSumRate),
  },
  vatTreatment: {
    sentence: "Wybierz, jak rozliczasz VAT na tej fakturze.",
    fix: inField(INVOICE_FIELD_IDS.vat),
  },
  "buyer.name": { sentence: "Podaj nazwę nabywcy.", fix: inField(INVOICE_FIELD_IDS.buyer) },
  "buyer.taxIdentifier": {
    sentence: "Podaj numer podatkowy nabywcy albo zaznacz, że go nie ma.",
    fix: inField(INVOICE_FIELD_IDS.buyer),
  },
  "buyer.address": { sentence: "Podaj adres nabywcy.", fix: inField(INVOICE_FIELD_IDS.buyer) },
} satisfies Record<InvoiceField, IssueLine>;

const BUYER_FIELDS: ReadonlyArray<InvoiceField> = [
  "buyer.name",
  "buyer.taxIdentifier",
  "buyer.address",
];

const ITEM_PARTS = {
  name: "nazwę",
  quantity: "ilość",
  unit: "jednostkę",
  unitPriceMinor: "cenę",
} satisfies Record<InvoiceItemPart, string>;

const ITEM_PART_ORDER: ReadonlyArray<InvoiceItemPart> = [
  "name",
  "quantity",
  "unit",
  "unitPriceMinor",
];

const listed = (words: ReadonlyArray<string>): string =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} i ${words.at(-1) ?? ""}`;

const itemLine = (index: number, parts: ReadonlyArray<InvoiceItemPart>): IssueLine => {
  const missing = ITEM_PART_ORDER.filter((part) => parts.includes(part));
  const [first = "name"] = missing;

  return {
    sentence: `Pozycja ${String(index + 1)}: podaj ${listed(missing.map((part) => ITEM_PARTS[part]))}.`,
    fix: inField(itemFieldId(index, first)),
  };
};

export const describeInvoiceIssues = (
  issues: ReadonlyArray<InvoiceIssue>,
): ReadonlyArray<IssueLine> => {
  const missing = issues.flatMap((issue) =>
    InvoiceIssue.guards.Missing(issue) ? [issue.field] : [],
  );

  const noBuyer = BUYER_FIELDS.every((field) => missing.includes(field));

  const incompleteItems = issues.flatMap((issue) =>
    InvoiceIssue.guards.ItemIncomplete(issue) ? [issue] : [],
  );

  const itemIndexes = [...new Set(incompleteItems.map((issue) => issue.index))].sort(
    (first, second) => first - second,
  );

  const lines = issues.flatMap((issue): ReadonlyArray<IssueLine> =>
    InvoiceIssue.match(issue, {
      Missing: ({ field }) => {
        if (noBuyer && (BUYER_FIELDS.includes(field) || field === "vatTreatment")) return [];

        return [MISSING_FIELDS[field]];
      },
      NoItems: () => [
        {
          sentence: "Dodaj co najmniej jedną pozycję.",
          fix: inField(INVOICE_FIELD_IDS.addItem),
        },
      ],
      ItemIncomplete: () => [],
      DueDateBeforeIssueDate: () => [
        {
          sentence: "Termin płatności wypada przed datą wystawienia. Popraw jedną z dat.",
          fix: inField(INVOICE_FIELD_IDS.paymentDue),
        },
      ],
      SellerIsVatPayer: () => [
        {
          sentence:
            "W profilu jesteś czynnym podatnikiem VAT. Faktur ze stawkami VAT jeszcze tu nie wystawisz.",
          fix: inProfile,
        },
      ],
      SellerProfileIncomplete: () => [
        {
          sentence:
            "W profilu brakuje adresu działalności. Na fakturze jest on adresem sprzedawcy.",
          fix: inProfile,
        },
      ],
      NoBankAccountForCurrency: ({ currency }) => [
        {
          sentence: `W profilu nie ma rachunku w ${currency}. Dodaj go albo zmień walutę faktury.`,
          fix: inProfile,
        },
      ],
    }),
  );

  return [
    ...(noBuyer ? [{ sentence: "Wybierz nabywcę.", fix: inField(INVOICE_FIELD_IDS.buyer) }] : []),
    ...lines,
    ...itemIndexes.map((index) =>
      itemLine(
        index,
        incompleteItems.flatMap((issue) => (issue.index === index ? [issue.field] : [])),
      ),
    ),
  ];
};

export type InvoiceError =
  | AccountingClientError
  | InvoiceNotFoundError
  | InvoiceNotEditableError
  | BuyerNotFoundError
  | TaxpayerProfileRequiredError
  | NbpRateUnavailableError;

export const describeInvoiceError = (error: InvoiceError): string | undefined =>
  Match.value(error).pipe(
    Match.tag("InvoiceNotFoundError", () => "Nie ma takiej faktury. Mogła zostać usunięta."),
    Match.tag(
      "InvoiceNotEditableError",
      () => "Ta faktura została już wysłana i nie można jej zmienić.",
    ),
    Match.tag("BuyerNotFoundError", () => "Tego nabywcy nie ma już na liście."),
    Match.tag(
      "TaxpayerProfileRequiredError",
      () =>
        "Najpierw uzupełnij profil podatnika. Dane z profilu trafiają na fakturę jako dane sprzedawcy.",
    ),
    Match.tag(
      "NbpRateUnavailableError",
      ({ currency, revenueDate }) =>
        `Nie udało się pobrać kursu NBP dla ${currency} na dzień przed ${formatDatePl(revenueDate)}. Bez kursu nie da się policzyć przychodu w złotych.`,
    ),
    Match.orElse(describeAccountingError),
  );

export const failureMessage = <A>(
  result: AsyncResult.AsyncResult<A, InvoiceError>,
): string | undefined =>
  AsyncResult.matchWithError(result, {
    onInitial: () => undefined,
    onSuccess: () => undefined,
    onError: describeInvoiceError,
    onDefect: (defect) => m.accounting_api_failed({ reason: String(defect) }),
  });
