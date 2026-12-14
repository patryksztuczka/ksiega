import type { BankAccount } from "@ksiega/domain/accounting/bank-account";
import { BuyerTaxIdentifier } from "@ksiega/domain/accounting/buyer";
import { InvoiceVat } from "@ksiega/domain/accounting/invoice";
import type {
  InvoiceBuyer,
  InvoiceDocument,
  InvoiceLine,
  InvoiceSeller,
} from "@ksiega/domain/accounting/invoice";
import { formatGroszeDecimal } from "@ksiega/domain/accounting/money";
import type { CurrencyCode } from "@ksiega/domain/accounting/money";
import type { PostalAddress } from "@ksiega/domain/accounting/postal-address";
import type { VatExemptionBasis } from "@ksiega/domain/accounting/taxpayer-profile";
import { DateTime } from "effect";

const FA_NAMESPACE = "http://crd.gov.pl/wzor/2025/06/25/13775/";

const SYSTEM_INFO = "ksiega";

const YES = "1";

const NO = "2";

const ORDINARY_INVOICE = "VAT";

const PAYMENT_BY_TRANSFER = "6";

const DOMESTIC_CURRENCY = "PLN";

const POLISH_PREFIX = "PL";

const POLISH_NRB = /^\d{26}$/;

const POLISH_IBAN = /^PL\d{26}$/;

const THOUSANDTHS = 1000;

const INDENT = "  ";

const EXEMPTION_BASIS_TEXT: Readonly<Record<VatExemptionBasis, string>> = {
  art113_1: "art. 113 ust. 1 ustawy o podatku od towarów i usług",
  art113_9: "art. 113 ust. 9 ustawy o podatku od towarów i usług",
};

interface VatMarking {
  readonly sellerPrefix: string | null;
  readonly totalField: "P_13_7" | "P_13_8" | "P_13_9";
  readonly lineRate: "zw" | "np I" | "np II";
  readonly buyerSettlesTax: boolean;
  readonly exemptionBasis: string | null;
}

const vatMarkingOf = (vat: InvoiceVat): VatMarking =>
  InvoiceVat.match(vat, {
    Exempt: ({ basis }): VatMarking => ({
      sellerPrefix: null,
      totalField: "P_13_7",
      lineRate: "zw",
      buyerSettlesTax: false,
      exemptionBasis: EXEMPTION_BASIS_TEXT[basis],
    }),
    ReverseChargeEu: (): VatMarking => ({
      sellerPrefix: POLISH_PREFIX,
      totalField: "P_13_9",
      lineRate: "np II",
      buyerSettlesTax: true,
      exemptionBasis: null,
    }),
    OutsideEu: (): VatMarking => ({
      sellerPrefix: null,
      totalField: "P_13_8",
      lineRate: "np I",
      buyerSettlesTax: false,
      exemptionBasis: null,
    }),
  });

const accountNumberOnInvoice = ({ accountNumber }: BankAccount, currency: CurrencyCode): string => {
  if (currency === DOMESTIC_CURRENCY) {
    return POLISH_IBAN.test(accountNumber)
      ? accountNumber.slice(POLISH_PREFIX.length)
      : accountNumber;
  }

  return POLISH_NRB.test(accountNumber) ? `${POLISH_PREFIX}${accountNumber}` : accountNumber;
};

type XmlElement = (indent: string) => ReadonlyArray<string>;

type XmlAttributes = ReadonlyArray<readonly [name: string, value: string]>;

const NOT_ALLOWED_IN_XML = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

