# Deploy

`apps/infra/alchemy.run.ts` deploys the api as one Cloudflare Worker, `apps/infra/src/worker.ts`, which serves `apps/web/dist` as static assets and reaches Postgres on your VPS through Cloudflare Hyperdrive (root ADR 0016). Production runs at `https://taxos.lastlab.win` and sends account mail through Cloudflare Email Service.

## Connect Cloudflare

Once per machine, add the provider to an Alchemy profile:

```sh
pnpm --filter @ksiega/infra exec alchemy profile edit --add Cloudflare
```

In CI, set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` instead.

## Set the production values

Put them in `.env.production.local`, which Git ignores:

```sh
DATABASE_URL=postgres://user:password@host:5432/app
AUTH_BASE_URL=https://taxos.lastlab.win
MAIL_TRANSPORT=cloudflare-email
MAIL_FROM_EMAIL=noreply@taxos.lastlab.win
MAIL_FROM_NAME=taxOS
KSEF_ENCRYPTION_KEY=<output of: openssl rand -base64 32>
MCP_CODE_MODE=off
```

| Variable              | What the deploy does with it                                                                                                                                           |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`        | Migrates this database, then gives it to Hyperdrive as the Worker's Postgres.                                                                                          |
| `AUTH_BASE_URL`       | Serves the Worker on this URL's hostname ([Custom domain](#custom-domain)) and gives sign-in and MCP clients the app's origin.                                         |
| `MAIL_TRANSPORT`      | Picks the `Mailer` adapter. A deploy uses `cloudflare-email` ([Mail transport](#mail-transport)).                                                                      |
| `MAIL_FROM_EMAIL`     | The sender of account mail. The deploy onboards its domain for sending.                                                                                                |
| `MAIL_FROM_NAME`      | The name shown next to the sender address. Defaults to `taxOS`.                                                                                                        |
| `KSEF_ENCRYPTION_KEY` | Encrypts stored KSeF tokens. Without it KSeF operations fail and the other screens keep working (accounting ADR 0003). Changing it makes the stored tokens unreadable. |
| `MCP_CODE_MODE`       | `off` removes the MCP tools `search` and `execute` and their Worker Loader binding, which Cloudflare refuses on Workers Free (root ADR 0015). Defaults to `on`.        |

In CI, set the same names as secrets instead. `APP_ENV=production pnpm env:check` fails while `DATABASE_URL`, `AUTH_BASE_URL`, `MAIL_TRANSPORT` or `MAIL_FROM_EMAIL` is missing.

## Custom domain

Outside `pnpm dev`, the deploy attaches the hostname of `AUTH_BASE_URL` to the Worker as a Cloudflare custom domain and turns its `workers.dev` address off, so the app has one origin. Cloudflare creates the DNS record and the certificate. The hostname's zone, `lastlab.win` for production, must already be in the Cloudflare account.

A stage deployed without `AUTH_BASE_URL` stays on its `workers.dev` address. `pnpm run deploy` rejects that, because sign-in and MCP clients would have no stable origin.

## Mail transport

Every Sign-in by email sends a Sign-in code (Identity ADR 0003), so the api refuses to start without `MAIL_TRANSPORT` (root ADR 0006). With `cloudflare-email`, `packages/mail/src/cloudflare-email.ts` sends through [Cloudflare Email Service](https://developers.cloudflare.com/email-service/) over a `send_email` binding on the Worker, named `Email`, that allows one sender: `MAIL_FROM_EMAIL`. This is the adapter root ADR 0016 lists as planned. `pnpm dev` keeps `MAIL_TRANSPORT=mailpit` and gets no binding.

Cloudflare sends only from a domain onboarded to Email Service. Outside `pnpm dev`, the deploy registers the domain part of `MAIL_FROM_EMAIL` as a sending subdomain in the zone that contains it, and Cloudflare adds the DKIM, SPF and return-path records under that name. Keep the sender on a subdomain, as `noreply@taxos.lastlab.win` is. The apex `lastlab.win` receives mail through Email Routing, and a sender address directly on it would make the deploy onboard the apex.

If the subdomain already exists in the zone, the deploy refuses to take it over. Run it once with `--adopt`, as in [Stack state](#stack-state). Changing the domain of `MAIL_FROM_EMAIL` replaces the sending subdomain, so that deploy needs the owner's approval first ([Before a deploy](#before-a-deploy)).

Who can receive the mail depends on the account's Workers plan ([pricing](https://developers.cloudflare.com/email-service/platform/pricing/)):

- On Workers Free, Cloudflare delivers only to destination addresses verified in the account. Verify a person's address there before their first Sign-in, or they never get the Sign-in code.
- Any other recipient needs Workers Paid, which includes 3,000 messages a month and charges $0.35 per 1,000 after that.

The sign-in screen says the code was sent even when the send fails, because the mail goes out after the api answers. When a send fails, the Worker logs `account mail failed` with the recipient and a reason that starts with Cloudflare's code: `E_RECIPIENT_PLAN_RESTRICTED` for an unverified recipient on the Free plan, `E_SENDER_DOMAIN_NOT_AVAILABLE` for a domain that is not available for sending, `E_SENDER_NOT_VERIFIED` for a sender address that is not allowed. Cloudflare's [Workers API page](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/) lists every code.

## Stack state

Alchemy keeps the state of this stack on Cloudflare, in a Worker and its Durable Object that the first deploy creates. `Cloudflare.state({ name: "taxos" })` in `apps/infra/alchemy.run.ts` names the Worker `alchemy-state-store-taxos`, so nobody takes it for a stray Worker. Deleting it loses the record of what the stack owns. If that happens, `pnpm --filter @ksiega/infra exec alchemy deploy --stage prod --adopt` recreates the store and adopts the resources still there. The api Worker has the fixed name `taxos`, so the deploy finds it instead of creating a second Worker.

## Deploy

```sh
pnpm run deploy      # plain `pnpm deploy` is a pnpm built-in
```

The deploy builds every package, applies `packages/database/migrations/` to `DATABASE_URL` through `packages/database/src/migrate.ts` (root ADR 0011), then runs `alchemy deploy --stage prod` on `apps/infra/alchemy.run.ts`.

`pnpm --filter @ksiega/infra run destroy` removes the deployed resources.

## Before a deploy

A deploy to a shared stage, `alchemy destroy`, and a deploy whose plan replaces or deletes a resource need the owner's approval before you run them ([AGENTS.md](../../AGENTS.md#ask-first)).
