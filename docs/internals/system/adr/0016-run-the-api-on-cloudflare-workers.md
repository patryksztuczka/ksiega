# Run the api on Cloudflare Workers as the only host

**Status:** accepted, 2026-12-13.

The template shipped two hosts so a project could pick one and delete the other (root ADR 0013). `ksiega` runs on Cloudflare Workers and reaches Postgres on the owner's VPS through Hyperdrive, so keeping a second Node container host, Dockerfile and image smoke check would maintain dead deployment code.

`apps/infra/alchemy.run.ts` deploys `apps/infra/src/worker.ts` as one Cloudflare Worker named `ksiega` via Alchemy. The Worker serves the built SPA in `apps/web/dist` as static assets, handles `/api/*` and `/.well-known/*`, connects to Postgres through Cloudflare Hyperdrive, runs MCP code mode inside a Worker Loader sandbox, and lets Alchemy generate better-auth's signing secret. Local development runs the Worker with `alchemy dev` against this checkout's Docker Postgres and Mailpit.

## Consequences

- Code in `apps/api` and every package it imports must stay compatible with workerd: no long-lived background process, no filesystem access and no Node-only libraries. Recurring work runs as Cloudflare Cron Triggers rather than in-process loops.
- `packages/database/src/migrate.ts` remains a Node entry point run before deploy and in local development against `DATABASE_URL` directly (root ADR 0011).
- The Alchemy stack state lives on Cloudflare in the state store Worker named `alchemy-state-store-ksiega`.
- Production mail requires a Worker-compatible `Mailer` adapter (planned: Cloudflare Email Service, root ADR 0006).

## Considered options

- Keep the Node container host on the VPS alongside Postgres: simpler for Node-only tools, but requires managing a container runtime, reverse proxy and TLS on the VPS instead of deploying the Worker and static SPA directly to Cloudflare.
