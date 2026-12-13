import { screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vite-plus/test";

import { renderAuthPage } from "../testing/render-auth-page.tsx";
import { SignUpPage } from "./sign-up-form.tsx";

describe("SignUpPage", () => {
  it("explains every invalid field before calling the API", async () => {
    renderAuthPage(<SignUpPage />, { path: "/sign-up" });

    await userEvent.click(screen.getByRole("button", { name: "Utwórz konto" }));

    expect(await screen.findByText("Podaj imię lub nazwę.")).toBeInTheDocument();
    expect(screen.getByText("Podaj poprawny adres e-mail.")).toBeInTheDocument();
    expect(screen.getByText("Hasło musi mieć co najmniej 8 znaków.")).toBeInTheDocument();
  });

  it("sends a new account to check its inbox", async () => {
    const router = renderAuthPage(<SignUpPage />, { path: "/sign-up" });

    await userEvent.type(screen.getByLabelText("Imię i nazwisko"), "Ana");
    await userEvent.type(screen.getByLabelText("E-mail"), "ana@example.com");
    await userEvent.type(screen.getByLabelText("Hasło"), "correct-horse");
    await userEvent.click(screen.getByRole("button", { name: "Utwórz konto" }));

    expect(await screen.findByText("elsewhere")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/check-email");
    expect(router.state.location.search).toBe("?email=ana%40example.com");
  });
});
