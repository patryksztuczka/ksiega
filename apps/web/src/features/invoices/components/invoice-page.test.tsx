import {
  Invoice,
  InvoiceBooking,
  InvoiceIssue,
  InvoiceReview,
  ItemName,
  ItemUnit,
  QuantityThousandths,
  UnitPriceMinor,
} from "@ksiega/domain/accounting/invoice";
import { CurrencyCode, ExchangeRateScaled, Grosze, IsoDate } from "@ksiega/domain/accounting/money";
import { ForeignCurrencyBasis } from "@ksiega/domain/accounting/revenue-entry";
import { formatTypedDate, localToday, shiftDays } from "@ksiega/ui/lib/calendar";
import { screen, waitFor, within } from "@testing-library/react";
import type { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { InvoicePage, NewInvoicePage } from "./invoice-page.tsx";
import {
  acceptedInvoice,
  BUYER_ID,
  DRAFT_ID,
  draftOf,
  emptyContent,
  INVOICE_XML,
  INVOICE_XML_SHA256,
  processingInvoice,
  rejectedDraft,
  renderInvoices,
  savedBuyer,
  sendingInvoice,
  SENT_ID,
} from "./invoice-test-kit.tsx";

const today = localToday();

const dueIn14Days = shiftDays(today, 14);

const routes = [
  { path: "/faktury", element: <p>Lista faktur</p> },
  { path: "/faktury/nowa", element: <NewInvoicePage /> },
  { path: "/faktury/:invoiceId", element: <InvoicePage /> },
  { path: "/faktury/:invoiceId/sprawdz", element: <p>Sprawdzenie faktury</p> },
];

const typeNewBuyer = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(await screen.findByLabelText("NIP"), "123-456-32-18");
  await user.type(screen.getByLabelText("Nazwa"), "Nowa Fala sp. z o.o.");
  await user.type(screen.getByLabelText("Ulica i numer"), "ul. Marszałkowska 10");
  await user.type(screen.getByLabelText("Kod pocztowy"), "00590");
  await user.type(screen.getByLabelText("Miejscowość"), "Warszawa");
};

describe("a new invoice", () => {
  it("opens with a suggested number and is not saved until something changes", async () => {
    const { user, savedDrafts, router } = renderInvoices({
      routes,
      path: "/faktury/nowa?rok=2026",
    });

    expect(await screen.findByText("8/12/2026")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Nowa faktura", level: 2 })).toBeVisible();
    expect(router.state.location.pathname).toMatch(/^\/faktury\/[0-9a-f-]{36}$/u);
    expect(router.state.location.search).toBe("?rok=2026");
    expect(screen.getByLabelText("Jednostka pozycji 1")).toHaveTextContent("godz.");
    expect(screen.getByText(`Do ${formatTypedDate(dueIn14Days)}, przelewem.`)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Usuń wersję roboczą" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Faktury" }));

    expect(await screen.findByText("Lista faktur")).toBeInTheDocument();
    expect(savedDrafts).toEqual([]);
  });

  it("saves a draft once the user types, with the number it suggested", async () => {
    const { user, savedDrafts, savedStatus } = renderInvoices({
      routes,
      path: "/faktury/nowa",
    });

    await screen.findByText("8/12/2026");
    await user.type(screen.getByLabelText("Nazwa usługi lub towaru"), "Konsultacje");
    await user.type(screen.getByLabelText("Ilość"), "2,5");
    await user.type(screen.getByLabelText("Cena za godzinę"), "200");
    await savedStatus();

    expect(savedDrafts.at(-1)).toMatchObject({
      number: "8/12/2026",
      issueDate: today,
      paymentDueDate: dueIn14Days,
      vatTreatment: "exempt",
      items: [{ name: "Konsultacje", quantity: 2500, unit: "godz.", unitPriceMinor: 20_000 }],
    });
    expect(screen.getByText("500,00 zł", { selector: "b" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Usuń wersję roboczą" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Faktura 8/12/2026", level: 2 })).toBeVisible();
    expect(screen.getByText(/^Wersja robocza/u)).toBeVisible();
  });

  it("shows an error next to a price it cannot read and still saves the rest", async () => {
    const { user, savedDrafts, savedStatus } = renderInvoices({
      routes,
      path: "/faktury/nowa",
    });

    await screen.findByText("8/12/2026");
    await user.type(screen.getByLabelText("Nazwa usługi lub towaru"), "Konsultacje");
    await user.type(screen.getByLabelText("Cena za godzinę"), "sto");
    await user.tab();

    expect(screen.getByText("Wpisz cenę liczbą, na przykład 150,00.")).toBeInTheDocument();
    expect(screen.getByLabelText("Cena za godzinę")).toBeInvalid();

    await savedStatus();

    expect(savedDrafts.at(-1)?.items).toEqual([
      { name: "Konsultacje", quantity: null, unit: "godz.", unitPriceMinor: null },
    ]);
  });
});

