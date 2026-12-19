import { Invoice } from "@ksiega/domain/accounting/invoice";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { InvoiceListPage } from "./invoice-list-page.tsx";
import {
  acceptedInvoice,
  DRAFT_ID,
  draftOf,
  emptyContent,
  processingInvoice,
  rejectedDraft,
  renderInvoices,
  sendingInvoice,
  SENT_ID,
} from "./invoice-test-kit.tsx";

const routes = [{ path: "/faktury", element: <InvoiceListPage /> }];

describe("the list of invoices", () => {
  it("shows drafts first, then sent invoices with their status", async () => {
    renderInvoices({
      routes,
      path: "/faktury?rok=2026",
      drafts: [draftOf(DRAFT_ID, { ...emptyContent, number: null })],
      sent: [acceptedInvoice],
    });

    const drafts = (await screen.findByRole("heading", { name: /Wersje robocze/u })).closest(
      "section",
    );

    const sent = screen.getByRole("heading", { name: /Wysłane/u }).closest("section");

    expect(within(drafts!).getByText("Bez numeru")).toBeInTheDocument();
    expect(within(drafts!).getByText(/Nabywca nie wybrany/u)).toBeInTheDocument();
    expect(within(drafts!).getByText("Bez kwoty")).toBeInTheDocument();
    expect(within(drafts!).getByRole("link")).toHaveAttribute(
      "href",
      `/faktury/${DRAFT_ID}?rok=2026`,
    );
    expect(within(sent!).getByText("6/12/2026")).toBeInTheDocument();
    expect(within(sent!).getByText("Przyjęta")).toBeInTheDocument();
    expect(within(sent!).getByText("Test")).toBeInTheDocument();
    expect(within(sent!).getByText("24 000,00 zł")).toBeInTheDocument();
    expect(
      within(sent!).getByText("KSeF: 5261040828-20261201-ABCDEF-123456-AB"),
    ).toBeInTheDocument();
  });

  it("checks an invoice on its way once when it opens, so a status left behind catches up", async () => {
    const { checkedInvoices } = renderInvoices({
      routes,
      path: "/faktury?rok=2026",
      sent: [processingInvoice],
      checks: [acceptedInvoice],
    });

    expect(await screen.findByText("Przyjęta")).toBeInTheDocument();
    expect(screen.queryByText("KSeF sprawdza")).not.toBeInTheDocument();
    expect(checkedInvoices).toEqual([SENT_ID]);
  });

  it("leaves an accepted invoice alone", async () => {
    const { checkedInvoices } = renderInvoices({
      routes,
      path: "/faktury?rok=2026",
      sent: [acceptedInvoice],
    });

    expect(await screen.findByText("Przyjęta")).toBeInTheDocument();
    expect(checkedInvoices).toEqual([]);
  });

  it("marks a failed attempt and a draft that KSeF sent back", async () => {
    renderInvoices({
      routes,
      path: "/faktury?rok=2026",
      drafts: [Invoice.cases.Draft.make({ ...rejectedDraft, id: DRAFT_ID })],
      sent: [Invoice.cases.Sending.make({ ...sendingInvoice, lastFailure: "KSeF 503" })],
    });

    const drafts = (await screen.findByRole("heading", { name: /Wersje robocze/u })).closest(
      "section",
    );

    const sent = screen.getByRole("heading", { name: /Wysłane/u }).closest("section");

    expect(within(drafts!).getByText("KSeF nie przyjął")).toBeInTheDocument();
    expect(
      within(drafts!).getByText(
        "KSeF odrzucił fakturę (kod 450): Błąd weryfikacji semantyki dokumentu faktury.",
      ),
    ).toBeInTheDocument();
    expect(within(sent!).getByText("W drodze do KSeF")).toBeInTheDocument();
    expect(within(sent!).getByText(/^Ostatnia próba się nie powiodła\./u)).toBeInTheDocument();
  });

  it("removes a draft from the list only after the user confirms", async () => {
    const { user, removedDrafts } = renderInvoices({
      routes,
      path: "/faktury",
      drafts: [draftOf(DRAFT_ID, emptyContent)],
    });

    await user.click(await screen.findByRole("button", { name: "Usuń wersję roboczą 7/12/2026" }));

    expect(removedDrafts).toEqual([]);

    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Usuń wersję roboczą" }),
    );

    expect(await screen.findByText("Nie masz jeszcze żadnej faktury")).toBeInTheDocument();
    expect(removedDrafts).toEqual([DRAFT_ID]);
  });
});
