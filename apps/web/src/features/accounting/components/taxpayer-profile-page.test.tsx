import { RegistryProvider } from "@effect/atom-react";
import { AccountingClient } from "@ksiega/client-runtime/accounting";
import { clientLayer } from "@ksiega/client-runtime/atom-runtime";
import { McpClientDirectory, SignInMethodsClient } from "@ksiega/client-runtime/identity";
import { IsoDate } from "@ksiega/domain/accounting/money";
import { TaxOfficeCode } from "@ksiega/domain/accounting/tax-offices";
import {
  AccidentRateBps,
  FirstName,
  LastName,
  Nip,
  PkdCode,
  TaxpayerProfile,
} from "@ksiega/domain/accounting/taxpayer-profile";
import type { TaxpayerProfileInput } from "@ksiega/domain/accounting/taxpayer-profile";
import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { DateTime, Effect, Layer } from "effect";
import { Atom } from "effect/reactivity";
import { describe, expect, it } from "vite-plus/test";

import { TaxpayerProfilePage } from "./taxpayer-profile-page.tsx";

const UPDATED_AT = DateTime.makeUnsafe("2026-12-14T10:00:00Z");

const savedProfile = new TaxpayerProfile({
  nip: Nip.make("5261040828"),
  firstName: FirstName.make("Jan"),
  lastName: LastName.make("Kowalski"),
  birthDate: IsoDate.make("1990-04-12"),
  taxOfficeCode: TaxOfficeCode.make("1435"),
  email: null,
  phone: null,
  isVatPayer: true,
  cashBasisPit: false,
  settlementPeriod: "monthly",
  defaultRate: "12",
  accidentRateBps: AccidentRateBps.make(167),
  healthCalcMethod: "progressive",
  priorYearRevenueGrosze: null,
  mainPkdCode: PkdCode.make("62.01.Z"),
  otherPkdCodes: [PkdCode.make("62.02.Z")],
  updatedAt: UPDATED_AT,
});

const renderProfilePage = async () => {
  const saved: Array<TaxpayerProfileInput> = [];

  const layer = Layer.mergeAll(
    Layer.mock(AccountingClient, {
      getTaxpayerProfile: Effect.succeed(savedProfile),
      saveTaxpayerProfile: (input) =>
        Effect.sync(() => {
          saved.push(input);

          return new TaxpayerProfile({ ...input, updatedAt: UPDATED_AT });
        }),
      listZusPeriods: Effect.succeed([]),
    }),
    Layer.mock(SignInMethodsClient, {}),
    Layer.mock(McpClientDirectory, {}),
  );

  render(
    <RegistryProvider initialValues={[Atom.initialValue(clientLayer, layer)]}>
      <TaxpayerProfilePage />
    </RegistryProvider>,
  );

  const otherCodes = await screen.findByLabelText("Pozostałe kody PKD (opcjonalnie)");
  const mainCode = screen.getByLabelText("Główny kod PKD (opcjonalnie)");

  const chips = () =>
    within(otherCodes.parentElement!)
      .queryAllByRole("listitem")
      .map((chip) => chip.textContent);

  const save = () => screen.getByRole("button", { name: "Zapisz profil podatnika" });

  return { user: userEvent.setup(), saved, otherCodes, mainCode, chips, save };
};

