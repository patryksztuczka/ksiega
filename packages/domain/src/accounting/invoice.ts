import { Array as Arr, Result, Schema, Struct } from "effect";

import { BankAccount } from "./bank-account.ts";
import {
  BuyerFields,
  BuyerId,
  BuyerTaxIdentifier,
  countryOfEuVatNumber,
  isEuMemberState,
} from "./buyer.ts";
import { KsefEnvironment } from "./ksef.ts";
import { CurrencyCode, Grosze, IsoDate, LumpSumRate, NonNegativeGrosze } from "./money.ts";
import { PostalAddress } from "./postal-address.ts";
import { DocumentNumber, ForeignCurrencyBasis, KsefNumber } from "./revenue-entry.ts";
import { Nip, VatExemptionBasis } from "./taxpayer-profile.ts";
import type { TaxpayerProfile } from "./taxpayer-profile.ts";

export const InvoiceId = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("InvoiceId"));

export type InvoiceId = typeof InvoiceId.Type;

export const MAX_QUANTITY_THOUSANDTHS = 100_000_000;

export const MAX_UNIT_PRICE_MINOR = 500_000_000;

export const MAX_INVOICE_ITEMS = 100;

export const QuantityThousandths = Schema.Int.check(
  Schema.isGreaterThan(0),
  Schema.isLessThanOrEqualTo(MAX_QUANTITY_THOUSANDTHS),
).pipe(Schema.brand("QuantityThousandths"));

export type QuantityThousandths = typeof QuantityThousandths.Type;

export const UnitPriceMinor = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(0),
  Schema.isLessThanOrEqualTo(MAX_UNIT_PRICE_MINOR),
).pipe(Schema.brand("UnitPriceMinor"));

export type UnitPriceMinor = typeof UnitPriceMinor.Type;

export const ItemName = Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(512)).pipe(
  Schema.brand("ItemName"),
);

export type ItemName = typeof ItemName.Type;

export const ItemUnit = Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(256)).pipe(
  Schema.brand("ItemUnit"),
);

export type ItemUnit = typeof ItemUnit.Type;

export const InvoiceNotes = Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(256)).pipe(
  Schema.brand("InvoiceNotes"),
);

export type InvoiceNotes = typeof InvoiceNotes.Type;

export const VatTreatment = Schema.Literals(["exempt", "reverse_charge_eu", "outside_eu"]);

export type VatTreatment = typeof VatTreatment.Type;

const nullable = Struct.map(Schema.NullOr);

export const InvoiceItemFields = {
  name: ItemName,
  quantity: QuantityThousandths,
  unit: ItemUnit,
  unitPriceMinor: UnitPriceMinor,
} as const;

export const InvoiceTermsFields = {
  number: DocumentNumber,
  issueDate: IsoDate,
  saleDate: IsoDate,
  paymentDueDate: IsoDate,
  lumpSumRate: LumpSumRate,
  vatTreatment: VatTreatment,
} as const;

export const InvoiceItemDraft = Schema.Struct(InvoiceItemFields).mapFields(nullable);

export type InvoiceItemDraft = typeof InvoiceItemDraft.Type;

export const InvoiceBuyerDraft = Schema.Struct(BuyerFields).mapFields(nullable);

export type InvoiceBuyerDraft = typeof InvoiceBuyerDraft.Type;

export const InvoiceDraftContent = Schema.Struct({
  ...Schema.Struct(InvoiceTermsFields).mapFields(nullable).fields,
  currency: CurrencyCode,
  buyerId: Schema.NullOr(BuyerId),
  buyer: InvoiceBuyerDraft,
  items: Schema.Array(InvoiceItemDraft).check(Schema.isMaxLength(MAX_INVOICE_ITEMS)),
  notes: Schema.NullOr(InvoiceNotes),
  paidOn: Schema.NullOr(IsoDate),
});

export type InvoiceDraftContent = typeof InvoiceDraftContent.Type;

