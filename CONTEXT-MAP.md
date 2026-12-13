# Context map

## Contexts

- [Accounting](./docs/internals/accounting/GLOSSARY.md): owns a User's Taxpayer Profile, Revenue Entries (ewidencja przychodów), ZUS Payments, lump-sum tax calculations, KSeF 2.0 invoice import, and JPK_EWP(4) XML export.
- [Todos](./docs/internals/todos/GLOSSARY.md): owns the Todos a User keeps, their titles and whether each is done. The example context; being replaced by Accounting.
- [Identity](./docs/internals/identity/GLOSSARY.md): owns every User, how they sign in and their Sessions. Sign-in runs on better-auth (Identity ADR 0001).

## Relationships

- **Identity → Accounting**: every Taxpayer Profile, Revenue Entry, ZUS Payment, and KSeF Connection belongs to one User, referenced by id only. Accounting learns the caller from Identity's authentication middleware; Accounting never reads Identity's tables.
- **Accounting → Identity**: none. Identity knows nothing about Accounting.
- **Identity → Todos**: every Todo belongs to one User, referenced by id only. Todos learns who is calling from Identity's authentication middleware, which provides the Current User to each request; Todos never reads Identity's tables. A request without a valid Session is refused before a Todos handler runs.
- **Todos → Identity**: none. Identity knows nothing about Todos, so removing the Todos context leaves sign-in working.

## Where each context's documents live

Each context keeps its glossary, its ADRs and any module files in its own folder under [docs/internals](./docs/internals). Decisions that belong to no single context live in [docs/internals/system/adr](./docs/internals/system/adr).

| Context            | Docs                                                     | Code                                                                                                                                                                                                                                    | ADRs cited as  |
| ------------------ | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Accounting         | [docs/internals/accounting](./docs/internals/accounting) | `packages/core/src/accounting`, `packages/domain/src/accounting`, `packages/ksef`, `packages/nbp`, `apps/api/src/capabilities/accounting.capabilities.ts`, `packages/client-runtime/src/accounting`, `apps/web/src/features/accounting` | Accounting ADR |
| Todos              | [docs/internals/todos](./docs/internals/todos)           | `packages/core/src/todos`, `packages/domain/src/todos`, `apps/api/src/capabilities/todos.capabilities.ts`, `packages/client-runtime/src/todos`, `apps/web/src/features/todos`                                                           | Todos ADR      |
| Identity           | [docs/internals/identity](./docs/internals/identity)     | `packages/auth`, `packages/domain/src/identity`, `packages/client-runtime/src/identity`                                                                                                                                                 | Identity ADR   |
| none (system-wide) | [docs/internals/system](./docs/internals/system)         |                                                                                                                                                                                                                                         | root ADR       |

Identity has no folder in `packages/core` yet: better-auth holds its rules, and the adapter in `packages/auth` maps them to the contract. It gets one when Identity grows rules of its own.
