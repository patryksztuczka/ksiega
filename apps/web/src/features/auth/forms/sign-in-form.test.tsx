import { screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import type { AuthFailure, AuthGateway, RedirectOutcome } from "../api/auth-client.ts";
import { fakeAuthGateway, renderAuthPage } from "../testing/render-auth-page.tsx";
import { SignInPage } from "./sign-in-form.tsx";

const MCP_CLIENT_REQUEST = new URLSearchParams({
  client_id: "client-123",
  redirect_uri: "http://localhost:33418/callback",
  response_type: "code",
  scope: "openid profile",
  prompt: "login",
  exp: "1893456000",
  sig: "signature",
}).toString();

const refusedWith = (status: number, code: string | undefined): AuthFailure => ({
  ok: false,
  status,
  code,
  message: "Bad Request",
});

const signedIn: RedirectOutcome = { ok: true, url: undefined };

const askForCode = async () => {
  await userEvent.type(screen.getByLabelText("E-mail"), "ana@example.com");
  await userEvent.click(screen.getByRole("button", { name: "Wyślij kod" }));

  return screen.findByLabelText("Kod z wiadomości");
};

describe("SignInPage, the email step", () => {
  it("sends a code to the address and shows where it went", async () => {
    const sendSignInCode = vi.fn<AuthGateway["sendSignInCode"]>(() =>
      Promise.resolve({ ok: true }),
    );

    renderAuthPage(<SignInPage />, {
      path: "/sign-in",
      gateway: fakeAuthGateway({ sendSignInCode }),
    });

    await userEvent.type(screen.getByLabelText("E-mail"), "  ana@example.com ");
    await userEvent.click(screen.getByRole("button", { name: "Wyślij kod" }));

    expect(await screen.findByRole("heading", { name: "Wpisz kod." })).toBeInTheDocument();
    expect(screen.getByText("ana@example.com")).toBeInTheDocument();
    expect(sendSignInCode).toHaveBeenCalledExactlyOnceWith("ana@example.com");
  });

  it("asks for a real address before it sends anything", async () => {
    const sendSignInCode = vi.fn<AuthGateway["sendSignInCode"]>(() =>
      Promise.resolve({ ok: true }),
    );

    renderAuthPage(<SignInPage />, {
      path: "/sign-in",
      gateway: fakeAuthGateway({ sendSignInCode }),
    });

    await userEvent.type(screen.getByLabelText("E-mail"), "ana");
    await userEvent.click(screen.getByRole("button", { name: "Wyślij kod" }));

    expect(await screen.findByText("Podaj poprawny adres e-mail.")).toBeInTheDocument();
    expect(sendSignInCode).not.toHaveBeenCalled();
  });

  it("says to wait when codes were requested too often", async () => {
    const gateway = fakeAuthGateway({
      sendSignInCode: () => Promise.resolve(refusedWith(429, undefined)),
    });

    renderAuthPage(<SignInPage />, { path: "/sign-in", gateway });

    await userEvent.type(screen.getByLabelText("E-mail"), "ana@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Wyślij kod" }));

    expect(
      await screen.findByText("Za dużo prób w krótkim czasie. Odczekaj minutę i spróbuj ponownie."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toBeInTheDocument();
  });

  it("says the code could not be sent and stays on the address", async () => {
    const gateway = fakeAuthGateway({
      sendSignInCode: () => Promise.resolve(refusedWith(503, "SIGN_IN_CODE_NOT_SENT")),
    });

    renderAuthPage(<SignInPage />, { path: "/sign-in", gateway });

    await userEvent.type(screen.getByLabelText("E-mail"), "ana@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Wyślij kod" }));

    expect(
      await screen.findByText(
        "Nie udało się wysłać kodu na ten adres. Sprawdź, czy jest poprawny, i spróbuj ponownie.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toHaveValue("ana@example.com");
    expect(screen.queryByLabelText("Kod z wiadomości")).not.toBeInTheDocument();
  });

  it("explains an expired request from an MCP client", async () => {
    const gateway = fakeAuthGateway({
      sendSignInCode: () => Promise.resolve(refusedWith(400, "invalid_signature")),
    });

    renderAuthPage(<SignInPage />, { path: `/sign-in?${MCP_CLIENT_REQUEST}`, gateway });

    await userEvent.type(screen.getByLabelText("E-mail"), "ana@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Wyślij kod" }));

    expect(
      await screen.findByText(
        "Żądanie połączenia wygasło. Uruchom je ponownie z aplikacji, która Cię tu przekierowała.",
      ),
    ).toBeInTheDocument();
  });

  it("hides social sign-in when the server enables no provider", () => {
    renderAuthPage(<SignInPage />, { path: "/sign-in", providers: [] });

    expect(screen.queryByRole("button", { name: /Kontynuuj przez/ })).not.toBeInTheDocument();
  });

  it("follows the provider's page for Social sign-in", async () => {
    const providerPage = "https://github.com/login/oauth/authorize?client_id=x";

    const signInSocial = vi.fn<AuthGateway["signInSocial"]>(() =>
      Promise.resolve({ ok: true, url: providerPage }),
    );

    const followRedirect = vi.fn<AuthGateway["followRedirect"]>();

    renderAuthPage(<SignInPage />, {
      path: "/sign-in?redirectTo=%2Fewidencja",
      providers: ["github"],
      gateway: fakeAuthGateway({ signInSocial, followRedirect }),
    });

    await userEvent.click(screen.getByRole("button", { name: "Kontynuuj przez GitHub" }));

    expect(signInSocial).toHaveBeenCalledWith("github", `${globalThis.location.origin}/ewidencja`);
    expect(followRedirect).toHaveBeenCalledWith(providerPage);
  });

  it("offers each provider the server enables", () => {
    renderAuthPage(<SignInPage />, { path: "/sign-in", providers: ["github"] });

    expect(screen.getByRole("button", { name: "Kontynuuj przez GitHub" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Kontynuuj przez Google" }),
    ).not.toBeInTheDocument();
  });
});

describe("SignInPage, the code step", () => {
  it("signs in as soon as the sixth digit is in and returns to the page the user wanted", async () => {
    const signInWithCode = vi.fn<AuthGateway["signInWithCode"]>(() => Promise.resolve(signedIn));

    const router = renderAuthPage(<SignInPage />, {
      path: "/sign-in?redirectTo=%2Fewidencja%3Frok%3D2026",
      gateway: fakeAuthGateway({ signInWithCode }),
    });

    await userEvent.type(await askForCode(), "048213");

    expect(await screen.findByText("elsewhere")).toBeInTheDocument();
    expect(`${router.state.location.pathname}${router.state.location.search}`).toBe(
      "/ewidencja?rok=2026",
    );
    expect(signInWithCode).toHaveBeenCalledExactlyOnceWith("ana@example.com", "048213");
  });

  it("takes a pasted code and drops what is not a digit", async () => {
    const signInWithCode = vi.fn<AuthGateway["signInWithCode"]>(() => Promise.resolve(signedIn));

    renderAuthPage(<SignInPage />, {
      path: "/sign-in",
      gateway: fakeAuthGateway({ signInWithCode }),
    });

    const code = await askForCode();

    await userEvent.click(code);
    await userEvent.paste("Kod: 048 213");

    expect(await screen.findByText("elsewhere")).toBeInTheDocument();
    expect(signInWithCode).toHaveBeenCalledExactlyOnceWith("ana@example.com", "048213");
  });

  it("lets the phone offer the code from the message and shows a numeric keyboard", async () => {
    renderAuthPage(<SignInPage />, { path: "/sign-in" });

    const code = await askForCode();

    expect(code).toHaveAttribute("autocomplete", "one-time-code");
    expect(code).toHaveAttribute("inputmode", "numeric");
    expect(code).toHaveFocus();
  });

  it("says the code is wrong next to the field and takes the next try", async () => {
    const signInWithCode = vi
      .fn<AuthGateway["signInWithCode"]>()
      .mockResolvedValueOnce(refusedWith(400, "INVALID_OTP"))
      .mockResolvedValueOnce(signedIn);

    const router = renderAuthPage(<SignInPage />, {
      path: "/sign-in",
      gateway: fakeAuthGateway({ signInWithCode }),
    });

    const code = await askForCode();

    await userEvent.type(code, "111111");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ten kod jest nieprawidłowy. Wpisz go jeszcze raz.",
    );
    expect(code).toHaveValue("");
    expect(code).toHaveFocus();

    await userEvent.type(code, "048213");

    expect(await screen.findByText("elsewhere")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/pulpit");
    expect(signInWithCode).toHaveBeenLastCalledWith("ana@example.com", "048213");
  });

  it("says the code expired and offers a new one at once", async () => {
    const gateway = fakeAuthGateway({
      signInWithCode: () => Promise.resolve(refusedWith(400, "OTP_EXPIRED")),
    });

    renderAuthPage(<SignInPage />, { path: "/sign-in", gateway });

    await userEvent.type(await askForCode(), "048213");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ten kod stracił ważność. Wyślij nowy kod.",
    );
    expect(await screen.findByRole("button", { name: "Wyślij ponownie" })).toBeEnabled();
  });

  it("says there were too many wrong tries and offers a new code at once", async () => {
    const gateway = fakeAuthGateway({
      signInWithCode: () => Promise.resolve(refusedWith(403, "TOO_MANY_ATTEMPTS")),
    });

    renderAuthPage(<SignInPage />, { path: "/sign-in", gateway });

    await userEvent.type(await askForCode(), "048213");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Za dużo błędnych prób. Wyślij nowy kod i spróbuj ponownie.",
    );
    expect(await screen.findByRole("button", { name: "Wyślij ponownie" })).toBeEnabled();
  });

  it("says to wait when codes were tried too often", async () => {
    const gateway = fakeAuthGateway({
      signInWithCode: () => Promise.resolve(refusedWith(429, undefined)),
    });

    renderAuthPage(<SignInPage />, { path: "/sign-in", gateway });

    await userEvent.type(await askForCode(), "048213");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Za dużo prób w krótkim czasie. Odczekaj minutę i spróbuj ponownie.",
    );
    expect(await screen.findByText("Wyślij ponownie za 60 s")).toBeInTheDocument();
  });

  it("counts down before it offers to send the code again", async () => {
    renderAuthPage(<SignInPage />, { path: "/sign-in" });

    await askForCode();

    expect(await screen.findByText("Wyślij ponownie za 30 s")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Wyślij ponownie" })).not.toBeInTheDocument();
  });

  it("sends a new code, says the old one stopped working and counts down again", async () => {
    const sendSignInCode = vi.fn<AuthGateway["sendSignInCode"]>(() =>
      Promise.resolve({ ok: true }),
    );

    const gateway = fakeAuthGateway({
      sendSignInCode,
      signInWithCode: () => Promise.resolve(refusedWith(400, "OTP_EXPIRED")),
    });

    renderAuthPage(<SignInPage />, { path: "/sign-in", gateway });

    const code = await askForCode();

    await userEvent.type(code, "048213");
    await userEvent.click(await screen.findByRole("button", { name: "Wyślij ponownie" }));

    expect(
      await screen.findByText("Wysłaliśmy nowy kod. Poprzedni już nie działa."),
    ).toBeInTheDocument();
    expect(await screen.findByText("Wyślij ponownie za 30 s")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(code).toHaveFocus();
    expect(sendSignInCode).toHaveBeenCalledTimes(2);
    expect(sendSignInCode).toHaveBeenLastCalledWith("ana@example.com");
  });

  it("goes back to the email step with the address filled in", async () => {
    renderAuthPage(<SignInPage />, { path: "/sign-in" });

    await askForCode();
    await userEvent.click(screen.getByRole("button", { name: "Zmień adres" }));

    expect(await screen.findByLabelText("E-mail")).toHaveValue("ana@example.com");
    expect(screen.queryByLabelText("Kod z wiadomości")).not.toBeInTheDocument();
  });

  it("stays in the app after a normal Sign-in even when the server names a URL", async () => {
    const followRedirect = vi.fn<AuthGateway["followRedirect"]>();

    const gateway = fakeAuthGateway({
      signInWithCode: () => Promise.resolve({ ok: true, url: "http://localhost/pulpit" }),
      followRedirect,
    });

    const router = renderAuthPage(<SignInPage />, { path: "/sign-in", gateway });

    await userEvent.type(await askForCode(), "048213");

    expect(await screen.findByText("elsewhere")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/pulpit");
    expect(followRedirect).not.toHaveBeenCalled();
  });

  it("continues the MCP client's authorization after Sign-in", async () => {
    const consent = `/oauth/consent?${MCP_CLIENT_REQUEST}`;
    const followRedirect = vi.fn<AuthGateway["followRedirect"]>();

    const gateway = fakeAuthGateway({
      signInWithCode: () => Promise.resolve({ ok: true, url: consent }),
      followRedirect,
    });

    const router = renderAuthPage(<SignInPage />, {
      path: `/sign-in?${MCP_CLIENT_REQUEST}`,
      gateway,
    });

    await userEvent.type(await askForCode(), "048213");

    expect(followRedirect).toHaveBeenCalledWith(consent);
    expect(router.state.location.pathname).toBe("/sign-in");
  });

  it("explains an MCP client's request that expired while the code was on its way", async () => {
    const gateway = fakeAuthGateway({
      signInWithCode: () => Promise.resolve(refusedWith(400, "invalid_signature")),
    });

    renderAuthPage(<SignInPage />, { path: `/sign-in?${MCP_CLIENT_REQUEST}`, gateway });

    await userEvent.type(await askForCode(), "048213");

    expect(
      await screen.findByText(
        "Żądanie połączenia wygasło. Uruchom je ponownie z aplikacji, która Cię tu przekierowała.",
      ),
    ).toBeInTheDocument();
  });
});