export class InvoiceSeller extends Schema.Class<InvoiceSeller, { readonly brand: unique symbol }>(
  "InvoiceSeller",
)({
  nip: Nip,
  name: Schema.NonEmptyString,
  address: PostalAddress,
}) {}

export class InvoiceBuyer extends Schema.Class<InvoiceBuyer, { readonly brand: unique symbol }>(
  "InvoiceBuyer",
)(BuyerFields) {}

export class InvoiceLine extends Schema.Class<InvoiceLine, { readonly brand: unique symbol }>(
  "InvoiceLine",
)({
  ...InvoiceItemFields,
  valueMinor: NonNegativeGrosze,
}) {}

export const InvoiceVat = Schema.TaggedUnion({
  Exempt: { basis: VatExemptionBasis },
  ReverseChargeEu: {},
  OutsideEu: {},
});

export type InvoiceVat = typeof InvoiceVat.Type;

export class InvoiceDocument extends Schema.Class<
  InvoiceDocument,
  { readonly brand: unique symbol }
>("InvoiceDocument")({
  number: DocumentNumber,
  issueDate: IsoDate,
  saleDate: IsoDate,
  paymentDueDate: IsoDate,
  currency: CurrencyCode,
  seller: InvoiceSeller,
  buyer: InvoiceBuyer,
  lines: Schema.NonEmptyArray(InvoiceLine),
  totalMinor: NonNegativeGrosze,
  bankAccount: BankAccount,
  paidOn: Schema.NullOr(IsoDate),
  vat: InvoiceVat,
  lumpSumRate: LumpSumRate,
  notes: Schema.NullOr(InvoiceNotes),
}) {}

export const BookingSkipReason = Schema.Literals(["test_environment", "cash_basis_pit"]);

export type BookingSkipReason = typeof BookingSkipReason.Type;

export const InvoiceBooking = Schema.TaggedUnion({
  Planned: {
    revenueDate: IsoDate,
    lumpSumRate: LumpSumRate,
    amountGrosze: Grosze,
    foreignCurrency: Schema.NullOr(ForeignCurrencyBasis),
  },
  Skipped: { reason: BookingSkipReason },
});

export type InvoiceBooking = typeof InvoiceBooking.Type;

export const InvoiceRejection = Schema.Struct({
  code: Schema.NullOr(Schema.Int),
  reason: Schema.String,
  rejectedAt: Schema.DateTimeUtcFromString,
});

export type InvoiceRejection = typeof InvoiceRejection.Type;

export const KsefSubmission = Schema.Struct({
  sessionReference: Schema.NonEmptyString,
  invoiceReference: Schema.NonEmptyString,
  submittedAt: Schema.DateTimeUtcFromString,
});

export type KsefSubmission = typeof KsefSubmission.Type;

const frozen = {
  id: InvoiceId,
  buyerId: Schema.NullOr(BuyerId),
  document: InvoiceDocument,
  booking: InvoiceBooking,
  ksefEnvironment: KsefEnvironment,
  frozenAt: Schema.DateTimeUtcFromString,
} as const;

export const Invoice = Schema.TaggedUnion({
  Draft: {
    id: InvoiceId,
    revision: Schema.Int,
    content: InvoiceDraftContent,
    rejection: Schema.NullOr(InvoiceRejection),
    updatedAt: Schema.DateTimeUtcFromString,
  },
  Sending: { ...frozen, lastFailure: Schema.NullOr(Schema.String) },
  Processing: { ...frozen, submission: KsefSubmission, lastFailure: Schema.NullOr(Schema.String) },
  Accepted: { ...frozen, ksefNumber: KsefNumber, acceptedAt: Schema.DateTimeUtcFromString },
});

export type Invoice = typeof Invoice.Type;

export type InvoiceDraft = typeof Invoice.cases.Draft.Type;

