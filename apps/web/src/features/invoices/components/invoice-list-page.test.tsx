import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { InvoiceListPage } from "./invoice-list-page.tsx";
import {
  acceptedInvoice,
  DRAFT_ID,
  draftOf,
  emptyContent,
  renderInvoices,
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
