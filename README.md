# ksiega

Personal electronic accounting tool for a sole proprietorship in Poland (JDG on ryczałt). It keeps the revenue register (_ewidencja przychodów_) in Postgres in line with the Ministry of Finance regulation of 6 September 2025 (Dz.U. z 2025 r. poz. 1294), calculates lump-sum tax summaries, and exports `JPK_EWP(4).xml` validated against the official XSD for manual submission via Klient JPK WEB (with planned support for KSeF invoice import and `JPK_ST(1)`). The `todos` example stays in place temporarily as a working reference for RPC and MCP.

[AGENTS.md](AGENTS.md) · [Context map](CONTEXT-MAP.md) · [Docs](docs/README.md)

## What is in it

- `apps/api`: Effect v4 api serving every operation over Effect RPC (`/api/rpc`) and MCP (`/api/mcp`, with code mode), plus better-auth (`/api/auth/*`).
- `apps/web`: React 19 SPA with React Router, Effect atoms (`packages/client-runtime`), React Hook Form validated by Effect Schemas, Tailwind 4, shadcn components and Paraglide i18n.
- `apps/infra`: Alchemy 2 stack deploying the api and static SPA as one Cloudflare Worker (`ksiega`) connected to Postgres via Hyperdrive (root ADR 0016).
- `packages/database`: SQL repositories, migrations in `packages/database/migrations/`, and the Node migration runner (`packages/database/src/migrate.ts`).

## Stack

- **Effect 4.0.7** end to end: RPC, MCP (`effect/ai`), SQL, Schema, Config.
- **Cloudflare Workers** + **Hyperdrive** to Postgres on a VPS (Docker locally, Testcontainers in tests).
- **Alchemy 2** (beta) for infrastructure in `apps/infra/alchemy.run.ts`.
- **better-auth** for sign-in and MCP OAuth, wired through `@alchemy.run/better-auth`.
- **Vite+ 1.4.0** (`vp`): dev server, build, Vitest, oxlint, oxfmt, task runner and Git hooks.
- **TypeScript 7** with Effect diagnostics, **pnpm 11**, **Node 26**.

## Quickstart

```sh
pnpm install
pnpm dev
```

`pnpm dev` starts local Postgres and Mailpit in Docker, runs migrations, starts the Worker locally via `alchemy dev`, and serves the web app with `vp dev`. Run `pnpm dev:doctor` in a second terminal to verify the stack and sign the demo user `demo@example.com` in. There is no password: `pnpm dev:code <email>` prints the Sign-in code from Mailpit. [Local development](docs/operations/development.md) covers prerequisites, ports, mail, environment variables and social sign-in.

## Deploy

```sh
pnpm run deploy      # plain `pnpm deploy` is a pnpm built-in
```

This builds every package, applies `packages/database/migrations/` against `DATABASE_URL`, and deploys the Cloudflare Worker stack (`apps/infra/alchemy.run.ts`). Production serves the app at `https://taxos.lastlab.win` and sends account mail through Cloudflare Email Service (root ADR 0006). [Deploy](docs/operations/deploy.md) lists the values a deploy needs.

## Thanks

The template this project started from borrows from:

- [rat-stack](https://github.com/joelhooks/rat-stack) by Joel Hooks. See [`UPSTREAM.md`](UPSTREAM.md).
- [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan: the principle, playbook and review skills in `.agents/skills/`. See [`.agents/skills/UPSTREAM.md`](.agents/skills/UPSTREAM.md).
- [anti-slop](https://github.com/dmmulroy/anti-slop) by Dillon Mulroy: the `anti-slop` lint rules. See [`tools/oxlint/anti-slop/UPSTREAM.md`](tools/oxlint/anti-slop/UPSTREAM.md).

## License

Add your own before publishing.

## Origin

This project started from the template at https://github.com/patryksztuczka/boberstack, commit [`94855ac`](https://github.com/patryksztuczka/boberstack/tree/94855ac7249085d9f965e5dd0c01ae919df68234), on 2026-12-13.

Setup cut the desktop app, the mobile app, the welcome page and the beaver, the CLI, HttpApi and OpenAPI, and the Node container host. To cut a part later or bring one back, read its section in the template's [keep-or-cut skill](https://github.com/patryksztuczka/boberstack/blob/94855ac7249085d9f965e5dd0c01ae919df68234/.agents/skills/keep-or-cut/SKILL.md): it lists every file and line the part touches. To bring a part back, copy those from the template, then compare with the template's latest `master` for newer versions.