export const InvoiceField = Schema.Literals([
  ...Struct.keys(InvoiceTermsFields),
  "buyer.name",
  "buyer.taxIdentifier",
  "buyer.address",
]);

export type InvoiceField = typeof InvoiceField.Type;

export const InvoiceIssue = Schema.TaggedUnion({
  Missing: { field: InvoiceField },
  NoItems: {},
  ItemIncomplete: { index: Schema.Int, field: Schema.Literals(Struct.keys(InvoiceItemFields)) },
  DueDateBeforeIssueDate: {},
  SellerIsVatPayer: {},
  SellerProfileIncomplete: { field: Schema.Literals(["businessAddress"]) },
  NoBankAccountForCurrency: { currency: CurrencyCode },
});

export type InvoiceIssue = typeof InvoiceIssue.Type;

export type InvoiceIssues = Arr.NonEmptyReadonlyArray<InvoiceIssue>;

export const InvoiceReview = Schema.TaggedUnion({
  Ready: {
    revision: Schema.Int,
    document: InvoiceDocument,
    booking: InvoiceBooking,
    ksefEnvironment: Schema.NullOr(KsefEnvironment),
  },
  Incomplete: { revision: Schema.Int, issues: Schema.NonEmptyArray(InvoiceIssue) },
});

export type InvoiceReview = typeof InvoiceReview.Type;

export const InvoiceXml = Schema.Struct({ fileName: Schema.String, xml: Schema.String });

export type InvoiceXml = typeof InvoiceXml.Type;

export interface InvoiceHeadline {
  readonly number: DocumentNumber | null;
  readonly buyerName: string | null;
  readonly issueDate: IsoDate | null;
  readonly saleDate: IsoDate | null;
  readonly totalMinor: number | null;
  readonly currency: CurrencyCode;
}

const THOUSANDTHS = 1000n;

const HALF_A_THOUSANDTH = 500n;

export const lineValueMinor = (
  quantity: QuantityThousandths,
  unitPriceMinor: UnitPriceMinor,
): NonNegativeGrosze =>
  NonNegativeGrosze.make(
    Number((BigInt(quantity) * BigInt(unitPriceMinor) + HALF_A_THOUSANDTH) / THOUSANDTHS),
  );

const treatmentOfBusinessIn = (countryCode: string | null): VatTreatment | null => {
  if (countryCode === null) return null;

  if (countryCode === "PL") return "exempt";

  return isEuMemberState(countryCode) ? "reverse_charge_eu" : "outside_eu";
};

export const defaultVatTreatment = ({
  taxIdentifier,
  address,
}: {
  readonly taxIdentifier: BuyerTaxIdentifier | null;
  readonly address: PostalAddress | null;
}): VatTreatment | null => {
  const countryCode = address?.countryCode ?? null;

  if (countryCode === "PL") return "exempt";

  if (taxIdentifier === null) return null;

  return BuyerTaxIdentifier.match(taxIdentifier, {
    PolishNip: () => "exempt",
    None: () => "exempt",
    EuVat: ({ number }) => {
      const numberCountry = countryOfEuVatNumber(number);

      return treatmentOfBusinessIn(isEuMemberState(numberCountry) ? numberCountry : countryCode);
    },
    Foreign: () => treatmentOfBusinessIn(countryCode),
  });
};

const vatOf = (treatment: VatTreatment, basis: VatExemptionBasis): InvoiceVat =>
  ({
    exempt: InvoiceVat.cases.Exempt.make({ basis }),
    reverse_charge_eu: InvoiceVat.cases.ReverseChargeEu.make({}),
    outside_eu: InvoiceVat.cases.OutsideEu.make({}),
  })[treatment];

const vatTreatmentOf = (vat: InvoiceVat): VatTreatment =>
  InvoiceVat.match(vat, {
    Exempt: () => "exempt",
    ReverseChargeEu: () => "reverse_charge_eu",
    OutsideEu: () => "outside_eu",
  });

