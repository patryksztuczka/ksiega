import { defineContract, toRpcGroup, toToolkit } from "@ksiega/capability";
import { Schema } from "effect";

import { RpcAuthentication } from "../identity/authentication.ts";
import {
  BuyerNotFoundError,
  InvoiceIncompleteError,
  InvoiceNotEditableError,
  InvoiceNotFoundError,
  InvoiceNumberTakenError,
  InvoiceRevisionMismatchError,
  JpkDateRangeInvalidError,
  JpkExportEmptyError,
  KsefApiError,
  KsefAuthenticationError,
  KsefNotConfiguredError,
  NbpRateUnavailableError,
  RevenueEntryNotFoundError,
  TaxpayerProfileRequiredError,
  ZusPaymentNotFoundError,
  ZusPeriodsOverlapError,
} from "./accounting.errors.ts";
import { Buyer, BuyerId, BuyerListing, SaveBuyerInput } from "./buyer.ts";
import { Invoice, InvoiceDraftContent, InvoiceId, InvoiceReview, InvoiceXml } from "./invoice.ts";
import { JpkEwpExport, JpkEwpExportRequest } from "./jpk-ewp.ts";
import {
  FetchKsefInvoicesInput,
  ImportKsefInvoicesInput,
  KsefConnectionOverview,
  KsefConnectionStatus,
  KsefImportResult,
  KsefStagedInvoice,
  SaveKsefConnectionInput,
} from "./ksef.ts";
import { CurrencyCode, IsoDate } from "./money.ts";
import {
  DocumentNumber,
  NbpRateQuote,
  NewRevenueEntry,
  RevenueEntry,
  RevenueEntryId,
  RevenueEntryPatch,
} from "./revenue-entry.ts";
import { TaxYearSummary } from "./tax-summary.ts";
import { TaxpayerProfile, TaxpayerProfileInput } from "./taxpayer-profile.ts";
import { NewZusPayment, TaxYear, ZusPayment, ZusPaymentId } from "./zus-payment.ts";
import { ReplaceZusPeriodsInput, ZusPeriod } from "./zus-period.ts";

