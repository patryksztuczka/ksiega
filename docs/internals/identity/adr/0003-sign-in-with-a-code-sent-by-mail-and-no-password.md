# Sign in with a code sent by mail, and no password

**Status:** accepted, 2026-12-20.

taxOS started with email and password: a sign-up form, a confirmation link, a forgotten-password flow and a reset link. That is four screens and two mails before a sole trader sees their revenue register, and a password to remember for an app they open a few times a month. The owner asked for email and a one-time code, with the sign-in experience as the priority.

A person signs in with their email address and a Sign-in code: six digits sent to that address, valid for 10 minutes. better-auth's `emailOTP` plugin does it (Identity ADR 0001), and `packages/auth` no longer turns on `emailAndPassword` or `emailVerification`. The first Sign-in with an address nobody used before creates the User, so there is no sign-up. Reading the code proves the address, so every User made this way has a verified email. GitHub and Google stay as they were.

The mail is one template with the code in its subject and no link. A code can be read on a phone and typed on a laptop; a link signs in the device that opened the mail, which is often the wrong one.

## Consequences

- Mail is now on the path of every Sign-in by email. When the transport fails, nobody signs in that way and the screen still says the code was sent, because better-auth sends the mail after it answers. The Worker logs `account mail failed`.
- Whoever reads a mailbox can sign in as its User. There is no second factor.
- better-auth stores only a hash of the code. Three wrong tries end a code, and asking again replaces it, so only the newest mail works.
- A new User has an empty name. Every place that shows a name falls back to the email address (`apps/web/src/app/account-name.ts`).
- The `accounts` rows of Users who signed up with a password keep their hash. Nothing reads it, and the routes that set or change a password are in `disabledPaths`. Dropping the column's data needs its own migration and sign-off.
- When a User whose email was never confirmed signs in with a code, the plugin deletes that old password and ends their other Sessions.
- better-auth limits both code routes to 3 requests a minute for one IP address, only when `NODE_ENV` is `production`, and it counts in the memory of one Worker isolate. It reads the address from `x-forwarded-for` alone, so on Cloudflare this needs checking before it is relied on. The screen waits 30 seconds before it offers another code and has its own message for a 429.
- Sign-in from an MCP client continues to Consent for a new User too. This replaces the last consequence of Identity ADR 0002.

## Considered options

- A link in the mail instead of a code: it signs in the device that opened it, and mail scanners that follow links can use it up.
- Keeping the password as a second way in: two ways to sign in mean the reset flow and its mail stay, which is what we wanted gone.
- Passkeys: no mail on the sign-in path, but a lost device needs a recovery flow, which is a code by mail again. Add them on top later if Sign-in by mail proves too slow.