type Completed<A> = Result.Result<A, InvoiceIssues>;

const issuesOf = (result: Completed<unknown>): ReadonlyArray<InvoiceIssue> =>
  Result.isFailure(result) ? result.failure : [];

const gather = <const Parts extends Readonly<Record<string, Completed<unknown>>>>(parts: Parts) => {
  const issues = Object.values(parts).flatMap(issuesOf);

  return Arr.isReadonlyArrayNonEmpty(issues) ? Result.fail(issues) : Result.all(parts);
};

const required = <A>(value: A | null, field: InvoiceField): Completed<A> =>
  value === null
    ? Result.fail([InvoiceIssue.cases.Missing.make({ field })])
    : Result.succeed(value);

const requiredInItem = <A>(
  value: A | null,
  index: number,
  field: keyof typeof InvoiceItemFields,
): Completed<A> =>
  value === null
    ? Result.fail([InvoiceIssue.cases.ItemIncomplete.make({ index, field })])
    : Result.succeed(value);

const completeLine = (item: InvoiceItemDraft, index: number): Completed<InvoiceLine> =>
  Result.map(
    gather({
      name: requiredInItem(item.name, index, "name"),
      quantity: requiredInItem(item.quantity, index, "quantity"),
      unit: requiredInItem(item.unit, index, "unit"),
      unitPriceMinor: requiredInItem(item.unitPriceMinor, index, "unitPriceMinor"),
    }),
    (line) =>
      new InvoiceLine({ ...line, valueMinor: lineValueMinor(line.quantity, line.unitPriceMinor) }),
  );

const completeLines = (
  items: ReadonlyArray<InvoiceItemDraft>,
): Completed<Arr.NonEmptyReadonlyArray<InvoiceLine>> => {
  const completedLines = items.map(completeLine);
  const issues = completedLines.flatMap(issuesOf);

  if (Arr.isReadonlyArrayNonEmpty(issues)) return Result.fail(issues);

  const lines = completedLines.flatMap((line) => (Result.isSuccess(line) ? [line.success] : []));

  return Arr.isReadonlyArrayNonEmpty(lines)
    ? Result.succeed(lines)
    : Result.fail([InvoiceIssue.cases.NoItems.make({})]);
};

const dueDateNotBeforeIssueDate = ({
  issueDate,
  paymentDueDate,
}: InvoiceDraftContent): Completed<void> =>
  issueDate !== null && paymentDueDate !== null && paymentDueDate < issueDate
    ? Result.fail([InvoiceIssue.cases.DueDateBeforeIssueDate.make({})])
    : Result.void;

const sellerIsVatExempt = (profile: TaxpayerProfile): Completed<void> =>
  profile.isVatPayer ? Result.fail([InvoiceIssue.cases.SellerIsVatPayer.make({})]) : Result.void;

const sellerAddressOf = (profile: TaxpayerProfile): Completed<PostalAddress> =>
  profile.businessAddress === null
    ? Result.fail([InvoiceIssue.cases.SellerProfileIncomplete.make({ field: "businessAddress" })])
    : Result.succeed(profile.businessAddress);

const bankAccountIn = (profile: TaxpayerProfile, currency: CurrencyCode): Completed<BankAccount> =>
  Result.fromNullishOr(
    profile.bankAccounts.find((account) => account.currency === currency),
    (): InvoiceIssues => [InvoiceIssue.cases.NoBankAccountForCurrency.make({ currency })],
  );

