import {
  InvoiceIssue,
  InvoiceReview,
  ItemName,
  ItemUnit,
  QuantityThousandths,
  UnitPriceMinor,
} from "@ksiega/domain/accounting/invoice";
import { screen, waitFor, within } from "@testing-library/react";
import type { userEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vite-plus/test";

import { InvoicePage, NewInvoicePage } from "./invoice-page.tsx";
import {
  acceptedInvoice,
  BUYER_ID,
  DRAFT_ID,
  draftOf,
  emptyContent,
  renderInvoices,
  savedBuyer,
  SENT_ID,
} from "./invoice-test-kit.tsx";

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
    expect(router.state.location.pathname).toMatch(/^\/faktury\/[0-9a-f-]{36}$/u);
    expect(router.state.location.search).toBe("?rok=2026");
    expect(screen.getByLabelText("Jednostka pozycji 1")).toHaveTextContent("godz.");
    expect(screen.getByText("Do 28.12.2026, przelewem.")).toBeInTheDocument();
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
      issueDate: "2026-12-14",
      paymentDueDate: "2026-12-28",
      vatTreatment: "exempt",
      items: [{ name: "Konsultacje", quantity: 2500, unit: "godz.", unitPriceMinor: 20_000 }],
    });
    expect(screen.getByText("500,00 zł", { selector: "b" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Usuń wersję roboczą" })).toBeInTheDocument();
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
    expect(screen.getByText("7/12/2026")).toBeInTheDocument();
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
    await user.type(issueDate, "02.01.2027");

    expect(await screen.findByText("1/01/2027")).toBeInTheDocument();

    await savedStatus();

    expect(savedDrafts.map(({ number, issueDate: date }) => ({ number, date }))).toEqual([
      { number: "8/12/2026", date: null },
      { number: null, date: "2027-01-02" },
      { number: "1/01/2027", date: "2027-01-02" },
    ]);

    await user.click(screen.getByRole("button", { name: "zmień" }));
    await user.clear(screen.getByLabelText("Numer faktury"));
    await user.type(screen.getByLabelText("Numer faktury"), "FV/9");
    await user.clear(issueDate);
    await user.type(issueDate, "14.12.2026");
    await user.tab();

    expect(await screen.findByText("FV/9")).toBeInTheDocument();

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
    await user.click(screen.getByRole("button", { name: "Sprawdź fakturę" }));

    expect(await screen.findByText("Sprawdzenie faktury")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/faktury/${DRAFT_ID}/sprawdz`);
    expect(savedDrafts.at(-1)?.items[0]?.name).toBe("Konsultacje i audyt");
  });
});

describe("a sent invoice", () => {
  it("opens as a read-only document with its status", async () => {
    renderInvoices({
      routes,
      path: `/faktury/${SENT_ID}`,
      sent: [acceptedInvoice],
    });

    expect(
      await screen.findByRole("heading", { name: "Faktura 6/12/2026", level: 2 }),
    ).toBeVisible();
    expect(screen.getByText("Przyjęta")).toBeInTheDocument();
    expect(screen.getByText("5261040828-20261201-ABCDEF-123456-AB")).toBeInTheDocument();
    expect(screen.queryByLabelText("Nazwa usługi lub towaru")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sprawdź fakturę" })).not.toBeInTheDocument();
  });
});