export const GetTaxpayerProfile = defineContract("getTaxpayerProfile", {
  title: "Get taxpayer profile",
  description:
    "Return the signed-in User's Taxpayer Profile (NIP, personal identity, tax office code, VAT status, settlement period, accident rate), or null when it has not been configured yet.",
  input: Schema.Struct({}),
  output: Schema.Struct({ profile: Schema.NullOr(TaxpayerProfile) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
});

export const SaveTaxpayerProfile = defineContract("saveTaxpayerProfile", {
  title: "Save taxpayer profile",
  description:
    "Create or replace the signed-in User's Taxpayer Profile used for JPK_EWP(4) headers, lump-sum tax calculations, ZUS dues, and KSeF authentication.",
  input: TaxpayerProfileInput,
  output: TaxpayerProfile,
  failure: Schema.Never,
  annotations: { idempotent: true },
});

export const ListRevenueEntries = defineContract("listRevenueEntries", {
  title: "List revenue entries",
  description:
    "List every Revenue Entry in the signed-in User's revenue register (ewidencja przychodów) for a tax year, ordered chronologically by revenue date, entry date, and creation time.",
  input: Schema.Struct({ year: TaxYear }),
  output: Schema.Struct({ entries: Schema.Array(RevenueEntry) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
});

export const CreateRevenueEntry = defineContract("createRevenueEntry", {
  title: "Create a revenue entry",
  description:
    "Record one Revenue Entry in ewidencja przychodów with entry date (K_2), revenue date (K_3), document number (K_4), optional KSeF number (K_5), optional counterparty tax identifier (K_6/K_7), PLN amount in grosze (K_8), lump-sum rate (K_9), optional notes (K_10), and optional foreign currency basis.",
  input: NewRevenueEntry,
  output: RevenueEntry,
  failure: Schema.Never,
});

export const UpdateRevenueEntry = defineContract("updateRevenueEntry", {
  title: "Update a revenue entry",
  description:
    "Modify fields on an existing Revenue Entry belonging to the signed-in User. Fails with RevenueEntryNotFoundError when the entry does not exist.",
  input: Schema.Struct({ id: RevenueEntryId, ...RevenueEntryPatch.fields }),
  output: RevenueEntry,
  failure: RevenueEntryNotFoundError,
  annotations: { idempotent: true },
});

export const RemoveRevenueEntry = defineContract("removeRevenueEntry", {
  title: "Remove a revenue entry",
  description:
    "Delete a Revenue Entry permanently. Fails with RevenueEntryNotFoundError when the signed-in User has no entry with that id.",
  input: Schema.Struct({ id: RevenueEntryId }),
  output: Schema.Void,
  failure: RevenueEntryNotFoundError,
  annotations: { destructive: true },
});

export const LookupNbpRate = defineContract("lookupNbpRate", {
  title: "Look up NBP average exchange rate",
  description:
    "Fetch the official NBP Table A mid exchange rate from the last business day strictly preceding revenueDate (art. 11a ust. 1 PIT).",
  input: Schema.Struct({ currency: CurrencyCode, revenueDate: IsoDate }),
  output: NbpRateQuote,
  failure: NbpRateUnavailableError,
  annotations: { readOnly: true, idempotent: true },
});

export const ListZusPayments = defineContract("listZusPayments", {
  title: "List ZUS payments",
  description:
    "List recorded ZUS Payments paid in or covering the given tax year for the signed-in User.",
  input: Schema.Struct({ year: TaxYear }),
  output: Schema.Struct({ payments: Schema.Array(ZusPayment) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
});

export const RecordZusPayment = defineContract("recordZusPayment", {
  title: "Record a ZUS payment",
  description:
    "Record an actual ZUS transfer with payment date, contribution month, deductible social contributions, health contribution (50% deductible), and non-deductible Labor Fund amount.",
  input: NewZusPayment,
  output: ZusPayment,
  failure: Schema.Never,
});

export const RemoveZusPayment = defineContract("removeZusPayment", {
  title: "Remove a ZUS payment",
  description:
    "Delete a recorded ZUS Payment permanently. Fails with ZusPaymentNotFoundError when the signed-in User has no payment with that id.",
  input: Schema.Struct({ id: ZusPaymentId }),
  output: Schema.Void,
  failure: ZusPaymentNotFoundError,
  annotations: { destructive: true },
});

export const ListZusPeriods = defineContract("listZusPeriods", {
  title: "List ZUS periods",
  description:
    "List the signed-in User's ZUS Periods ordered by start date: which ZUS Regime (ulga na start, preferential, Mały ZUS Plus, full) applied from which date, with voluntary sickness coverage and the Mały ZUS Plus base.",
  input: Schema.Struct({}),
  output: Schema.Struct({ periods: Schema.Array(ZusPeriod) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
});

export const ReplaceZusPeriods = defineContract("replaceZusPeriods", {
  title: "Replace ZUS periods",
  description:
    "Replace the signed-in User's whole list of ZUS Periods. Periods may not overlap; at most the last one may be open-ended (endDate null). Fails with ZusPeriodsOverlapError naming the two clashing periods.",
  input: ReplaceZusPeriodsInput,
  output: Schema.Struct({ periods: Schema.Array(ZusPeriod) }),
  failure: ZusPeriodsOverlapError,
  annotations: { idempotent: true },
});

export const GetTaxYearSummary = defineContract("getTaxYearSummary", {
  title: "Get tax and ZUS year summary",
  description:
    "Compute monthly or quarterly lump-sum tax advances (with art. 11 ust. 3 proportional social and 50% health deductions), expected monthly ZUS dues from the ZUS Periods in force each month reconciled against recorded ZUS Payments, and the 60k/300k health-insurance threshold reconciliation for a tax year.",
  input: Schema.Struct({ year: TaxYear }),
  output: TaxYearSummary,
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
});

export const ExportJpkEwp = defineContract("exportJpkEwp", {
  title: "Export JPK_EWP(4) XML",
  description:
    "Generate a JPK_EWP(4) version 1-0 XML file for the chosen date range and submission purpose (0 = on request, 1 = initial, 2 = correction) ready for local XSD verification and Klient JPK WEB.",
  input: JpkEwpExportRequest,
  output: JpkEwpExport,
  failure: Schema.Union([
    TaxpayerProfileRequiredError,
    JpkDateRangeInvalidError,
    JpkExportEmptyError,
  ]),
  annotations: { readOnly: true, idempotent: true },
});

export const GetKsefConnection = defineContract("getKsefConnection", {
  title: "Get KSeF connection status",
  description:
    "Return whether the signed-in User has a KSeF 2.0 connection configured (environment and last 4 token characters, never the plaintext token) and whether deployment encryption is enabled.",
  input: Schema.Struct({}),
  output: KsefConnectionOverview,
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
});

export const SaveKsefConnection = defineContract("saveKsefConnection", {
  title: "Save KSeF 2.0 connection",
  description:
    "Encrypt and save the signed-in User's KSeF 2.0 authorization token and target environment (test, demo, or prod).",
  input: SaveKsefConnectionInput,
  output: KsefConnectionStatus,
  failure: KsefNotConfiguredError,
  annotations: { idempotent: true },
});

export const RemoveKsefConnection = defineContract("removeKsefConnection", {
  title: "Remove KSeF connection",
  description: "Delete the signed-in User's stored KSeF 2.0 token and connection.",
  input: Schema.Struct({}),
  output: Schema.Void,
  failure: Schema.Never,
  annotations: { destructive: true },
});

export const FetchKsefInvoices = defineContract("fetchKsefInvoices", {
  title: "Fetch KSeF 2.0 sales invoices",
  description:
    "Authenticate to KSeF API 2.0 with the stored token, pull Subject1 sales invoices for the given date range, parse FA(3) line details and sale dates, resolve NBP D-1 rates for foreign currencies, and mark invoices already booked in ewidencja przychodów.",
  input: FetchKsefInvoicesInput,
  output: Schema.Struct({ invoices: Schema.Array(KsefStagedInvoice) }),
  failure: Schema.Union([
    TaxpayerProfileRequiredError,
    JpkDateRangeInvalidError,
    KsefNotConfiguredError,
    KsefAuthenticationError,
    KsefApiError,
  ]),
  annotations: { readOnly: true },
});

export const ImportKsefInvoices = defineContract("importKsefInvoices", {
  title: "Import staged KSeF invoices into revenue register",
  description:
    "Book one or more reviewed KSeF invoices into Revenue Entries, supporting multi-rate splits per invoice and idempotently skipping any KSeF number already present in the register.",
  input: ImportKsefInvoicesInput,
  output: KsefImportResult,
  failure: Schema.Never,
});

export const ListBuyers = defineContract("listBuyers", {
  title: "List buyers",
  description:
    "List the signed-in User's saved Buyers by name, each with the number of sent Invoices and the issue date of the last one.",
  input: Schema.Struct({}),
  output: Schema.Struct({ buyers: Schema.Array(BuyerListing) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
});

export const SaveBuyer = defineContract("saveBuyer", {
  title: "Save a buyer",
  description:
    "Create or replace a saved Buyer under an id the caller chooses (a fresh UUID for a new Buyer). Invoices that already carry this Buyer's data do not change. Fails with BuyerNotFoundError when the id belongs to another User's Buyer.",
  input: SaveBuyerInput,
  output: Buyer,
  failure: BuyerNotFoundError,
  annotations: { idempotent: true },
});

export const RemoveBuyer = defineContract("removeBuyer", {
  title: "Remove a buyer",
  description:
    "Delete a saved Buyer. Invoices keep the buyer data they were written with. Fails with BuyerNotFoundError when the User has no Buyer with that id.",
  input: Schema.Struct({ id: BuyerId }),
  output: Schema.Void,
  failure: BuyerNotFoundError,
  annotations: { destructive: true },
});

export const ListInvoices = defineContract("listInvoices", {
  title: "List invoices",
  description:
    "List the signed-in User's Invoices: every Invoice Draft and every Invoice still on its way to KSeF, then the Accepted Invoices issued in the given year.",
  input: Schema.Struct({ year: TaxYear }),
  output: Schema.Struct({ invoices: Schema.Array(Invoice) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
});

export const GetInvoice = defineContract("getInvoice", {
  title: "Get an invoice",
  description: "Return one Invoice in its current status.",
  input: Schema.Struct({ id: InvoiceId }),
  output: Schema.Struct({ invoice: Invoice }),
  failure: InvoiceNotFoundError,
  annotations: { readOnly: true, idempotent: true },
});

export const SuggestInvoiceNumber = defineContract("suggestInvoiceNumber", {
  title: "Suggest the next invoice number",
  description:
    "Suggest a number for a new Invoice from the User's previous invoice number and the issue date, for example 13/12/2026 after 12/12/2026.",
  input: Schema.Struct({ issueDate: IsoDate }),
  output: Schema.Struct({ number: DocumentNumber }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
});

export const SaveInvoiceDraft = defineContract("saveInvoiceDraft", {
  title: "Save an invoice draft",
  description:
    "Create or replace the whole content of an Invoice Draft under an id the caller chooses (a fresh UUID for a new draft). The content may be incomplete: any field may be null. Quantities are in thousandths, prices in minor units. Fails with InvoiceNotEditableError when the Invoice has already been sent.",
  input: Schema.Struct({ id: InvoiceId, content: InvoiceDraftContent }),
  output: Schema.Struct({ invoice: Invoice.cases.Draft }),
  failure: InvoiceNotEditableError,
  annotations: { idempotent: true },
});

export const RemoveInvoiceDraft = defineContract("removeInvoiceDraft", {
  title: "Remove an invoice draft",
  description:
    "Delete an Invoice Draft. An Invoice that has been sent cannot be removed and fails with InvoiceNotEditableError.",
  input: Schema.Struct({ id: InvoiceId }),
  output: Schema.Void,
  failure: Schema.Union([InvoiceNotFoundError, InvoiceNotEditableError]),
  annotations: { destructive: true },
});

export const ReviewInvoice = defineContract("reviewInvoice", {
  title: "Review an invoice draft before sending",
  description:
    "Check an Invoice Draft without changing it. Answers Ready with the Invoice Document exactly as it would be sent, the Revenue Booking it would create and the environment of the KSeF Connection (null when none is saved), or Incomplete with every issue that blocks sending. Carries the draft revision that was reviewed.",
  input: Schema.Struct({ id: InvoiceId }),
  output: Schema.Struct({ review: InvoiceReview }),
  failure: Schema.Union([
    InvoiceNotFoundError,
    InvoiceNotEditableError,
    TaxpayerProfileRequiredError,
    NbpRateUnavailableError,
  ]),
  annotations: { readOnly: true, idempotent: true },
});

export const SendInvoice = defineContract("sendInvoice", {
  title: "Send an invoice to KSeF",
  description:
    "Irreversible. Freeze the reviewed Invoice Draft into an Invoice Document, build its FA(3) XML and hand it to KSeF with the stored KSeF Connection. Pass the revision that reviewInvoice returned. Fails only when nothing was frozen or sent; afterwards the returned Invoice says how far it got: Processing when KSeF took the file, Sending with lastFailure when it is not known whether the file arrived, or a Draft with a rejection when KSeF certainly did not take it. Sending an Invoice that is already on its way or accepted moves it forward like checkInvoice and never submits it twice.",
  input: Schema.Struct({ id: InvoiceId, revision: Schema.Int }),
  output: Schema.Struct({ invoice: Invoice }),
  failure: Schema.Union([
    InvoiceNotFoundError,
    InvoiceIncompleteError,
    InvoiceRevisionMismatchError,
    InvoiceNumberTakenError,
    TaxpayerProfileRequiredError,
    KsefNotConfiguredError,
    NbpRateUnavailableError,
  ]),
  annotations: { destructive: true, openWorld: true, idempotent: true },
});

export const CheckInvoice = defineContract("checkInvoice", {
  title: "Check an invoice's progress in KSeF",
  description:
    "Move an Invoice that is on its way to KSeF one step forward. Calls KSeF and can submit the invoice again: for an Invoice in Sending, whose earlier attempt broke or has an unknown outcome, it sends the same stored FA(3) file once that attempt is two minutes old. For an Invoice in Processing it asks KSeF for the result. On acceptance the Invoice gets its KSeF Number and, when its Revenue Booking is Planned, one Revenue Entry is booked. On rejection it becomes a Draft again with KSeF's reason. A failed call to KSeF leaves the Invoice where it was with lastFailure set. Does nothing to a Draft or an Accepted Invoice.",
  input: Schema.Struct({ id: InvoiceId }),
  output: Schema.Struct({ invoice: Invoice }),
  failure: InvoiceNotFoundError,
  annotations: { openWorld: true, idempotent: true },
});

export const GetInvoiceXml = defineContract("getInvoiceXml", {
  title: "Get an invoice's FA(3) XML",
  description:
    "Return the exact FA(3) XML of an Invoice that has been sent, with a file name to save it under. Fails with InvoiceNotFoundError for a Draft, which has no XML yet.",
  input: Schema.Struct({ id: InvoiceId }),
  output: InvoiceXml,
  failure: InvoiceNotFoundError,
  annotations: { readOnly: true, idempotent: true },
});

export const AccountingContracts = [
  GetTaxpayerProfile,
  SaveTaxpayerProfile,
  ListRevenueEntries,
  CreateRevenueEntry,
  UpdateRevenueEntry,
  RemoveRevenueEntry,
  LookupNbpRate,
  ListZusPayments,
  RecordZusPayment,
  RemoveZusPayment,
  ListZusPeriods,
  ReplaceZusPeriods,
  GetTaxYearSummary,
  ExportJpkEwp,
  GetKsefConnection,
  SaveKsefConnection,
  RemoveKsefConnection,
  FetchKsefInvoices,
  ImportKsefInvoices,
  ListBuyers,
  SaveBuyer,
  RemoveBuyer,
  ListInvoices,
  GetInvoice,
  SuggestInvoiceNumber,
  SaveInvoiceDraft,
  RemoveInvoiceDraft,
  ReviewInvoice,
  SendInvoice,
  CheckInvoice,
  GetInvoiceXml,
] as const;

export class AccountingRpcs extends toRpcGroup(AccountingContracts).middleware(RpcAuthentication) {}

export const AccountingToolkit = toToolkit(AccountingContracts);
