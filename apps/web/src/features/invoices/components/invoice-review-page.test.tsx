import { InvoiceIssue, InvoiceReview } from "@ksiega/domain/accounting/invoice";
import { CurrencyCode } from "@ksiega/domain/accounting/money";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { InvoiceReviewPage } from "./invoice-review-page.tsx";
import { booking, DRAFT_ID, issuedDocument, renderInvoices } from "./invoice-test-kit.tsx";

const routes = [{ path: "/faktury/:invoiceId/sprawdz", element: <InvoiceReviewPage /> }];

describe("the review of a draft", () => {
  it("shows the document and what sending will do when nothing is missing", async () => {
    renderInvoices({
      routes,
      path: `/faktury/${DRAFT_ID}/sprawdz?rok=2026`,
      review: InvoiceReview.cases.Ready.make({
        revision: 1,
        document: issuedDocument,
        booking,
        ksefEnvironment: null,
      }),
    });

    const paper = await screen.findByRole("article", { name: "Faktura 6/12/2026" });

    expect(within(paper).getByText("Jan Kowalski Software")).toBeInTheDocument();
    expect(within(paper).getByText("Pracownia Kodu sp. z o.o.")).toBeInTheDocument();
    expect(
      within(paper).getByText("Sprzedaż zwolniona z VAT, art. 113 ust. 1 ustawy o VAT"),
    ).toBeInTheDocument();
    expect(within(paper).getByText("Płatność przelewem do 15.12.2026")).toBeInTheDocument();
    expect(within(paper).getByText("61 1090 1014 0000 0712 1981 2874")).toBeInTheDocument();
    expect(screen.getByText("24 000,00 zł z datą 30.11.2026, stawka 12%.")).toBeInTheDocument();
    expect(screen.getByText("KSeF nie jest jeszcze połączony")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Importuj z KSeF" })).toHaveAttribute(
      "href",
      "/faktury/import?rok=2026",
    );
    expect(screen.queryByRole("button", { name: /Wyślij/u })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Wróć do edycji" }).at(-1)).toHaveAttribute(
      "href",
      `/faktury/${DRAFT_ID}?rok=2026`,
    );
  });

  it("writes each gap as a sentence that leads back to its field", async () => {
    renderInvoices({
      routes,
      path: `/faktury/${DRAFT_ID}/sprawdz?rok=2026`,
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
  });

  it("says so when the invoice is gone", async () => {
    renderInvoices({
      routes,
      path: `/faktury/${DRAFT_ID}/sprawdz`,
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nie ma takiej faktury. Mogła zostać usunięta.",
    );
  });
});
