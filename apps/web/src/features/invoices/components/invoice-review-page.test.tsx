import { AccountingUnavailableError } from "@ksiega/client-runtime/accounting";
import {
  InvoiceIncompleteError,
  InvoiceNotFoundError,
  InvoiceNumberTakenError,
  InvoiceRevisionMismatchError,
  KsefNotConfiguredError,
  NbpRateUnavailableError,
  TaxpayerProfileRequiredError,
} from "@ksiega/domain/accounting/accounting.errors";
import { Invoice, InvoiceIssue, InvoiceReview } from "@ksiega/domain/accounting/invoice";
import type { KsefEnvironment } from "@ksiega/domain/accounting/ksef";
import { CurrencyCode, IsoDate } from "@ksiega/domain/accounting/money";
import { DocumentNumber } from "@ksiega/domain/accounting/revenue-entry";
import { screen, within } from "@testing-library/react";
import { Deferred, Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { InvoiceReviewPage } from "./invoice-review-page.tsx";
import {
  booking,
  DRAFT_ID,
  issuedDocument,
  processingInvoice,
  rejectedDraft,
  renderInvoices,
} from "./invoice-test-kit.tsx";

const routes = [
  { path: "/faktury/:invoiceId/sprawdz", element: <InvoiceReviewPage /> },
  { path: "/faktury/:invoiceId", element: <p>Faktura po wysyłce</p> },
];

const path = `/faktury/${DRAFT_ID}/sprawdz?rok=2026`;

const readyFor = (ksefEnvironment: KsefEnvironment | null, revision = 1) =>
  InvoiceReview.cases.Ready.make({ revision, document: issuedDocument, booking, ksefEnvironment });

const taken = Invoice.cases.Processing.make({ ...processingInvoice, id: DRAFT_ID });

describe("the review of a draft", () => {
  it("shows the document and what sending will do when nothing is missing", async () => {
    renderInvoices({ routes, path, review: readyFor("prod") });

    const paper = await screen.findByRole("article", { name: "Faktura 6/12/2026" });

    expect(within(paper).getByText("Jan Kowalski Software")).toBeInTheDocument();
    expect(within(paper).getByText("Pracownia Kodu sp. z o.o.")).toBeInTheDocument();
    expect(
      within(paper).getByText("Sprzedaż zwolniona z VAT, art. 113 ust. 1 ustawy o VAT"),
    ).toBeInTheDocument();
    expect(within(paper).getByText("Płatność przelewem do 15.12.2026")).toBeInTheDocument();
    expect(within(paper).getByText("61 1090 1014 0000 0712 1981 2874")).toBeInTheDocument();
    expect(screen.getByText("24 000,00 zł z datą 30.11.2026, stawka 12%.")).toBeInTheDocument();
    expect(screen.getByText(/^Na środowisko produkcyjne\./u)).toBeInTheDocument();
    expect(screen.getByText("Nabywca odbierze fakturę w KSeF")).toBeInTheDocument();
    expect(screen.getByText(/^Wysyłki nie można cofnąć\./u)).toBeInTheDocument();
    expect(screen.queryByText(/^To próba\./u)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wyślij do KSeF" })).toBeEnabled();
    expect(screen.getAllByRole("link", { name: "Wróć do edycji" }).at(-1)).toHaveAttribute(
      "href",
      `/faktury/${DRAFT_ID}?rok=2026`,
    );
  });

  it("says that a test environment is a trial that books no revenue", async () => {
    renderInvoices({ routes, path, review: readyFor("demo") });

    expect(
      await screen.findByText(
        "To próba. Faktura trafi na środowisko demo KSeF, nie jest prawdziwą fakturą i przychód nie trafi do ewidencji.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wyślij do KSeF" })).toBeEnabled();
  });

  it("offers the KSeF connection instead of sending when there is none", async () => {
    renderInvoices({ routes, path, review: readyFor(null) });

    expect(await screen.findByRole("link", { name: "Połącz z KSeF" })).toHaveAttribute(
      "href",
      "/faktury/import?rok=2026",
    );
    expect(screen.getByText(/aplikacja nie jest połączona z KSeF/u)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Wyślij/u })).not.toBeInTheDocument();
  });

  it("writes each gap as a sentence that leads back to its field", async () => {
    renderInvoices({
      routes,
      path,
      review: InvoiceReview.cases.Incomplete.make({
        revision: 1,
        issues: [
          InvoiceIssue.cases.ItemIncomplete.make({ index: 0, field: "unitPriceMinor" }),
          InvoiceIssue.cases.NoBankAccountForCurrency.make({ currency: CurrencyCode.make("EUR") }),
        ],
      }),
    });

    expect(await screen.findByRole("link", { name: /Pozycja 1: podaj cenę\./u })).toHaveAttribute(
      "href",
      `/faktury/${DRAFT_ID}?rok=2026#inv-item-0-unitPriceMinor`,
    );
    expect(
      screen.getByRole("link", { name: /W profilu nie ma rachunku w EUR\./u }),
    ).toHaveAttribute("href", "/profil?rok=2026");
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Wyślij/u })).not.toBeInTheDocument();
  });

  it("says so when the invoice is gone", async () => {
    renderInvoices({ routes, path: `/faktury/${DRAFT_ID}/sprawdz` });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nie ma takiej faktury. Mogła zostać usunięta.",
    );
  });
});

