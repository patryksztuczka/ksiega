# Deploy

`apps/infra/alchemy.run.ts` deploys the api as one Cloudflare Worker, `apps/infra/src/worker.ts`, which serves `apps/web/dist` as static assets and reaches Postgres on your VPS through Cloudflare Hyperdrive (root ADR 0016).

## Connect Cloudflare

Once per machine, add the provider to an Alchemy profile:

```sh
pnpm --filter @ksiega/infra exec alchemy profile edit --add Cloudflare
```

In CI, set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` instead.

## Point it at Postgres

Put the connection string for your VPS Postgres database in `.env.production.local`, which Git ignores:

```sh
DATABASE_URL=postgres://user:password@host:5432/app
```

In CI, set `DATABASE_URL` as a secret instead. `pnpm env:check` with `APP_ENV=production` fails while it is missing.

Alchemy keeps the state of this stack on Cloudflare, in a Worker and its Durable Object that the first deploy creates. `Cloudflare.state({ name: "ksiega" })` in `apps/infra/alchemy.run.ts` names the Worker `alchemy-state-store-ksiega`, so nobody takes it for a stray Worker. Deleting it loses the record of what the stack owns. If that happens, `pnpm --filter @ksiega/infra exec alchemy deploy --stage prod --adopt` recreates the store and adopts the resources still there. The api Worker has the fixed name `ksiega`, so the deploy finds it instead of creating a second Worker.

## Deploy

```sh
pnpm run deploy      # plain `pnpm deploy` is a pnpm built-in
```

The deploy builds every package, applies `packages/database/migrations/` to `DATABASE_URL` through `packages/database/src/migrate.ts` (root ADR 0011), then runs `alchemy deploy --stage prod` on `apps/infra/alchemy.run.ts`.

`pnpm --filter @ksiega/infra run destroy` removes the deployed resources.

## Before a deploy

A deploy to a shared stage, `alchemy destroy`, and a deploy whose plan replaces or deletes a resource need the owner's approval before you run them ([AGENTS.md](../../AGENTS.md#ask-first)).

## Mail transport

Sign-up sends a confirmation link, so a deployed api needs a production mail transport. Only local Mailpit is wired today, and without a real transport the api refuses to start. Planned provider: **Cloudflare Email Service** — add its `Mailer` adapter (root ADR 0006) and set `MAIL_TRANSPORT` before the first deploy.
