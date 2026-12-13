import { RegistryProvider } from "@effect/atom-react";
import { AccountingClient } from "@ksiega/client-runtime/accounting";
import { clientLayer } from "@ksiega/client-runtime/atom-runtime";
import { McpClientDirectory, SignInMethodsClient } from "@ksiega/client-runtime/identity";
import { ZusPeriodsOverlapError } from "@ksiega/domain/accounting/accounting.errors";
import { IsoDate } from "@ksiega/domain/accounting/money";
import { ZusPeriod } from "@ksiega/domain/accounting/zus-period";
import type { ReplaceZusPeriodsInput } from "@ksiega/domain/accounting/zus-period";
import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { Effect, Layer } from "effect";
import { Atom } from "effect/reactivity";
import { describe, expect, it } from "vite-plus/test";

import { ZusPeriodsCard } from "./zus-periods-card.tsx";

const renderCard = (
  replaceZusPeriods: (
    input: ReplaceZusPeriodsInput,
  ) => Effect.Effect<ReadonlyArray<ZusPeriod>, ZusPeriodsOverlapError>,
) => {
  const layer = Layer.mergeAll(
    Layer.mock(AccountingClient, {
      listZusPeriods: Effect.succeed([]),
      replaceZusPeriods,
    }),
    Layer.mock(SignInMethodsClient, {}),
    Layer.mock(McpClientDirectory, {}),
  );

  render(
    <RegistryProvider initialValues={[Atom.initialValue(clientLayer, layer)]}>
      <ZusPeriodsCard />
    </RegistryProvider>,
  );
};

const suggestFrom = async (businessStartDate: string) => {
  const user = userEvent.setup();

  await screen.findByRole("button", { name: "Zaproponuj okresy" });
  await user.type(screen.getByLabelText("Data rozpoczęcia działalności"), businessStartDate);
  await user.click(screen.getByLabelText("Korzystałem z ulgi na start"));
  await user.click(screen.getByLabelText("Korzystałem z preferencyjnego ZUS"));
  await user.click(screen.getByRole("button", { name: "Zaproponuj okresy" }));

  return user;
};

describe("ZusPeriodsCard", () => {
  it("fills the rows from the suggestion and saves them", async () => {
    const saved: Array<ReplaceZusPeriodsInput> = [];

    renderCard((input) =>
      Effect.sync(() => {
        saved.push(input);

        return input.periods.map((period) => new ZusPeriod(period));
      }),
    );

    const user = await suggestFrom("2025-03-15");

    const rows = screen.getAllByRole("listitem");

    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).getByLabelText("Rodzaj")).toHaveValue("ulga_na_start");
    expect(within(rows[0]!).getByLabelText("Od")).toHaveValue("2025-03-15");
    expect(within(rows[0]!).getByLabelText(/^Do \(/)).toHaveValue("2025-09-30");
    expect(within(rows[1]!).getByLabelText("Rodzaj")).toHaveValue("preferential");
    expect(within(rows[1]!).getByLabelText("Od")).toHaveValue("2025-10-01");
    expect(within(rows[2]!).getByLabelText("Rodzaj")).toHaveValue("full");
    expect(within(rows[2]!).getByLabelText(/^Do \(/)).toHaveValue("");

    await user.click(screen.getByRole("button", { name: "Zapisz okresy ZUS" }));

    expect(await screen.findByText("Okresy ZUS zostały zapisane.")).toBeInTheDocument();
    expect(saved[0]?.periods.map((period) => [period.regime, period.endDate])).toEqual([
      ["ulga_na_start", "2025-09-30"],
      ["preferential", "2027-09-30"],
      ["full", null],
    ]);
  });

  it("names both periods when the API reports an overlap", async () => {
    renderCard(() =>
      Effect.fail(
        new ZusPeriodsOverlapError({
          firstStartDate: IsoDate.make("2025-03-15"),
          secondStartDate: IsoDate.make("2025-09-01"),
        }),
      ),
    );

    const user = await suggestFrom("2025-03-15");

    await user.click(screen.getByRole("button", { name: "Zapisz okresy ZUS" }));

    expect(
      await screen.findByText(/okres od 2025-03-15 i okres od 2025-09-01/),
    ).toBeInTheDocument();
  });

  it("asks for the Mały ZUS Plus base before saving", async () => {
    const saved: Array<ReplaceZusPeriodsInput> = [];

    renderCard((input) =>
      Effect.sync(() => {
        saved.push(input);

        return [];
      }),
    );

    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Dodaj okres" }));
    await user.selectOptions(screen.getByLabelText("Rodzaj"), "maly_zus_plus");
    await user.type(screen.getByLabelText("Od"), "2026-01-01");
    await user.click(screen.getByRole("button", { name: "Zapisz okresy ZUS" }));

    expect(
      await screen.findByText(/Podaj miesięczną podstawę Małego ZUS Plus/),
    ).toBeInTheDocument();
    expect(saved).toHaveLength(0);

    await user.type(screen.getByLabelText("Podstawa Mały ZUS Plus (PLN)"), "2500,50");
    await user.click(screen.getByRole("button", { name: "Zapisz okresy ZUS" }));

    expect(await screen.findByText("Okresy ZUS zostały zapisane.")).toBeInTheDocument();
    expect(saved[0]?.periods[0]?.customSocialBaseGrosze).toBe(250_050);
  });
});
