import { RegistryProvider } from "@effect/atom-react";
import { AccountingClient, AccountingUnavailableError } from "@ksiega/client-runtime/accounting";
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
import { render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { DateTime, Effect, Layer } from "effect";
import { Atom } from "effect/reactivity";
import { MemoryRouter } from "react-router";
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

interface ProfilePageSetup {
  readonly profile?: TaxpayerProfile | null;
  readonly failSaves?: number;
}

const renderProfilePage = async ({
  profile = savedProfile,
  failSaves = 0,
}: ProfilePageSetup = {}) => {
  const saved: Array<TaxpayerProfileInput> = [];
  let failures = failSaves;

  const layer = Layer.mergeAll(
    Layer.mock(AccountingClient, {
      getTaxpayerProfile: Effect.succeed(profile),
      saveTaxpayerProfile: (input) =>
        Effect.suspend(() => {
          if (failures > 0) {
            failures -= 1;

            return Effect.fail(new AccountingUnavailableError({ reason: "brak sieci" }));
          }

          saved.push(input);

          return Effect.succeed(new TaxpayerProfile({ ...input, updatedAt: UPDATED_AT }));
        }),
      listZusPeriods: Effect.succeed([]),
    }),
    Layer.mock(SignInMethodsClient, {}),
    Layer.mock(McpClientDirectory, {}),
  );

  const view = render(
    <MemoryRouter>
      <RegistryProvider initialValues={[Atom.initialValue(clientLayer, layer)]}>
        <TaxpayerProfilePage />
      </RegistryProvider>
    </MemoryRouter>,
  );

  const otherCodes = await screen.findByLabelText("Pozostałe kody PKD");
  const mainCode = screen.getByLabelText("Główny kod PKD");

  const chips = () =>
    within(otherCodes.parentElement!)
      .queryAllByRole("listitem")
      .map((chip) => chip.textContent);

  const status = () => screen.getByRole("status");

  const savedStatus = async () => {
    await waitFor(() => {
      expect(status()).toHaveTextContent("Zapisano");
    });
  };

  return { user: userEvent.setup(), view, saved, otherCodes, mainCode, chips, status, savedStatus };
};

describe("TaxpayerProfilePage autosave", () => {
  it("saves a switch as soon as it is flipped, with no save button", async () => {
    const { user, saved, savedStatus } = await renderProfilePage();

    expect(screen.queryByRole("button", { name: /Zapisz/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("switch", { name: "Kasowy PIT" }));
    await savedStatus();

    expect(saved).toHaveLength(1);
    expect(saved[0]?.cashBasisPit).toBe(true);
    expect(saved[0]?.nip).toBe("5261040828");
  });

  it("saves typed text once, after the typing stops", async () => {
    const { user, saved, status, savedStatus } = await renderProfilePage();

    await user.type(screen.getByLabelText("Telefon"), "600100200");

    expect(status()).toHaveTextContent("Zapisywanie…");

    await savedStatus();

    expect(saved.map((input) => input.phone)).toEqual(["600100200"]);
  });

  it("keeps an invalid value out of the profile and names the field to correct", async () => {
    const { user, saved, status, savedStatus } = await renderProfilePage();
    const nip = screen.getByLabelText("NIP");

    await user.clear(nip);
    await user.type(nip, "5261040829");

    expect(status()).toHaveTextContent("Niezapisane · popraw: NIP");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await user.tab();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Ten NIP ma błędną sumę kontrolną. Sprawdź cyfry.",
    );
    expect(nip).toBeInvalid();
    expect(saved).toEqual([]);

    await user.clear(nip);
    await user.type(nip, "526-104-08-28");
    await user.click(screen.getByRole("switch", { name: "Czynny podatnik VAT" }));
    await savedStatus();

    expect(saved.at(-1)?.nip).toBe("5261040828");
    expect(saved.at(-1)?.isVatPayer).toBe(false);
  });

  it("asks for last year's revenue before it saves the simplified health contribution", async () => {
    const { user, saved, status, savedStatus } = await renderProfilePage();

    await user.click(screen.getByRole("radio", { name: "Uproszczona" }));

    expect(status()).toHaveTextContent("Niezapisane · popraw: przychód z poprzedniego roku");
    expect(saved).toEqual([]);

    await user.type(screen.getByLabelText("Przychód z poprzedniego roku"), "150000,50");
    await savedStatus();

    expect(saved.at(-1)?.healthCalcMethod).toBe("simplified");
    expect(saved.at(-1)?.priorYearRevenueGrosze).toBe(15_000_050);
  });

  it("saves a new profile only when every required field is filled", async () => {
    const { user, saved, status, savedStatus } = await renderProfilePage({ profile: null });

    expect(screen.getByText(/Profil zapisze się sam/)).toBeInTheDocument();

    await user.type(screen.getByLabelText("NIP"), "5261040828");
    await user.type(screen.getByLabelText("Imię"), "Jan");

    expect(status()).toHaveTextContent("Niezapisane · popraw: nazwisko, data urodzenia +1");

    await user.click(screen.getByRole("button", { name: "Pokaż" }));

    expect(screen.getByText("Podaj nazwisko.")).toBeInTheDocument();
    expect(screen.getByText("Podaj datę urodzenia.")).toBeInTheDocument();
    expect(screen.getByText("Wybierz urząd skarbowy.")).toBeInTheDocument();
    expect(screen.getByLabelText("Nazwisko")).toHaveFocus();
    expect(saved).toEqual([]);

    await user.type(screen.getByLabelText("Nazwisko"), "Kowalski");
    await user.type(screen.getByLabelText("Data urodzenia"), "12.04.1990");
    await user.click(screen.getByLabelText("Urząd skarbowy"));
    await user.type(screen.getByPlaceholderText(/Szukaj po nazwie lub kodzie/), "1435{Enter}");
    await savedStatus();

    expect(saved.at(-1)).toMatchObject({
      nip: "5261040828",
      firstName: "Jan",
      lastName: "Kowalski",
      birthDate: "1990-04-12",
      taxOfficeCode: "1435",
      settlementPeriod: "monthly",
    });
  });

  it("says when a save failed and saves the same change on retry", async () => {
    const { user, saved, status, savedStatus } = await renderProfilePage({ failSaves: 1 });

    await user.click(screen.getByRole("switch", { name: "Kasowy PIT" }));

    await waitFor(() => {
      expect(status()).toHaveTextContent("Nie udało się połączyć z API: brak sieci");
    });

    expect(saved).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    await savedStatus();

    expect(saved.map((input) => input.cashBasisPit)).toEqual([true]);
  });

  it("saves a change still waiting when the screen is left", async () => {
    const { user, view, saved } = await renderProfilePage();

    await user.type(screen.getByLabelText("Telefon"), "600100200");
    view.unmount();

    await waitFor(() => {
      expect(saved.map((input) => input.phone)).toEqual(["600100200"]);
    });
  });
});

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
    const { user, saved, otherCodes, chips, status } = await renderProfilePage();

    await user.type(otherCodes, "abc{Enter}");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "„abc” nie jest kodem PKD. Wpisz kod w postaci 62.01.Z.",
    );
    expect(chips()).toEqual(["62.02.Z"]);
    expect(otherCodes).toHaveValue("abc");
    expect(otherCodes).toBeInvalid();
    expect(status()).toBeEmptyDOMElement();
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

  it("saves the main code and every code entered on the list", async () => {
    const { user, saved, mainCode, otherCodes, savedStatus } = await renderProfilePage();

    await user.clear(mainCode);
    await user.type(mainCode, "6209Z");
    await user.type(otherCodes, "63.11.Z{Enter}5829Z");
    await user.tab();
    await savedStatus();

    expect(saved.at(-1)?.mainPkdCode).toBe("62.09.Z");
    expect(saved.at(-1)?.otherPkdCodes).toEqual(["62.02.Z", "63.11.Z", "58.29.Z"]);
  });

  it("refuses a main code that is still on the list until the list drops it", async () => {
    const { user, saved, mainCode, status, savedStatus } = await renderProfilePage();

    await user.clear(mainCode);
    await user.type(mainCode, "6202Z");

    expect(
      screen.getByText("Kod 62.02.Z jest głównym kodem PKD. Usuń go z pozostałych kodów."),
    ).toBeInTheDocument();
    expect(status()).toHaveTextContent("Niezapisane · popraw: pozostałe kody PKD");
    expect(saved).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Usuń kod 62.02.Z" }));

    expect(screen.queryByText(/jest głównym kodem PKD/)).not.toBeInTheDocument();

    await savedStatus();

    expect(saved.at(-1)?.mainPkdCode).toBe("62.02.Z");
    expect(saved.at(-1)?.otherPkdCodes).toEqual([]);
  });

  it("asks for a main code when only other codes are given", async () => {
    const { user, saved, mainCode, status } = await renderProfilePage();

    await user.clear(mainCode);
    await user.tab();

    expect(screen.getByText("Podaj główny kod PKD albo usuń pozostałe kody.")).toBeInTheDocument();
    expect(status()).toHaveTextContent("Niezapisane · popraw: główny kod PKD");
    expect(saved).toEqual([]);
  });
});