describe("sending from the review", () => {
  it("sends the reviewed revision once, however often the button is pressed, then opens the invoice", async () => {
    const answer = Deferred.makeUnsafe<Invoice>();

    const { user, router, sentRevisions } = renderInvoices({
      routes,
      path,
      review: readyFor("prod", 4),
      send: () => Deferred.await(answer),
    });

    await user.click(await screen.findByRole("button", { name: "Wyślij do KSeF" }));

    const sending = screen.getByRole("button", { name: "Wysyłanie do KSeF…" });

    expect(sending).toBeDisabled();

    await user.click(sending);
    Deferred.doneUnsafe(answer, Effect.succeed(taken));

    expect(await screen.findByText("Faktura po wysyłce")).toBeInTheDocument();
    expect(sentRevisions).toEqual([4]);
    expect(router.state.location.pathname).toBe(`/faktury/${DRAFT_ID}`);
    expect(router.state.location.search).toBe("?rok=2026");
  });

  it("opens the invoice when KSeF sends it straight back", async () => {
    const { user, router } = renderInvoices({
      routes,
      path,
      review: readyFor("prod"),
      send: () => Effect.succeed(Invoice.cases.Draft.make({ ...rejectedDraft, id: DRAFT_ID })),
    });

    await user.click(await screen.findByRole("button", { name: "Wyślij do KSeF" }));

    expect(await screen.findByText("Faktura po wysyłce")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/faktury/${DRAFT_ID}`);
  });

  it("shows the current version and sends that one when the draft changed since the review", async () => {
    const { user, sentRevisions } = renderInvoices({
      routes,
      path,
      review: readyFor("prod", 1),
      reviewAfterSending: readyFor("prod", 2),
      send: (id, revision) =>
        revision === 2
          ? Effect.succeed(taken)
          : Effect.fail(new InvoiceRevisionMismatchError({ id, currentRevision: 2 })),
    });

    await user.click(await screen.findByRole("button", { name: "Wyślij do KSeF" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Faktura zmieniła się od czasu sprawdzenia, na przykład w innej karcie. Faktura nie została wysłana.",
    );

    await user.click(await screen.findByRole("button", { name: "Wyślij do KSeF" }));

    expect(await screen.findByText("Faktura po wysyłce")).toBeInTheDocument();
    expect(sentRevisions).toEqual([1, 2]);
  });

  it("lists what is missing when the invoice stopped being complete", async () => {
    const issues = [
      InvoiceIssue.cases.SellerProfileIncomplete.make({ field: "businessAddress" }),
    ] as const;

    const { user } = renderInvoices({
      routes,
      path,
      review: readyFor("prod"),
      reviewAfterSending: InvoiceReview.cases.Incomplete.make({ revision: 1, issues }),
      send: (id) => Effect.fail(new InvoiceIncompleteError({ id, issues })),
    });

    await user.click(await screen.findByRole("button", { name: "Wyślij do KSeF" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Faktura nie jest już gotowa do wysłania. Faktura nie została wysłana.",
    );
    expect(
      await screen.findByRole("link", { name: /W profilu brakuje adresu działalności\./u }),
    ).toHaveAttribute("href", "/profil?rok=2026");
    expect(screen.queryByRole("button", { name: /Wyślij/u })).not.toBeInTheDocument();
  });

  it("leads to the KSeF connection when it disappeared", async () => {
    const { user } = renderInvoices({
      routes,
      path,
      review: readyFor("prod"),
      reviewAfterSending: readyFor(null),
      send: () => Effect.fail(new KsefNotConfiguredError({ reason: "Brak połączenia." })),
    });

    await user.click(await screen.findByRole("button", { name: "Wyślij do KSeF" }));

    const alert = await screen.findByRole("alert");

    expect(alert).toHaveTextContent("Aplikacja nie jest już połączona z KSeF.");
    expect(within(alert).getByRole("link", { name: "Połącz z KSeF" })).toHaveAttribute(
      "href",
      "/faktury/import?rok=2026",
    );
    expect(screen.queryByRole("button", { name: /Wyślij/u })).not.toBeInTheDocument();
  });

  it.each([
    {
      failure: new InvoiceNumberTakenError({ number: DocumentNumber.make("6/12/2026") }),
      sentence: "Numer 6/12/2026 ma już inna wysłana faktura. Faktura nie została wysłana.",
      wayOut: { name: "Zmień numer", href: `/faktury/${DRAFT_ID}?rok=2026#inv-number` },
    },
    {
      failure: new NbpRateUnavailableError({
        currency: CurrencyCode.make("EUR"),
        revenueDate: IsoDate.make("2026-11-30"),
        reason: "NBP 503",
      }),
      sentence: "Nie udało się pobrać kursu NBP dla EUR na dzień przed 30.11.2026.",
      wayOut: undefined,
    },
    {
      failure: new TaxpayerProfileRequiredError({ reason: "Uzupełnij profil." }),
      sentence: "Profil podatnika jest niepełny. Faktura nie została wysłana.",
      wayOut: { name: "Otwórz profil", href: "/profil?rok=2026" },
    },
    {
      failure: new InvoiceNotFoundError({ id: DRAFT_ID }),
      sentence: "Tej faktury już nie ma.",
      wayOut: { name: "Wróć do faktur", href: "/faktury?rok=2026" },
    },
    {
      failure: new AccountingUnavailableError({ reason: "offline" }),
      sentence: "Ta sama faktura nie trafi do KSeF dwa razy.",
      wayOut: undefined,
    },
  ])("explains $failure._tag and keeps the draft", async ({ failure, sentence, wayOut }) => {
    const { user, router } = renderInvoices({
      routes,
      path,
      review: readyFor("prod"),
      send: () => Effect.fail(failure),
    });

    await user.click(await screen.findByRole("button", { name: "Wyślij do KSeF" }));

    const alert = await screen.findByRole("alert");

    expect(alert).toHaveTextContent(sentence);
    expect(
      within(alert)
        .queryAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual(wayOut === undefined ? [] : [wayOut.href]);
    expect(
      within(alert)
        .queryAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(wayOut === undefined ? [] : [wayOut.name]);
    expect(router.state.location.pathname).toBe(`/faktury/${DRAFT_ID}/sprawdz`);
    expect(screen.getByRole("button", { name: "Wyślij do KSeF" })).toBeEnabled();
  });
});