describe("the buyer of an invoice", () => {
  it("fills the card from a saved buyer and links the draft to it", async () => {
    const { user, savedDrafts, savedStatus } = renderInvoices({
      routes,
      path: "/faktury/nowa",
      buyers: [savedBuyer],
    });

    await user.click(await screen.findByRole("button", { name: /Wybierz nabywcę/u }));
    await user.type(await screen.findByRole("searchbox", { name: "Szukaj nabywcy" }), "kod");
    await user.click(screen.getByRole("button", { name: /^Pracownia Kodu sp\. z o\.o\./u }));

    expect(await screen.findByText("ul. Długa 5, 31-147 Kraków")).toBeInTheDocument();
    expect(screen.getByText("NIP 1234563218")).toBeInTheDocument();
    expect(document.querySelector("#inv-buyer")).toHaveFocus();

    await savedStatus();

    expect(savedDrafts.at(-1)).toMatchObject({
      buyerId: BUYER_ID,
      buyer: { name: "Pracownia Kodu sp. z o.o." },
    });
  });

  it("saves a new buyer for later when the switch stays on", async () => {
    const { user, savedBuyers, savedDrafts, savedStatus } = renderInvoices({
      routes,
      path: "/faktury/nowa",
    });

    await user.click(await screen.findByRole("button", { name: /Wybierz nabywcę/u }));
    await typeNewBuyer(user);

    expect(screen.getByRole("switch", { name: /Zapisz na przyszłość/u })).toBeChecked();

    await user.click(screen.getByRole("button", { name: "Wybierz tego nabywcę" }));

    expect(await screen.findByText("ul. Marszałkowska 10, 00-590 Warszawa")).toBeInTheDocument();
    expect(savedBuyers).toMatchObject([
      { name: "Nowa Fala sp. z o.o.", address: { postalCode: "00-590", countryCode: "PL" } },
    ]);

    await savedStatus();

    expect(savedDrafts.at(-1)?.buyerId).toBe(savedBuyers[0]?.id);
  });

  it("puts a new buyer on the invoice only when the switch is off", async () => {
    const { user, savedBuyers, savedDrafts, savedStatus } = renderInvoices({
      routes,
      path: "/faktury/nowa",
    });

    await user.click(await screen.findByRole("button", { name: /Wybierz nabywcę/u }));
    await typeNewBuyer(user);
    await user.click(screen.getByRole("switch", { name: /Zapisz na przyszłość/u }));
    await user.click(screen.getByRole("button", { name: "Wybierz tego nabywcę" }));

    expect(await screen.findByText("ul. Marszałkowska 10, 00-590 Warszawa")).toBeInTheDocument();

    await savedStatus();

    expect(savedBuyers).toEqual([]);
    expect(savedDrafts.at(-1)).toMatchObject({
      buyerId: null,
      buyer: { name: "Nowa Fala sp. z o.o." },
    });
  });

  it("names what a new buyer lacks instead of choosing it", async () => {
    const { user, savedBuyers } = renderInvoices({
      routes,
      path: "/faktury/nowa",
    });

    await user.click(await screen.findByRole("button", { name: /Wybierz nabywcę/u }));
    await user.type(await screen.findByLabelText("NIP"), "123");
    await user.click(screen.getByRole("button", { name: "Wybierz tego nabywcę" }));

    expect(screen.getByLabelText("NIP")).toBeInvalid();
    expect(screen.getByLabelText("NIP")).toHaveFocus();
    expect(screen.getByLabelText("Nazwa")).toBeInvalid();
    expect(savedBuyers).toEqual([]);
  });
});

