# Auth

## What exists

Sign-in with an email address and a Sign-in code through better-auth's `emailOTP` plugin, mounted at `/api/auth` in the api (Identity ADR 0003). There is no password and no sign-up: the first Sign-in with a new address creates the User. GitHub and Google sign-in when their client id and secret are set; the `signInMethods` RPC tells the web which buttons to show. One page, `/sign-in`, with two steps (the address, then the code), and "Wyloguj" in the account menu, the round button with the user's initial in the header. The api reads the session in its RPC middleware and fails with `UnauthorizedError` without one.

Mail goes through the `Mailer` port; locally it lands in Mailpit, at `urls.mailpit` in `.dev/state.json` (root ADR 0006).

Code: `apps/web/src/features/auth/`, the resend countdown in `packages/client-runtime/src/identity/sign-in-code.atoms.ts`, `packages/auth/`, `packages/core/src/mail/` (the template), `packages/mail/`, tables created in `packages/database/migrations/0001_init.sql`.

## How to reach it

`/sign-in` while signed out. The demo user is `demo@example.com`; `pnpm dev:doctor` signs it in once, which creates it. For a new user, use a unique address such as `verify+<timestamp>@example.com`. Never a real one.

`pnpm -s dev:code <email>` prints the newest code Mailpit holds for an address and nothing else, so it fits in `"$(…)"`. The code is also the first six characters of the mail's subject. To read a whole mail: `GET <mailpit>/api/v1/search?query=to:<email>` for the newest message id, then `GET <mailpit>/api/v1/message/<id>` for its `Text` and `HTML`.

## Drive

1. On `/sign-in`, submit the empty form. One field error appears: "Podaj poprawny adres e-mail."
2. Enter a new address and choose "Wyślij kod". The second step shows the address, the code field has focus, and Mailpit holds a mail whose subject starts with the code.
3. Type six wrong digits. The page checks them without a click, says the code is wrong next to the field, empties the field and keeps focus in it.
4. Wait for "Wyślij ponownie za … s" to count down to the "Wyślij ponownie" button and use it. A notice says a new code was sent and the countdown starts again. The code from the first mail is now refused.
5. Enter the newest code. You land on `/ewidencja`, and the account menu shows the address, because a new User has no name.
6. Sign out with "Wyloguj". You are on `/sign-in`, and `/ewidencja` redirects to `/sign-in?redirectTo=%2Fewidencja`.
7. Sign in as the demo user from that URL. You land on `/ewidencja` and see the demo user's records, not the new user's.
8. When you touched the redirect or the MCP flow: start an authorization from an MCP client while signed out. It lands on `/sign-in` with a signed query, and after the code you are on `/oauth/consent`, not in the app.

Also try: "Zmień adres" returns to the first step with the address still in the field, and pasted text such as `Kod: 048 213` keeps only the digits.

## What usually lies

- **"Invalid origin" in dev.** `pnpm dev` sets `AUTH_BASE_URL` to the web URL and `AUTH_TRUSTED_ORIGINS` to the api URL, because the Vite proxy rewrites `Origin` to it. If sign-in fails only in dev with `403`, one of the two drifted. Check `.dev/logs/api.log`.
- **An older code.** Asking again replaces the code, and three wrong tries end it. `dev:code` reads the newest mail, so run it after the step that sends one, not before.
- **"The code was sent" with no mail.** The api answers before the mail goes out. A broken transport shows only as `account mail failed` in `.dev/logs/api.log` and an empty Mailpit.
- **No rate limit in dev.** better-auth limits the code routes only when `NODE_ENV` is `production`, so the "Za dużo prób" message never appears locally. The unit tests of the form cover it.
- **Stale data after sign-out.** The private routes keep their atoms in their own registry, which sign-out disposes when it leaves them (root ADR 0010). If something moves those atoms to the root registry, the next user briefly sees the previous user's records. Step 7 after step 5 catches it.
- **A session cookie from an earlier run.** A reused browser profile is already signed in, so `/sign-in` jumps straight into the app. Start from a fresh profile or sign out first.
- **Unit tests of the form.** They never talk to better-auth or Mailpit, so a broken `/api/auth` route or a broken mail adapter passes them.
- **Pasting in a headless browser.** Clipboard access is denied there. `document.execCommand("insertText", false, "Kod: 048 213")` on the focused field stands in for a paste.
