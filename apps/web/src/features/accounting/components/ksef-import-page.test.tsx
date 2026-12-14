import { RegistryProvider } from "@effect/atom-react";
import { AccountingClient } from "@ksiega/client-runtime/accounting";
import { clientLayer } from "@ksiega/client-runtime/atom-runtime";
import { McpClientDirectory, SignInMethodsClient } from "@ksiega/client-runtime/identity";
import { KsefConnectionStatus, KsefStagedInvoice } from "@ksiega/domain/accounting/ksef";
import type { ImportKsefInvoicesInput } from "@ksiega/domain/accounting/ksef";
import { CurrencyCode, Grosze, IsoDate } from "@ksiega/domain/accounting/money";
import { DocumentNumber, KsefNumber } from "@ksiega/domain/accounting/revenue-entry";
import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { DateTime, Effect, Layer } from "effect";
import { Atom } from "effect/reactivity";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vite-plus/test";

import { KsefImportPage } from "./ksef-import-page.tsx";

const stagedInvoice = (sequence: number, netGrosze: number, alreadyBooked: boolean) =>
  new KsefStagedInvoice({
    ksefNumber: KsefNumber.make(`5261040828-20260131-ABCDEF-12345${String(sequence)}-AB`),
    invoiceNumber: DocumentNumber.make(`FV/2026/01/00${String(sequence)}`),
    issueDate: IsoDate.make("2026-01-31"),
    revenueDate: IsoDate.make("2026-01-31"),
    invoiceType: "Vat",
    counterpartyName: "Klient sp. z o.o.",
    counterpartyCountryCode: null,
    counterpartyTaxId: null,
    currency: CurrencyCode.make("PLN"),
    netMinor: Grosze.make(netGrosze),
    grossMinor: Grosze.make(netGrosze),
    vatMinor: Grosze.make(0),
    suggestedAmountPlnGrosze: Grosze.make(netGrosze),
    exchangeRateScaled: null,
    exchangeRateTable: null,
    exchangeRateDate: null,
    lines: [],
    alreadyBooked,
  });

const renderPage = (imported: Array<ImportKsefInvoicesInput>) => {
  const layer = Layer.mergeAll(
    Layer.mock(AccountingClient, {
      getTaxpayerProfile: Effect.succeed(null),
      getKsefConnection: Effect.succeed({
        connection: new KsefConnectionStatus({
          environment: "demo",
          tokenHint: "9f2c",
          updatedAt: DateTime.makeUnsafe("2026-01-05T10:00:00Z"),
        }),
        encryptionConfigured: true,
      }),
      fetchKsefInvoices: () =>
        Effect.succeed([
          stagedInvoice(1, 1_000_000, false),
          stagedInvoice(2, 250_000, false),
          stagedInvoice(3, 990_000, true),
        ]),
      importKsefInvoices: (input) =>
        Effect.sync(() => {
          imported.push(input);

          return { created: [], skippedKsefNumbers: [] };
        }),
    }),
    Layer.mock(SignInMethodsClient, {}),
    Layer.mock(McpClientDirectory, {}),
  );

  const router = createMemoryRouter([{ path: "/faktury/import", element: <KsefImportPage /> }], {
    initialEntries: ["/faktury/import?rok=2026"],
  });

  render(
    <RegistryProvider initialValues={[Atom.initialValue(clientLayer, layer)]}>
      <RouterProvider router={router} />
    </RegistryProvider>,
  );
};

describe("KsefImportPage", () => {
  it("books only the new invoices the user left selected, at the chosen rate", async () => {
    const imported: Array<ImportKsefInvoicesInput> = [];
    const user = userEvent.setup();

    renderPage(imported);

    await user.click(await screen.findByRole("button", { name: "KSeF połączony" }));

    expect(screen.getByText("Połączono")).toBeInTheDocument();
    expect(screen.getByText("••••9f2c")).toBeInTheDocument();
    expect(
      screen.getByText(
        /Do importu wystarczy uprawnienie „przeglądanie faktur” \(InvoiceRead\), do wystawiania faktur potrzebne jest też „wystawianie faktur” \(InvoiceWrite\)\./u,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Do wystawiania faktur token potrzebuje obu uprawnień, „przeglądanie faktur” i „wystawianie faktur”, a uprawnień tokenu nie da się później zmienić, więc stary token tylko do przeglądania zastąp nowym\./u,
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Zamknij ustawienia KSeF" }));

    await user.click(screen.getByRole("button", { name: "Pobierz faktury z KSeF" }));

    const booked = (await screen.findByText("FV/2026/01/003")).closest("tr");

    expect(within(booked!).getByText("W ewidencji")).toBeInTheDocument();
    expect(within(booked!).getByRole("checkbox")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Zaksięguj wybrane (2)" })).toBeEnabled();

    await user.click(screen.getByRole("checkbox", { name: "Zaznacz wszystkie nowe faktury" }));

    expect(screen.getByRole("button", { name: "Zaksięguj wybrane (0)" })).toBeDisabled();

    await user.click(screen.getByRole("checkbox", { name: "Wybierz fakturę FV/2026/01/002" }));

    const picked = screen.getByText("FV/2026/01/002").closest("tr");

    await user.click(within(picked!).getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "8,5%" }));
    await user.click(screen.getByRole("button", { name: "Zaksięguj wybrane (1)" }));

    expect(await screen.findByText(/Zaksięgowano 0 wpis/)).toBeInTheDocument();
    expect(imported).toHaveLength(1);
    expect(
      imported[0]?.items.map((item) => [
        item.documentNumber,
        item.allocations[0]?.lumpSumRate,
        item.allocations[0]?.amountGrosze,
      ]),
    ).toEqual([["FV/2026/01/002", "8.5", 250_000]]);
    expect(within(picked!).getByText("W ewidencji")).toBeInTheDocument();
  });
});