describe("a draft", () => {
  const draft = draftOf(DRAFT_ID, {
    ...emptyContent,
    items: [
      {
        name: ItemName.make("Konsultacje"),
        quantity: QuantityThousandths.make(3000),
        unit: ItemUnit.make("godz."),
        unitPriceMinor: UnitPriceMinor.make(20_000),
      },
    ],
  });

  it("opens again with what was saved and does not save it back unchanged", async () => {
    const { user, savedDrafts } = renderInvoices({
      routes,
      path: `/faktury/${DRAFT_ID}`,
      drafts: [draft],
    });

    expect(await screen.findByLabelText("Nazwa usługi lub towaru")).toHaveValue("Konsultacje");
    expect(screen.getByLabelText("Ilość")).toHaveValue("3");
    expect(screen.getByLabelText("Cena za godzinę")).toHaveValue("200,00");
    expect(screen.getByRole("heading", { name: "Faktura 7/12/2026", level: 2 })).toBeVisible();
    expect(screen.getByText(/^Wersja robocza/u)).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getAllByText("600,00 zł")).toHaveLength(2);

    await user.click(screen.getByRole("link", { name: "Faktury" }));

    expect(await screen.findByText("Lista faktur")).toBeInTheDocument();
    expect(savedDrafts).toEqual([]);
  });

  it("asks for a new number when the issue date changes, unless the number was typed", async () => {
    const { user, savedDrafts, savedStatus } = renderInvoices({
      routes,
      path: "/faktury/nowa",
    });

    const issueDate = await screen.findByLabelText("Data wystawienia");

    await screen.findByText("8/12/2026");
    await user.clear(issueDate);
    await user.type(issueDate, "02.01.2020");

    expect(await screen.findByRole("heading", { name: "Faktura 1/01/2020" })).toBeVisible();

    await savedStatus();

    expect(savedDrafts.map(({ number, issueDate: date }) => ({ number, date }))).toEqual([
      { number: "8/12/2026", date: null },
      { number: null, date: "2020-01-02" },
      { number: "1/01/2020", date: "2020-01-02" },
    ]);

    await user.click(screen.getByRole("button", { name: "Zmień numer" }));
    await user.clear(screen.getByLabelText("Numer faktury"));
    await user.type(screen.getByLabelText("Numer faktury"), "FV/9");
    await user.clear(issueDate);
    await user.type(issueDate, "14.12.2026");
    await user.tab();

    expect(await screen.findByRole("heading", { name: "Faktura FV/9" })).toBeVisible();

    await waitFor(() => {
      expect(savedDrafts.at(-1)).toMatchObject({ number: "FV/9", issueDate: "2026-12-14" });
    });
  });

  it("asks before it is removed, then leaves for the list", async () => {
    const { user, removedDrafts, router } = renderInvoices({
      routes,
      path: `/faktury/${DRAFT_ID}?rok=2026`,
      drafts: [draft],
    });

    await user.click(await screen.findByRole("button", { name: "Usuń wersję roboczą" }));

    const dialog = screen.getByRole("alertdialog", { name: "Usunąć wersję roboczą?" });

    expect(removedDrafts).toEqual([]);

    await user.click(within(dialog).getByRole("button", { name: "Zostaw" }));

    expect(removedDrafts).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Usuń wersję roboczą" }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Usuń wersję roboczą" }),
    );

    expect(await screen.findByText("Lista faktur")).toBeInTheDocument();
    expect(removedDrafts).toEqual([DRAFT_ID]);
    expect(router.state.location.pathname).toBe("/faktury");
  });

  it("is saved before the review opens", async () => {
    const { user, savedDrafts, router } = renderInvoices({
      routes,
      path: `/faktury/${DRAFT_ID}`,
      drafts: [draft],
      review: InvoiceReview.cases.Incomplete.make({
        revision: 2,
        issues: [InvoiceIssue.cases.Missing.make({ field: "buyer.address" })],
      }),
    });

    await user.type(await screen.findByLabelText("Nazwa usługi lub towaru"), " i audyt");
    await user.click(screen.getByRole("button", { name: "Sprawdź i wyślij" }));

    expect(await screen.findByText("Sprawdzenie faktury")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/faktury/${DRAFT_ID}/sprawdz`);
    expect(savedDrafts.at(-1)?.items[0]?.name).toBe("Konsultacje i audyt");
  });
});

describe("a draft that KSeF sent back", () => {
  it("opens for editing with KSeF's reason and what to do next", async () => {
    renderInvoices({ routes, path: `/faktury/${SENT_ID}?rok=2026`, drafts: [rejectedDraft] });

    const notice = await screen.findByRole("alert");

    expect(notice).toHaveTextContent("KSeF nie przyjął tej faktury");
    expect(notice).toHaveTextContent(
      "KSeF odrzucił fakturę (kod 450): Błąd weryfikacji semantyki dokumentu faktury.",
    );
    expect(notice).toHaveTextContent("Popraw ją i wyślij jeszcze raz.");
    expect(within(notice).getByRole("link", { name: "Połączenie z KSeF" })).toHaveAttribute(
      "href",
      "/faktury/import?rok=2026",
    );
    expect(screen.getByLabelText("Nazwa usługi lub towaru")).toHaveValue("Usługi programistyczne");
    expect(screen.getByRole("button", { name: "Sprawdź i wyślij" })).toBeEnabled();
  });
});

describe("an invoice on its way to KSeF", () => {
  const steps = () =>
    within(screen.getByRole("region", { name: "Postęp wysyłki" }))
      .getAllByRole("listitem")
      .map((step) => [step.textContent, step.getAttribute("aria-current")]);

  it("shows how far it got and that nothing needs to be done", async () => {
    renderInvoices({ routes, path: `/faktury/${SENT_ID}?rok=2026`, sent: [processingInvoice] });

    expect(
      await screen.findByRole("heading", { name: "Faktura 6/12/2026", level: 2 }),
    ).toBeVisible();
    expect(steps()).toEqual([
      ["Wysłana (gotowe)", null],
      ["KSeF sprawdza (w toku)", "step"],
      ["Przyjęta (jeszcze nie)", null],
    ]);
    expect(screen.getByText(/^Pracownia Kodu sp\. z o\.o\. · 24 000,00 zł/u)).toBeVisible();
    expect(screen.getByText(/^Nic nie musisz robić\./u)).toBeVisible();
    expect(screen.getByText("Test")).toBeVisible();
    expect(screen.queryByLabelText("Nazwa usługi lub towaru")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("turns into the accepted invoice when KSeF accepts it, without a reload", async () => {
    const { checkedInvoices } = renderInvoices({
      routes,
      path: `/faktury/${SENT_ID}`,
      sent: [sendingInvoice],
      checks: [acceptedInvoice],
    });

    expect(await screen.findByText("Przyjęta", { selector: "[data-slot=badge]" })).toBeVisible();
    expect(screen.getByText("5261040828-20261201-ABCDEF-123456-AB")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Postęp wysyłki" })).not.toBeInTheDocument();
    expect(checkedInvoices).toEqual([SENT_ID]);
  });

  it("opens the draft again with KSeF's reason when KSeF rejects it", async () => {
    renderInvoices({
      routes,
      path: `/faktury/${SENT_ID}`,
      sent: [processingInvoice],
      checks: [rejectedDraft],
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "KSeF odrzucił fakturę (kod 450): Błąd weryfikacji semantyki dokumentu faktury.",
    );
    expect(screen.getByLabelText("Nazwa usługi lub towaru")).toHaveValue("Usługi programistyczne");
  });

  it("shows a failed attempt as it is and checks again on request", async () => {
    const failed = Invoice.cases.Sending.make({
      ...sendingInvoice,
      lastFailure: "KSeF nie odpowiedział w 30 s",
    });

    const { user, checkedInvoices } = renderInvoices({
      routes,
      path: `/faktury/${SENT_ID}?rok=2026`,
      sent: [failed],
      checks: [failed, processingInvoice],
    });

    const notice = await screen.findByRole("status");

    expect(notice).toHaveTextContent("KSeF nie odpowiedział w 30 s");
    expect(notice).toHaveTextContent(
      "Aplikacja spróbuje ponownie sama. Nie wystawiaj tej faktury drugi raz w innym programie.",
    );
    expect(within(notice).getByRole("link", { name: "Połączenie z KSeF" })).toHaveAttribute(
      "href",
      "/faktury/import?rok=2026",
    );
    expect(screen.queryByText(/^Nic nie musisz robić\./u)).not.toBeInTheDocument();
    expect(screen.getByText(/Ta strona próbuje dalej sama i pokaże wynik\./u)).toBeVisible();
    expect(steps()[0]).toEqual(["Wysłana (w toku)", "step"]);

    await waitFor(() => {
      expect(checkedInvoices).toHaveLength(1);
    });
    await user.click(screen.getByRole("button", { name: "Sprawdź teraz" }));

    await waitFor(() => {
      expect(steps()[1]).toEqual(["KSeF sprawdza (w toku)", "step"]);
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("an invoice that KSeF accepted", () => {
  const acceptedOnProduction = (booking: InvoiceBooking) =>
    Invoice.cases.Accepted.make({ ...acceptedInvoice, booking, ksefEnvironment: "prod" });

  it("shows the document with its KSeF Number, the acceptance date and the test marker", async () => {
    renderInvoices({ routes, path: `/faktury/${SENT_ID}`, sent: [acceptedInvoice] });

    const paper = await screen.findByRole("article", { name: "Faktura 6/12/2026" });

    expect(within(paper).getByText("5261040828-20261201-ABCDEF-123456-AB")).toBeVisible();
    expect(within(paper).getByText(/Przyjęta w KSeF 14\.12\.2026/u)).toBeVisible();
    expect(within(paper).getByText("Faktura próbna · środowisko testowe KSeF")).toBeVisible();
    expect(screen.getByText("Test")).toBeVisible();
    expect(screen.queryByLabelText("Nazwa usługi lub towaru")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sprawdź/u })).not.toBeInTheDocument();
    expect(
      await within(paper).findByRole("link", { name: "Sprawdź tę fakturę w KSeF" }),
    ).toHaveAttribute(
      "href",
      `https://qr-test.ksef.mf.gov.pl/invoice/5261040828/01-12-2026/${INVOICE_XML_SHA256}`,
    );
  });

  it("says where the revenue was booked and links to the register", async () => {
    renderInvoices({
      routes,
      path: `/faktury/${SENT_ID}?rok=2026`,
      sent: [acceptedOnProduction(acceptedInvoice.booking)],
    });

    expect(await screen.findByText("Przychód jest w ewidencji")).toBeVisible();
    expect(screen.getByText(/24 000,00 zł z datą 30\.11\.2026, stawka 12%\./u)).toBeVisible();
    expect(screen.getByRole("link", { name: "Otwórz ewidencję" })).toHaveAttribute(
      "href",
      "/ewidencja?rok=2026",
    );
    expect(screen.queryByText("Test")).not.toBeInTheDocument();
    expect(screen.queryByText(/Faktura próbna/u)).not.toBeInTheDocument();
  });

  it("shows the NBP rate behind the PLN amount of a foreign invoice", async () => {
    renderInvoices({
      routes,
      path: `/faktury/${SENT_ID}`,
      sent: [
        acceptedOnProduction(
          InvoiceBooking.cases.Planned.make({
            revenueDate: IsoDate.make("2026-11-30"),
            lumpSumRate: "12",
            amountGrosze: Grosze.make(1_617_579),
            foreignCurrency: ForeignCurrencyBasis.make({
              currency: CurrencyCode.make("EUR"),
              originalAmountMinor: Grosze.make(382_000),
              exchangeRateScaled: ExchangeRateScaled.make(42_345),
              exchangeRateDate: IsoDate.make("2026-11-27"),
              exchangeRateTable: "231/A/NBP/2026",
            }),
          }),
        ),
      ],
    });

    expect(
      await screen.findByText(
        /Przeliczone z 3 820,00 EUR po kursie NBP 4,2345 z 27\.11\.2026 \(tabela 231\/A\/NBP\/2026\)\./u,
      ),
    ).toBeVisible();
  });

  it.each([
    {
      reason: "test_environment",
      title: "Przychodu nie ma w ewidencji",
      detail: /To była próba, więc faktura nie liczy się jako sprzedaż/u,
    },
    {
      reason: "cash_basis_pit",
      title: "Przychód trafi do ewidencji po zapłacie",
      detail: /Gdy nabywca zapłaci, dodaj wpis ręcznie, z datą zapłaty i numerem KSeF/u,
    },
  ] as const)("says why nothing was booked: $reason", async ({ reason, title, detail }) => {
    renderInvoices({
      routes,
      path: `/faktury/${SENT_ID}`,
      sent: [acceptedOnProduction(InvoiceBooking.cases.Skipped.make({ reason }))],
    });

    expect(await screen.findByText(title)).toBeVisible();
    expect(screen.getByText(detail)).toBeVisible();
    expect(screen.queryByText("Przychód jest w ewidencji")).not.toBeInTheDocument();
  });

  it("prints the invoice and downloads the exact XML file under its name", async () => {
    const print = vi.spyOn(globalThis, "print").mockImplementation(() => undefined);
    const files: Array<Blob> = [];
    const names: Array<string> = [];

    URL.createObjectURL = (file) => {
      if (file instanceof Blob) files.push(file);

      return "blob:faktura";
    };

    URL.revokeObjectURL = () => undefined;

    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function download(this: HTMLAnchorElement) {
        names.push(this.download);
      });

    const { user } = renderInvoices({
      routes,
      path: `/faktury/${SENT_ID}`,
      sent: [acceptedInvoice],
    });

    await screen.findByRole("link", { name: "Sprawdź tę fakturę w KSeF" });
    await user.click(screen.getByRole("button", { name: "Drukuj lub zapisz PDF" }));
    await user.click(screen.getByRole("button", { name: "Pobierz XML" }));

    expect(print).toHaveBeenCalledOnce();
    expect(names).toEqual(["faktura-6-12-2026.xml"]);
    expect(await files[0]?.text()).toBe(INVOICE_XML);

    print.mockRestore();
    click.mockRestore();
  });

  it("starts a similar invoice with the same buyer and lines, today's dates and a new number", async () => {
    const { user, router, savedDrafts, savedStatus } = renderInvoices({
      routes,
      path: `/faktury/${SENT_ID}?rok=2026`,
      sent: [acceptedInvoice],
    });

    await user.click(await screen.findByRole("link", { name: "Wystaw podobną" }));

    expect(await screen.findByLabelText("Nazwa usługi lub towaru")).toHaveValue(
      "Usługi programistyczne",
    );
    expect(screen.getByRole("heading", { name: "Nowa faktura", level: 2 })).toBeVisible();
    expect(await screen.findByText("8/12/2026")).toBeVisible();
    expect(screen.getByLabelText("Ilość")).toHaveValue("160");
    expect(screen.getByLabelText("Cena za godzinę")).toHaveValue("150,00");
    expect(screen.getByText("Pracownia Kodu sp. z o.o.")).toBeVisible();
    expect(screen.getByLabelText("Data wystawienia")).toHaveValue(formatTypedDate(today));
    expect(router.state.location.pathname).not.toBe(`/faktury/${SENT_ID}`);
    expect(savedDrafts).toEqual([]);

    await user.type(screen.getByLabelText("Ilość"), "0");
    await savedStatus();

    expect(savedDrafts.at(-1)).toMatchObject({
      number: "8/12/2026",
      issueDate: today,
      saleDate: today,
      paymentDueDate: dueIn14Days,
      buyerId: BUYER_ID,
      buyer: { name: "Pracownia Kodu sp. z o.o." },
      vatTreatment: "exempt",
      currency: "PLN",
      items: [
        {
          name: "Usługi programistyczne",
          quantity: 1_600_000,
          unit: "godz.",
          unitPriceMinor: 15_000,
        },
      ],
      notes: null,
      paidOn: null,
    });
  });
});