const escapeXml = (value: string): string =>
  value
    .replaceAll(NOT_ALLOWED_IN_XML, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

const openingTag = (name: string, attributes: XmlAttributes): string =>
  [name, ...attributes.map(([key, value]) => `${key}="${escapeXml(value)}"`)].join(" ");

const text =
  (name: string, value: string, attributes: XmlAttributes = []): XmlElement =>
  (indent) => [`${indent}<${openingTag(name, attributes)}>${escapeXml(value)}</${name}>`];

const group =
  (name: string, children: ReadonlyArray<XmlElement>, attributes: XmlAttributes = []): XmlElement =>
  (indent) => [
    `${indent}<${openingTag(name, attributes)}>`,
    ...children.flatMap((child) => child(`${indent}${INDENT}`)),
    `${indent}</${name}>`,
  ];

const optionalText = (name: string, value: string | null): ReadonlyArray<XmlElement> =>
  value === null ? [] : [text(name, value)];

const saleDateWhenNotTheIssueDate = ({
  issueDate,
  saleDate,
}: InvoiceDocument): ReadonlyArray<XmlElement> =>
  saleDate === issueDate ? [] : [text("P_6", saleDate)];

const formatUtcDateTimeSeconds = (instant: DateTime.Utc): string =>
  `${DateTime.formatIso(instant).slice(0, 19)}Z`;

const formatQuantity = (thousandths: number): string => {
  const whole = String(Math.floor(thousandths / THOUSANDTHS));

  const fraction = String(thousandths % THOUSANDTHS)
    .padStart(3, "0")
    .replace(/0+$/u, "");

  return fraction === "" ? whole : `${whole}.${fraction}`;
};

const header = (generatedAt: DateTime.Utc): XmlElement =>
  group("Naglowek", [
    text("KodFormularza", "FA", [
      ["kodSystemowy", "FA (3)"],
      ["wersjaSchemy", "1-0E"],
    ]),
    text("WariantFormularza", "3"),
    text("DataWytworzeniaFa", formatUtcDateTimeSeconds(generatedAt)),
    text("SystemInfo", SYSTEM_INFO),
  ]);

const addressOf = ({ countryCode, street, postalCode, city }: PostalAddress): XmlElement =>
  group("Adres", [
    text("KodKraju", countryCode),
    text("AdresL1", street),
    text("AdresL2", `${postalCode} ${city}`),
  ]);

const sellerOf = (seller: InvoiceSeller, marking: VatMarking): XmlElement =>
  group("Podmiot1", [
    ...optionalText("PrefiksPodatnika", marking.sellerPrefix),
    group("DaneIdentyfikacyjne", [text("NIP", seller.nip), text("Nazwa", seller.name)]),
    addressOf(seller.address),
  ]);

const buyerIdentification = ({ taxIdentifier, address }: InvoiceBuyer): ReadonlyArray<XmlElement> =>
  BuyerTaxIdentifier.match(taxIdentifier, {
    PolishNip: ({ nip }) => [text("NIP", nip)],
    EuVat: ({ number }) => [text("KodUE", number.slice(0, 2)), text("NrVatUE", number.slice(2))],
    Foreign: ({ value }) => [text("KodKraju", address.countryCode), text("NrID", value)],
    None: () => [text("BrakID", YES)],
  });

const buyerOf = (buyer: InvoiceBuyer): XmlElement =>
  group("Podmiot2", [
    group("DaneIdentyfikacyjne", [...buyerIdentification(buyer), text("Nazwa", buyer.name)]),
    addressOf(buyer.address),
    text("JST", NO),
    text("GV", NO),
  ]);

const annotationsOf = (marking: VatMarking): XmlElement =>
  group("Adnotacje", [
    text("P_16", NO),
    text("P_17", NO),
    text("P_18", marking.buyerSettlesTax ? YES : NO),
    text("P_18A", NO),
    group(
      "Zwolnienie",
      marking.exemptionBasis === null
        ? [text("P_19N", YES)]
        : [text("P_19", YES), text("P_19A", marking.exemptionBasis)],
    ),
    group("NoweSrodkiTransportu", [text("P_22N", YES)]),
    text("P_23", NO),
    group("PMarzy", [text("P_PMarzyN", YES)]),
  ]);

const lineOf = (line: InvoiceLine, index: number, marking: VatMarking): XmlElement =>
  group("FaWiersz", [
    text("NrWierszaFa", String(index + 1)),
    text("P_7", line.name),
    text("P_8A", line.unit),
    text("P_8B", formatQuantity(line.quantity)),
    text("P_9A", formatGroszeDecimal(line.unitPriceMinor)),
    text("P_11", formatGroszeDecimal(line.valueMinor)),
    text("P_12", marking.lineRate),
  ]);

const paymentOf = ({
  paidOn,
  paymentDueDate,
  bankAccount,
  currency,
}: InvoiceDocument): XmlElement =>
  group("Platnosc", [
    ...(paidOn === null
      ? [group("TerminPlatnosci", [text("Termin", paymentDueDate)])]
      : [text("Zaplacono", YES), text("DataZaplaty", paidOn)]),
    text("FormaPlatnosci", PAYMENT_BY_TRANSFER),
    group("RachunekBankowy", [
      text("NrRB", accountNumberOnInvoice(bankAccount, currency)),
      ...optionalText("SWIFT", bankAccount.swift),
      ...optionalText("NazwaBanku", bankAccount.bankName),
      text("OpisRachunku", currency),
    ]),
  ]);

const notesOf = ({ notes }: InvoiceDocument): ReadonlyArray<XmlElement> =>
  notes === null ? [] : [group("Stopka", [group("Informacje", [text("StopkaFaktury", notes)])])];

const bodyOf = (document: InvoiceDocument, marking: VatMarking): XmlElement => {
  const total = formatGroszeDecimal(document.totalMinor);

  return group("Fa", [
    text("KodWaluty", document.currency),
    text("P_1", document.issueDate),
    text("P_2", document.number),
    ...saleDateWhenNotTheIssueDate(document),
    text(marking.totalField, total),
    text("P_15", total),
    annotationsOf(marking),
    text("RodzajFaktury", ORDINARY_INVOICE),
    ...document.lines.map((line, index) => lineOf(line, index, marking)),
    paymentOf(document),
  ]);
};

export const buildFa3InvoiceXml = (
  document: InvoiceDocument,
  generatedAt: DateTime.Utc,
): string => {
  const marking = vatMarkingOf(document.vat);

  const invoice = group(
    "Faktura",
    [
      header(generatedAt),
      sellerOf(document.seller, marking),
      buyerOf(document.buyer),
      bodyOf(document, marking),
      ...notesOf(document),
    ],
    [["xmlns", FA_NAMESPACE]],
  );

  return ['<?xml version="1.0" encoding="UTF-8"?>', ...invoice(""), ""].join("\n");
};