export const completeInvoiceDraft = (
  content: InvoiceDraftContent,
  profile: TaxpayerProfile,
): Result.Result<InvoiceDocument, InvoiceIssues> =>
  Result.map(
    gather({
      number: required(content.number, "number"),
      issueDate: required(content.issueDate, "issueDate"),
      saleDate: required(content.saleDate, "saleDate"),
      paymentDueDate: required(content.paymentDueDate, "paymentDueDate"),
      lumpSumRate: required(content.lumpSumRate, "lumpSumRate"),
      vatTreatment: required(content.vatTreatment, "vatTreatment"),
      buyerName: required(content.buyer.name, "buyer.name"),
      buyerTaxIdentifier: required(content.buyer.taxIdentifier, "buyer.taxIdentifier"),
      buyerAddress: required(content.buyer.address, "buyer.address"),
      lines: completeLines(content.items),
      dueDateNotBeforeIssueDate: dueDateNotBeforeIssueDate(content),
      sellerIsVatExempt: sellerIsVatExempt(profile),
      sellerAddress: sellerAddressOf(profile),
      bankAccount: bankAccountIn(profile, content.currency),
    }),
    (parts) =>
      new InvoiceDocument({
        number: parts.number,
        issueDate: parts.issueDate,
        saleDate: parts.saleDate,
        paymentDueDate: parts.paymentDueDate,
        currency: content.currency,
        seller: new InvoiceSeller({
          nip: profile.nip,
          name: profile.businessName ?? `${profile.firstName} ${profile.lastName}`,
          address: parts.sellerAddress,
        }),
        buyer: new InvoiceBuyer({
          name: parts.buyerName,
          taxIdentifier: parts.buyerTaxIdentifier,
          address: parts.buyerAddress,
          email: content.buyer.email,
        }),
        lines: parts.lines,
        totalMinor: NonNegativeGrosze.make(
          parts.lines.reduce((sum, line) => sum + line.valueMinor, 0),
        ),
        bankAccount: parts.bankAccount,
        paidOn: content.paidOn,
        vat: vatOf(parts.vatTreatment, profile.vatExemptionBasis),
        lumpSumRate: parts.lumpSumRate,
        notes: content.notes,
      }),
  );

export const draftContentOf = ({
  buyerId,
  document,
}: {
  readonly buyerId: BuyerId | null;
  readonly document: InvoiceDocument;
}): InvoiceDraftContent => ({
  number: document.number,
  issueDate: document.issueDate,
  saleDate: document.saleDate,
  paymentDueDate: document.paymentDueDate,
  lumpSumRate: document.lumpSumRate,
  vatTreatment: vatTreatmentOf(document.vat),
  currency: document.currency,
  buyerId,
  buyer: {
    name: document.buyer.name,
    taxIdentifier: document.buyer.taxIdentifier,
    address: document.buyer.address,
    email: document.buyer.email,
  },
  items: document.lines.map(({ name, quantity, unit, unitPriceMinor }) => ({
    name,
    quantity,
    unit,
    unitPriceMinor,
  })),
  notes: document.notes,
  paidOn: document.paidOn,
});

const draftTotalMinor = (items: ReadonlyArray<InvoiceItemDraft>): number | null => {
  const values = items.flatMap(({ quantity, unitPriceMinor }) =>
    quantity === null || unitPriceMinor === null ? [] : [lineValueMinor(quantity, unitPriceMinor)],
  );

  return values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0);
};

const headlineOfDocument = ({
  document,
}: {
  readonly document: InvoiceDocument;
}): InvoiceHeadline => ({
  number: document.number,
  buyerName: document.buyer.name,
  issueDate: document.issueDate,
  saleDate: document.saleDate,
  totalMinor: document.totalMinor,
  currency: document.currency,
});

export const invoiceHeadline = (invoice: Invoice): InvoiceHeadline =>
  Invoice.match(invoice, {
    Draft: ({ content }) => ({
      number: content.number,
      buyerName: content.buyer.name,
      issueDate: content.issueDate,
      saleDate: content.saleDate,
      totalMinor: draftTotalMinor(content.items),
      currency: content.currency,
    }),
    Sending: headlineOfDocument,
    Processing: headlineOfDocument,
    Accepted: headlineOfDocument,
  });