describe("TaxpayerProfilePage PKD codes", () => {
  it("shows the PKD codes of the saved profile", async () => {
    const { mainCode, chips } = await renderProfilePage();

    expect(mainCode).toHaveValue("62.01.Z");
    expect(chips()).toEqual(["62.02.Z"]);
  });

  it("adds a typed code on Enter and on a comma, written the standard way", async () => {
    const { user, otherCodes, chips } = await renderProfilePage();

    await user.type(otherCodes, "6311z{Enter}");
    await user.type(otherCodes, "58.29.z,");

    expect(chips()).toEqual(["62.02.Z", "63.11.Z", "58.29.Z"]);
    expect(otherCodes).toHaveValue("");
  });

  it("removes a code with its button and with Backspace in the empty input", async () => {
    const { user, otherCodes, chips } = await renderProfilePage();

    await user.type(otherCodes, "63.11.Z{Enter}58.29.Z{Enter}");
    await user.click(screen.getByRole("button", { name: "Usuń kod 62.02.Z" }));

    expect(chips()).toEqual(["63.11.Z", "58.29.Z"]);

    await user.type(otherCodes, "{Backspace}");

    expect(chips()).toEqual(["63.11.Z"]);
  });

  it("adds every valid code from a pasted list and keeps the rest to correct", async () => {
    const { user, otherCodes, chips } = await renderProfilePage();

    await user.click(otherCodes);
    await user.paste("63.11.Z, 5829Z 62.09.z\n62.1.Z\n62.02.Z");

    expect(chips()).toEqual(["62.02.Z", "63.11.Z", "58.29.Z", "62.09.Z"]);
    expect(otherCodes).toHaveValue("62.1.Z");
    expect(
      screen.getByText("„62.1.Z” nie jest kodem PKD. Wpisz kod w postaci 62.01.Z."),
    ).toBeInTheDocument();
  });

  it("names a code it cannot read, does not add it and does not save it", async () => {
    const { user, saved, otherCodes, chips, save } = await renderProfilePage();

    await user.type(otherCodes, "abc{Enter}");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "„abc” nie jest kodem PKD. Wpisz kod w postaci 62.01.Z.",
    );
    expect(chips()).toEqual(["62.02.Z"]);
    expect(otherCodes).toHaveValue("abc");
    expect(otherCodes).toBeInvalid();

    await user.click(save());

    expect(screen.getByText("Popraw kody PKD w sekcji „Działalność (PKD)”.")).toBeInTheDocument();
    expect(saved).toEqual([]);

    await user.clear(otherCodes);

    expect(screen.queryByText(/nie jest kodem PKD/)).not.toBeInTheDocument();
  });

  it("refuses the main code among the other codes", async () => {
    const { user, otherCodes, chips } = await renderProfilePage();

    await user.type(otherCodes, "6201Z{Enter}");

    expect(screen.getByRole("alert")).toHaveTextContent("Kod 62.01.Z jest już głównym kodem PKD.");
    expect(chips()).toEqual(["62.02.Z"]);
  });

  it("writes the main code the standard way when the field loses focus", async () => {
    const { user, mainCode } = await renderProfilePage();

    await user.clear(mainCode);
    await user.type(mainCode, "6209z");
    await user.tab();

    expect(mainCode).toHaveValue("62.09.Z");

    await user.clear(mainCode);
    await user.type(mainCode, "62");
    await user.tab();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Wpisz główny kod PKD w postaci 62.01.Z albo zostaw pole puste.",
    );
  });

  it("saves the main code, the listed codes and a code still being typed", async () => {
    const { user, saved, mainCode, otherCodes, save } = await renderProfilePage();

    await user.clear(mainCode);
    await user.type(mainCode, "6209Z");
    await user.type(otherCodes, "63.11.Z{Enter}5829Z");
    await user.click(save());

    expect(await screen.findByText("Profil podatnika został zapisany.")).toBeInTheDocument();
    expect(saved).toHaveLength(1);
    expect(saved[0]?.mainPkdCode).toBe("62.09.Z");
    expect(saved[0]?.otherPkdCodes).toEqual(["62.02.Z", "63.11.Z", "58.29.Z"]);
  });

  it("refuses a main code that is still on the list until the list drops it", async () => {
    const { user, saved, mainCode, save } = await renderProfilePage();

    await user.clear(mainCode);
    await user.type(mainCode, "6202Z");
    await user.click(save());

    expect(
      screen.getByText("Kod 62.02.Z jest głównym kodem PKD. Usuń go z pozostałych kodów."),
    ).toBeInTheDocument();
    expect(saved).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Usuń kod 62.02.Z" }));

    expect(screen.queryByText(/jest głównym kodem PKD/)).not.toBeInTheDocument();

    await user.click(save());

    expect(await screen.findByText("Profil podatnika został zapisany.")).toBeInTheDocument();
    expect(saved[0]?.mainPkdCode).toBe("62.02.Z");
    expect(saved[0]?.otherPkdCodes).toEqual([]);
  });

  it("asks for a main code when only other codes are given", async () => {
    const { user, saved, mainCode, save } = await renderProfilePage();

    await user.clear(mainCode);
    await user.click(save());

    expect(screen.getByText("Podaj główny kod PKD albo usuń pozostałe kody.")).toBeInTheDocument();
    expect(saved).toEqual([]);
  });
});
