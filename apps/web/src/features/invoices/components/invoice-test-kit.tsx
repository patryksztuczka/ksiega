import { RegistryProvider } from "@effect/atom-react";
import { AccountingClient } from "@ksiega/client-runtime/accounting";
import type { AccountingClientApi } from "@ksiega/client-runtime/accounting";
import { clientLayer } from "@ksiega/client-runtime/atom-runtime";
import { McpClientDirectory, SignInMethodsClient } from "@ksiega/client-runtime/identity";
import { InvoiceNotFoundError } from "@ksiega/domain/accounting/accounting.errors";
import { BankAccount, BankAccountNumber, BankName } from "@ksiega/domain/accounting/bank-account";
import { Buyer, BuyerId, BuyerName, BuyerTaxIdentifier } from "@ksiega/domain/accounting/buyer";
import type { BuyerListing, SaveBuyerInput } from "@ksiega/domain/accounting/buyer";
import {
  draftContentOf,
  Invoice,
  InvoiceBooking,
  InvoiceBuyer,
  InvoiceDocument,
  InvoiceId,
  InvoiceLine,
  InvoiceSeller,
  InvoiceVat,
  ItemName,
  ItemUnit,
  QuantityThousandths,
  UnitPriceMinor,
} from "@ksiega/domain/accounting/invoice";
import type {
  InvoiceDraft,
  InvoiceDraftContent,
  InvoiceReview,
} from "@ksiega/domain/accounting/invoice";
import { CurrencyCode, Grosze, IsoDate, NonNegativeGrosze } from "@ksiega/domain/accounting/money";
import {
  City,
  CountryCode,
  PostalAddress,
  PostalCode,
  Street,
} from "@ksiega/domain/accounting/postal-address";
import { DocumentNumber, KsefNumber } from "@ksiega/domain/accounting/revenue-entry";
import { TaxOfficeCode } from "@ksiega/domain/accounting/tax-offices";
import {
  AccidentRateBps,
  BusinessName,
  FirstName,
  LastName,
  Nip,
  TaxpayerProfile,
} from "@ksiega/domain/accounting/taxpayer-profile";
import { render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { DateTime, Effect, Layer } from "effect";
import { Atom } from "effect/reactivity";
import { createMemoryRouter, RouterProvider } from "react-router";
import type { RouteObject } from "react-router";
import { expect } from "vite-plus/test";

const NOW = DateTime.makeUnsafe("2026-12-14T10:00:00Z");

export const DRAFT_ID = InvoiceId.make("0b2f4c1e-6f0a-4a57-9a43-5c1d2e3f4a5b");

export const SENT_ID = InvoiceId.make("7d9e8f10-1a2b-4c3d-8e4f-5a6b7c8d9e0f");

export const BUYER_ID = BuyerId.make("3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f");

const sellerAddress = new PostalAddress({
  countryCode: CountryCode.make("PL"),
  street: Street.make("ul. Prosta 12/3"),
  postalCode: PostalCode.make("00-950"),
  city: City.make("Warszawa"),
});

const plnAccount = new BankAccount({
  currency: CurrencyCode.make("PLN"),
  accountNumber: BankAccountNumber.make("61109010140000071219812874"),
  swift: null,
  bankName: BankName.make("Santander"),
});

const profile = new TaxpayerProfile({
  nip: Nip.make("5261040828"),
  firstName: FirstName.make("Jan"),
  lastName: LastName.make("Kowalski"),
  birthDate: IsoDate.make("1990-04-12"),
  taxOfficeCode: TaxOfficeCode.make("1435"),
  email: null,
  phone: null,
  isVatPayer: false,
  cashBasisPit: false,
  settlementPeriod: "monthly",
  defaultRate: "12",
  accidentRateBps: AccidentRateBps.make(167),
  healthCalcMethod: "progressive",
  priorYearRevenueGrosze: null,
  mainPkdCode: null,
  otherPkdCodes: [],
  businessName: BusinessName.make("Jan Kowalski Software"),
  businessAddress: sellerAddress,
  bankAccounts: [plnAccount],
  vatExemptionBasis: "art113_1",
  updatedAt: NOW,
});

export const savedBuyer = new Buyer({
  id: BUYER_ID,
  name: BuyerName.make("Pracownia Kodu sp. z o.o."),
  taxIdentifier: BuyerTaxIdentifier.cases.PolishNip.make({ nip: Nip.make("1234563218") }),
  address: new PostalAddress({
    countryCode: CountryCode.make("PL"),
    street: Street.make("ul. Długa 5"),
    postalCode: PostalCode.make("31-147"),
    city: City.make("Kraków"),
  }),
  email: null,
  updatedAt: NOW,
});

export const emptyContent: InvoiceDraftContent = {
  number: DocumentNumber.make("7/12/2026"),
  issueDate: IsoDate.make("2026-12-14"),
  saleDate: IsoDate.make("2026-12-14"),
  paymentDueDate: IsoDate.make("2026-12-28"),
  lumpSumRate: "12",
  vatTreatment: "exempt",
  currency: CurrencyCode.make("PLN"),
  buyerId: null,
  buyer: { name: null, taxIdentifier: null, address: null, email: null },
  items: [{ name: null, quantity: null, unit: ItemUnit.make("godz."), unitPriceMinor: null }],
  notes: null,
  paidOn: null,
};

export const draftOf = (id: InvoiceId, content: InvoiceDraftContent, revision = 1): InvoiceDraft =>
  Invoice.cases.Draft.make({ id, revision, content, rejection: null, updatedAt: NOW });

export const issuedDocument = new InvoiceDocument({
  number: DocumentNumber.make("6/12/2026"),
  issueDate: IsoDate.make("2026-12-01"),
  saleDate: IsoDate.make("2026-11-30"),
  paymentDueDate: IsoDate.make("2026-12-15"),
  currency: CurrencyCode.make("PLN"),
  seller: new InvoiceSeller({
    nip: profile.nip,
    name: "Jan Kowalski Software",
    address: sellerAddress,
  }),
  buyer: new InvoiceBuyer({
    name: savedBuyer.name,
    taxIdentifier: savedBuyer.taxIdentifier,
    address: savedBuyer.address,
    email: null,
  }),
  lines: [
    new InvoiceLine({
      name: ItemName.make("Usługi programistyczne"),
      quantity: QuantityThousandths.make(160_000),
      unit: ItemUnit.make("godz."),
      unitPriceMinor: UnitPriceMinor.make(15_000),
      valueMinor: NonNegativeGrosze.make(2_400_000),
    }),
  ],
  totalMinor: NonNegativeGrosze.make(2_400_000),
  bankAccount: plnAccount,
  paidOn: null,
  vat: InvoiceVat.cases.Exempt.make({ basis: "art113_1" }),
  lumpSumRate: "12",
  notes: null,
});

export const booking = InvoiceBooking.cases.Planned.make({
  revenueDate: IsoDate.make("2026-11-30"),
  lumpSumRate: "12",
  amountGrosze: Grosze.make(2_400_000),
  foreignCurrency: null,
});

const frozen = {
  id: SENT_ID,
  buyerId: BUYER_ID,
  document: issuedDocument,
  booking,
  ksefEnvironment: "test",
  frozenAt: NOW,
} as const;

export const sendingInvoice = Invoice.cases.Sending.make({ ...frozen, lastFailure: null });

export const processingInvoice = Invoice.cases.Processing.make({
  ...frozen,
  submission: {
    sessionReference: "20261214-SE-0000000001",
    invoiceReference: "20261214-EE-0000000001",
    submittedAt: NOW,
  },
  lastFailure: null,
});

export const acceptedInvoice = Invoice.cases.Accepted.make({
  ...frozen,
  ksefNumber: KsefNumber.make("5261040828-20261201-ABCDEF-123456-AB"),
  acceptedAt: NOW,
});

export const rejectedDraft = Invoice.cases.Draft.make({
  id: SENT_ID,
  revision: 2,
  content: draftContentOf(frozen),
  rejection: {
    code: 450,
    reason: "KSeF odrzucił fakturę (kod 450): Błąd weryfikacji semantyki dokumentu faktury.",
    rejectedAt: NOW,
  },
  updatedAt: NOW,
});

export const INVOICE_XML = "<Faktura><P_2>ZAŻÓŁĆ/16/2026</P_2></Faktura>";

export const INVOICE_XML_SHA256 = "MT1otTDEPKVY6Ebxd4fJQ56TmmZ8qwToLv-_7GWPTbU";

interface InvoicesSetup {
  readonly path: string;
  readonly routes: Array<RouteObject>;
  readonly drafts?: ReadonlyArray<InvoiceDraft>;
  readonly sent?: ReadonlyArray<Invoice>;
  readonly buyers?: ReadonlyArray<Buyer>;
  readonly review?: InvoiceReview;
  readonly reviewAfterSending?: InvoiceReview;
  readonly send?: AccountingClientApi["sendInvoice"];
  readonly checks?: ReadonlyArray<Invoice>;
}

export const renderInvoices = ({
  path,
  routes,
  drafts = [],
  sent = [],
  buyers = [],
  review,
  reviewAfterSending = review,
  send,
  checks = [],
}: InvoicesSetup) => {
  const stored = new Map<InvoiceId, Invoice>(
    [...drafts, ...sent].map((invoice) => [invoice.id, invoice]),
  );

  const savedDrafts: Array<InvoiceDraftContent> = [];
  const savedBuyers: Array<SaveBuyerInput> = [];
  const removedDrafts: Array<InvoiceId> = [];
  const sentRevisions: Array<number> = [];
  const checkedInvoices: Array<InvoiceId> = [];
  const answers = [...checks];

  const layer = Layer.mergeAll(
    Layer.mock(AccountingClient, {
      getTaxpayerProfile: Effect.succeed(profile),
      listBuyers: Effect.sync((): ReadonlyArray<BuyerListing> => [
        ...buyers.map((buyer) => ({ buyer, invoiceCount: 2, lastInvoiceDate: null })),
        ...savedBuyers.map((input) => ({
          buyer: new Buyer({ ...input, updatedAt: NOW }),
          invoiceCount: 0,
          lastInvoiceDate: null,
        })),
      ]),
      saveBuyer: (input) =>
        Effect.sync(() => {
          savedBuyers.push(input);

          return new Buyer({ ...input, updatedAt: NOW });
        }),
      listInvoices: () => Effect.sync(() => [...stored.values()]),
      getInvoice: (id) =>
        Effect.suspend(() => {
          const found = stored.get(id);

          return found === undefined
            ? Effect.fail(new InvoiceNotFoundError({ id }))
            : Effect.succeed(found);
        }),
      suggestInvoiceNumber: (issueDate) =>
        Effect.succeed(
          DocumentNumber.make(issueDate.startsWith("2020-01") ? "1/01/2020" : "8/12/2026"),
        ),
      saveInvoiceDraft: (id, content) =>
        Effect.sync(() => {
          const saved = stored.get(id);

          const draft = draftOf(
            id,
            content,
            saved !== undefined && Invoice.guards.Draft(saved) ? saved.revision + 1 : 1,
          );

          savedDrafts.push(content);
          stored.set(id, draft);

          return draft;
        }),
      removeInvoiceDraft: (id) =>
        Effect.sync(() => {
          removedDrafts.push(id);
          stored.delete(id);
        }),
      reviewInvoice: (id) =>
        Effect.suspend(() => {
          const answer = sentRevisions.length === 0 ? review : reviewAfterSending;

          return answer === undefined
            ? Effect.fail(new InvoiceNotFoundError({ id }))
            : Effect.succeed(answer);
        }),
      sendInvoice: (id, revision) =>
        Effect.suspend(() => {
          sentRevisions.push(revision);

          return send === undefined
            ? Effect.fail(new InvoiceNotFoundError({ id }))
            : Effect.tap(send(id, revision), (answer) => Effect.sync(() => stored.set(id, answer)));
        }),
      checkInvoice: (id) =>
        Effect.suspend(() => {
          const answer = answers.shift() ?? stored.get(id);

          checkedInvoices.push(id);

          if (answer === undefined) return Effect.fail(new InvoiceNotFoundError({ id }));

          stored.set(id, answer);

          return Effect.succeed(answer);
        }),
      getInvoiceXml: () => Effect.succeed({ fileName: "faktura-6-12-2026.xml", xml: INVOICE_XML }),
    }),
    Layer.mock(SignInMethodsClient, {}),
    Layer.mock(McpClientDirectory, {}),
  );

  const router = createMemoryRouter(routes, { initialEntries: [path] });

  render(
    <RegistryProvider initialValues={[Atom.initialValue(clientLayer, layer)]}>
      <RouterProvider router={router} />
    </RegistryProvider>,
  );

  const savedStatus = async () => {
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("Zapisano");
    });
  };

  return {
    user: userEvent.setup(),
    router,
    savedDrafts,
    savedBuyers,
    removedDrafts,
    sentRevisions,
    checkedInvoices,
    savedStatus,
  };
};
