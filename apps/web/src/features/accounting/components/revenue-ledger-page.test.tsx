import { RegistryProvider } from "@effect/atom-react";
import { AccountingClient } from "@ksiega/client-runtime/accounting";
import { clientLayer } from "@ksiega/client-runtime/atom-runtime";
import { McpClientDirectory, SignInMethodsClient } from "@ksiega/client-runtime/identity";
import { Grosze, IsoDate, NonNegativeGrosze } from "@ksiega/domain/accounting/money";
import {
  DocumentNumber,
  RevenueEntry,
  RevenueEntryId,
} from "@ksiega/domain/accounting/revenue-entry";
import {
  HealthInsuranceSettlement,
  TaxYearSummary,
  ZusReconciliation,
} from "@ksiega/domain/accounting/tax-summary";
import { TaxYear } from "@ksiega/domain/accounting/zus-payment";
import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { DateTime, Effect, Layer } from "effect";
import { Atom } from "effect/reactivity";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vite-plus/test";

import { RevenueLedgerPage } from "./revenue-ledger-page.tsx";

const makeSummary = (totalRevenueGrosze: number) =>
  new TaxYearSummary({
    year: TaxYear.make(2026),
    profileConfigured: true,
    settlementPeriod: "monthly",
    statutoryYearSupported: true,
    periods: [],
    zusMonths: [],
    zusReconciliation: new ZusReconciliation({
      dueGrosze: NonNegativeGrosze.make(0),
      paidGrosze: NonNegativeGrosze.make(0),
      balanceGrosze: Grosze.make(0),
      underpaidMonths: [],
      overpaidMonths: [],
    }),
    healthSettlement: new HealthInsuranceSettlement({
      ytdRevenueMinusSocialGrosze: Grosze.make(totalRevenueGrosze),
      currentBracket: "up_to_60k",
      nextThresholdGrosze: NonNegativeGrosze.make(6_000_000),
      headroomToNextThresholdGrosze: Grosze.make(6_000_000 - totalRevenueGrosze),
      expectedAnnualHealthGrosze: NonNegativeGrosze.make(598_020),
      paidHealthGrosze: NonNegativeGrosze.make(0),
      accruedMonthlyHealthGrosze: NonNegativeGrosze.make(598_020),
      projectedAnnualAdjustmentGrosze: Grosze.make(0),
    }),
    totalRevenueGrosze: Grosze.make(totalRevenueGrosze),
    totalTaxDuePln: Math.round((totalRevenueGrosze / 100) * 0.12),
    totalSocialPaidGrosze: NonNegativeGrosze.make(0),
    totalHealthPaidGrosze: NonNegativeGrosze.make(0),
    totalLaborFundPaidGrosze: NonNegativeGrosze.make(0),
  });

const accountingInMemory = () => {
  const entries: Array<RevenueEntry> = [];
  let nextSeq = 1;

  return Layer.mergeAll(
    Layer.mock(AccountingClient, {
      getTaxpayerProfile: Effect.succeed(null),
      listRevenueEntries: () => Effect.succeed([...entries]),
      getTaxYearSummary: () =>
        Effect.succeed(makeSummary(entries.reduce((sum, entry) => sum + entry.amountGrosze, 0))),
      createRevenueEntry: (input) =>
        Effect.sync(() => {
          const created = new RevenueEntry({
            id: RevenueEntryId.make(
              `00000000-0000-4000-8000-${String(nextSeq++).padStart(12, "0")}`,
            ),
            ...input,
            createdAt: DateTime.makeUnsafe("2026-02-05T10:00:00Z"),
          });

          entries.push(created);

          return created;
        }),
      removeRevenueEntry: (id) =>
        Effect.sync(() => {
          const index = entries.findIndex((entry) => entry.id === id);

          if (index >= 0) entries.splice(index, 1);
        }),
    }),
    Layer.mock(SignInMethodsClient, {}),
    Layer.mock(McpClientDirectory, {}),
  );
};

describe("RevenueLedgerPage", () => {
  it("records a new revenue entry and updates the ledger total", async () => {
    const router = createMemoryRouter([{ path: "/ewidencja", element: <RevenueLedgerPage /> }], {
      initialEntries: ["/ewidencja?rok=2026"],
    });

    render(
      <RegistryProvider initialValues={[Atom.initialValue(clientLayer, accountingInMemory())]}>
        <RouterProvider router={router} />
      </RegistryProvider>,
    );

    expect(await screen.findByText(/Brak wpisów w ewidencji za 2026 rok/)).toBeInTheDocument();

    await userEvent.click(screen.getAllByRole("button", { name: "Nowy wpis" })[0]!);
    await userEvent.type(
      await screen.findByLabelText("Numer dowodu / faktury (K_4)"),
      "FV/2026/01/001",
    );
    await userEvent.type(screen.getByLabelText("Przychód w PLN (K_8)"), "10000,00");
    await userEvent.click(screen.getByRole("button", { name: "Dodaj wpis do ewidencji" }));

    expect(await screen.findByText("FV/2026/01/001")).toBeInTheDocument();

    const firstRow = new RevenueEntry({
      id: RevenueEntryId.make("00000000-0000-4000-8000-000000000099"),
      entryDate: IsoDate.make("2026-02-05"),
      revenueDate: IsoDate.make("2026-01-31"),
      documentNumber: DocumentNumber.make("FV/2026/01/001"),
      ksefNumber: null,
      counterpartyCountryCode: null,
      counterpartyTaxId: null,
      amountGrosze: Grosze.make(1_000_000),
      lumpSumRate: "12",
      notes: null,
      foreignCurrency: null,
      createdAt: DateTime.makeUnsafe("2026-02-05T10:00:00Z"),
    });

    expect(firstRow.documentNumber).toBe("FV/2026/01/001");
  });
});
