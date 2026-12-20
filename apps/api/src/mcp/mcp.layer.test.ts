import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { AccessTokenUserNotFoundError, Auth } from "@ksiega/auth";
import { layerSubprocess } from "@ksiega/capability/code-mode";
import type { Sandbox } from "@ksiega/capability/code-mode";
import {
  BuyerService,
  InvoiceService,
  KsefImportService,
  RevenueLedgerService,
  TaxpayerProfileService,
  TaxSummaryService,
} from "@ksiega/core/accounting";
import { AccountingToolkit } from "@ksiega/domain/accounting/accounting.contracts";
import {
  InvoiceNotFoundError,
  KsefNotConfiguredError,
  RevenueEntryNotFoundError,
} from "@ksiega/domain/accounting/accounting.errors";
import { Invoice, InvoiceId, InvoiceXml } from "@ksiega/domain/accounting/invoice";
import { CurrencyCode, Grosze, IsoDate } from "@ksiega/domain/accounting/money";
import {
  DocumentNumber,
  RevenueEntry,
  RevenueEntryId,
} from "@ksiega/domain/accounting/revenue-entry";
import { User, UserId } from "@ksiega/domain/identity/user";
import { DateTime, Effect, Layer, Option, Schema } from "effect";
import { HttpRouter } from "effect/http";

import { McpLayer } from "./mcp.layer.ts";

const ORIGIN = "http://localhost:23500";

const RESOURCE = `${ORIGIN}/api/mcp`;

const alice = new User({
  id: UserId.make("user-alice"),
  name: "Alice",
  email: "alice@example.com",
});

const missingId = RevenueEntryId.make("3f0c5c1e-8a4b-4c3e-9a51-6f1f2d1b7c10");

const draftId = InvoiceId.make("5b2e7c9a-1d4f-4a6b-8c3d-9e0f1a2b3c4d");

const blankDraft = {
  number: null,
  issueDate: "2026-12-14",
  saleDate: null,
  paymentDueDate: null,
  lumpSumRate: null,
  vatTreatment: null,
  currency: "EUR",
  buyerId: null,
  buyer: { name: "Acme GmbH", taxIdentifier: null, address: null, email: null },
  items: [{ name: "Consulting", quantity: 1500, unit: null, unitPriceMinor: null }],
  notes: null,
  paidOn: null,
} as const;

const ownedBy = (ownerId: UserId) =>
  new RevenueEntry({
    id: RevenueEntryId.make("7a1d1f0e-2b8c-4f5e-9d3a-0c6b5e4f3a21"),
    entryDate: IsoDate.make("2026-02-05"),
    revenueDate: IsoDate.make("2026-01-31"),
    documentNumber: DocumentNumber.make(`FV/${ownerId}`),
    ksefNumber: null,
    counterpartyCountryCode: null,
    counterpartyTaxId: null,
    amountGrosze: Grosze.make(1_000_000),
    lumpSumRate: "12",
    notes: null,
    foreignCurrency: null,
    createdAt: DateTime.makeUnsafe(0),
  });

const draftOf = (id: InvoiceId) =>
  Invoice.cases.Draft.make({
    id,
    revision: 4,
    content: {
      number: null,
      issueDate: null,
      saleDate: null,
      paymentDueDate: null,
      lumpSumRate: null,
      vatTreatment: null,
      currency: CurrencyCode.make("PLN"),
      buyerId: null,
      buyer: { name: null, taxIdentifier: null, address: null, email: null },
      items: [],
      notes: null,
      paidOn: null,
    },
    rejection: null,
    updatedAt: DateTime.makeUnsafe(0),
  });

const AccountingServicesFake = Layer.mergeAll(
  Layer.mock(TaxpayerProfileService)({ get: () => Effect.succeed(null) }),
  Layer.mock(RevenueLedgerService)({
    list: (ownerId) => Effect.succeed([ownedBy(ownerId)]),
    update: (_ownerId, id) => Effect.fail(new RevenueEntryNotFoundError({ id })),
  }),
  Layer.mock(TaxSummaryService)({ listZusPayments: () => Effect.succeed([]) }),
  Layer.mock(KsefImportService)({
    getConnection: () => Effect.succeed({ connection: null, encryptionConfigured: false }),
  }),
  Layer.mock(BuyerService)({ list: () => Effect.succeed([]) }),
  Layer.mock(InvoiceService)({
    saveDraft: (_ownerId, id, content) =>
      Effect.succeed(
        Invoice.cases.Draft.make({
          id,
          revision: 1,
          content,
          rejection: null,
          updatedAt: DateTime.makeUnsafe(0),
        }),
      ),
    review: (_ownerId, id) => Effect.fail(new InvoiceNotFoundError({ id })),
    send: () =>
      Effect.fail(new KsefNotConfiguredError({ reason: "Brak zapisanego połączenia z KSeF." })),
    check: (_ownerId, id) => Effect.succeed(draftOf(id)),
    getXml: (ownerId) =>
      Effect.succeed({ fileName: "faktura-1-12-2026.xml", xml: `<Faktura owner="${ownerId}"/>` }),
  }),
);

const AuthWithAccessTokens = Layer.mock(Auth)({
  mcpResourceServer: Option.some({
    resource: RESOURCE,
    accessTokenUserOf: (token: string) =>
      token === "alice-token"
        ? Effect.succeed(alice)
        : Effect.fail(new AccessTokenUserNotFoundError({ userId: UserId.make("user-gone") })),
  }),
});

const AuthWithoutBaseUrl = Layer.mock(Auth)({ mcpResourceServer: Option.none() });

const SubprocessSandbox = Option.some(layerSubprocess().pipe(Layer.provide(NodeServices.layer)));

const NoSandbox = Option.none();

const serve = (auth: Layer.Layer<Auth>, sandbox: Option.Option<Layer.Layer<Sandbox>>) =>
  Effect.gen(function* () {
    const { handler, dispose } = HttpRouter.toWebHandler(
      McpLayer(sandbox).pipe(Layer.provide(AccountingServicesFake), Layer.provide(auth)),
      { disableLogger: true },
    );

    yield* Effect.addFinalizer(() => Effect.promise(dispose));

    return handler;
  });

const PROTOCOL_VERSION = "2026-07-28";

type Json =
  | string
  | number
  | boolean
  | null
  | ReadonlyArray<Json>
  | { readonly [key: string]: Json };

const mcpRequest = (
  method: "tools/list" | "tools/call",
  params: { readonly name?: string; readonly arguments?: { readonly [key: string]: Json } },
  authorization?: string,
) =>
  new Request(RESOURCE, {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
      "mcp-protocol-version": PROTOCOL_VERSION,
      "mcp-method": method,
      ...(params.name === undefined ? undefined : { "mcp-name": params.name }),
      ...(authorization === undefined ? undefined : { authorization }),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
          "io.modelcontextprotocol/clientCapabilities": {},
          "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" },
        },
      },
    }),
  });

const listTools = (authorization?: string) => mcpRequest("tools/list", {}, authorization);

const callTool = (name: string, args: { readonly [key: string]: Json }) =>
  mcpRequest("tools/call", { name, arguments: args }, "Bearer alice-token");

const JsonRpcError = Schema.Struct({
  error: Schema.Struct({ code: Schema.Finite, message: Schema.String }),
  id: Schema.Null,
});

const ToolList = Schema.Struct({
  result: Schema.Struct({ tools: Schema.Array(Schema.Struct({ name: Schema.String })) }),
});

const ToolResult = <S extends Schema.Top>(structuredContent: S) =>
  Schema.Struct({
    result: Schema.Struct({
      isError: Schema.optional(Schema.Boolean),
      structuredContent,
      content: Schema.Array(Schema.Struct({ type: Schema.Literal("text"), text: Schema.String })),
    }),
  });

const ToolError = Schema.Struct({
  result: Schema.Struct({
    isError: Schema.Literal(true),
    content: Schema.Array(Schema.Struct({ type: Schema.Literal("text"), text: Schema.String })),
  }),
});

const EntryList = Schema.Struct({ entries: Schema.Array(RevenueEntry) });

const SavedDraft = Schema.Struct({ invoice: Invoice.cases.Draft });

const ProgramResult = Schema.Struct({
  result: Schema.Array(Schema.String),
  toolCalls: Schema.Array(Schema.String),
});

const lastMessage = (body: string, contentType: string | null) =>
  contentType?.startsWith("text/event-stream") === true
    ? (body
        .split("\n")
        .filter((line) => line.startsWith("data: "))
        .at(-1)
        ?.slice("data: ".length) ?? "")
    : body;

const read = <S extends Schema.Top>(schema: S, response: Response) =>
  Effect.promise(() => response.text()).pipe(
    Effect.map((body) => lastMessage(body, response.headers.get("content-type"))),
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(schema))),
  );

const send = (handler: (request: Request) => Promise<Response>, request: Request) =>
  Effect.promise(() => handler(request));

const accountingToolNames = Object.keys(AccountingToolkit.tools).toSorted();

const toolNames = (handler: (request: Request) => Promise<Response>) =>
  Effect.gen(function* () {
    const { result } = yield* read(ToolList, yield* send(handler, listTools("Bearer alice-token")));

    return result.tools.map((tool) => tool.name).toSorted();
  });

describe("McpLayer with access tokens", () => {
  it.effect("refuses a request without an access token with an RFC 9728 challenge", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens, SubprocessSandbox);

      const response = yield* send(handler, listTools());
      const body = yield* read(JsonRpcError, response);

      assert.strictEqual(response.status, 401);
      assert.strictEqual(
        response.headers.get("www-authenticate"),
        `Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp"`,
      );
      assert.strictEqual(body.error.code, -32000);
    }),
  );

  it.effect("refuses an access token whose User is unknown", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens, SubprocessSandbox);

      const response = yield* send(handler, listTools("Bearer stolen-token"));

      assert.strictEqual(response.status, 401);
      assert.include(response.headers.get("www-authenticate") ?? "", "resource_metadata=");
    }),
  );

  it.effect("refuses a scheme other than Bearer", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens, SubprocessSandbox);

      const response = yield* send(handler, listTools("DPoP alice-token"));

      assert.strictEqual(response.status, 401);
    }),
  );

  it.effect("lists every Accounting tool and the code mode tools", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens, SubprocessSandbox);

      assert.deepStrictEqual(
        yield* toolNames(handler),
        [...accountingToolNames, "search", "execute"].toSorted(),
      );
    }),
  );

  it.effect("runs a tool for the Current User the access token names", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens, SubprocessSandbox);

      const { result } = yield* read(
        ToolResult(EntryList),
        yield* send(handler, callTool("listRevenueEntries", { year: 2026 })),
      );

      assert.isFalse(result.isError ?? false);
      assert.deepStrictEqual(
        result.structuredContent.entries.map((entry) => entry.documentNumber),
        ["FV/user-alice"],
      );
    }),
  );

  it.effect("saves an Invoice Draft that is mostly blank", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens, SubprocessSandbox);

      const { result } = yield* read(
        ToolResult(SavedDraft),
        yield* send(handler, callTool("saveInvoiceDraft", { id: draftId, content: blankDraft })),
      );

      assert.isFalse(result.isError ?? false);
      assert.strictEqual(result.structuredContent.invoice.id, draftId);
      assert.strictEqual(result.structuredContent.invoice.revision, 1);
      assert.strictEqual(result.structuredContent.invoice.content.buyer.name, "Acme GmbH");
      assert.strictEqual(result.structuredContent.invoice.content.items[0]?.quantity, 1500);
      assert.isNull(result.structuredContent.invoice.content.number);
    }),
  );

  it.effect("returns InvoiceNotFoundError from a review as a tool error result", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens, SubprocessSandbox);

      const { result } = yield* read(
        ToolError,
        yield* send(handler, callTool("reviewInvoice", { id: draftId })),
      );

      const error = yield* Schema.decodeEffect(Schema.fromJsonString(InvoiceNotFoundError))(
        result.content.map((part) => part.text).join(""),
      );

      assert.strictEqual(error.id, draftId);
    }),
  );

  it.effect("returns KsefNotConfiguredError from a send as a tool error result", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens, SubprocessSandbox);

      const { result } = yield* read(
        ToolError,
        yield* send(handler, callTool("sendInvoice", { id: draftId, revision: 4 })),
      );

      const error = yield* Schema.decodeEffect(Schema.fromJsonString(KsefNotConfiguredError))(
        result.content.map((part) => part.text).join(""),
      );

      assert.strictEqual(error.reason, "Brak zapisanego połączenia z KSeF.");
    }),
  );

  it.effect("checks an Invoice and returns its FA(3) XML for the Current User", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens, SubprocessSandbox);

      const checked = yield* read(
        ToolResult(SavedDraft),
        yield* send(handler, callTool("checkInvoice", { id: draftId })),
      );

      const xml = yield* read(
        ToolResult(InvoiceXml),
        yield* send(handler, callTool("getInvoiceXml", { id: draftId })),
      );

      assert.strictEqual(checked.result.structuredContent.invoice.id, draftId);
      assert.strictEqual(checked.result.structuredContent.invoice.revision, 4);
      assert.deepStrictEqual(xml.result.structuredContent, {
        fileName: "faktura-1-12-2026.xml",
        xml: '<Faktura owner="user-alice"/>',
      });
    }),
  );

  it.effect("runs a code-mode program over accounting tools as the Current User", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens, SubprocessSandbox);

      const { result } = yield* read(
        ToolResult(ProgramResult),
        yield* send(
          handler,
          callTool("execute", {
            code: "const { entries } = await tools.listRevenueEntries({ year: 2026 }); return entries.map((e) => e.documentNumber);",
          }),
        ),
      );

      assert.isFalse(result.isError ?? false);
      assert.deepStrictEqual(result.structuredContent.result, ["FV/user-alice"]);
      assert.deepStrictEqual(result.structuredContent.toolCalls, ["listRevenueEntries"]);
    }),
  );

  it.effect("returns RevenueEntryNotFoundError as a tool error result", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens, SubprocessSandbox);

      const { result } = yield* read(
        ToolError,
        yield* send(handler, callTool("updateRevenueEntry", { id: missingId, lumpSumRate: "8.5" })),
      );

      const error = yield* Schema.decodeEffect(Schema.fromJsonString(RevenueEntryNotFoundError))(
        result.content.map((part) => part.text).join(""),
      );

      assert.strictEqual(error.id, missingId);
    }),
  );
});

describe("McpLayer without a code mode sandbox", () => {
  it.effect("lists every Accounting tool and no code mode tool", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens, NoSandbox);

      assert.deepStrictEqual(yield* toolNames(handler), accountingToolNames);
    }),
  );

  it.effect("runs an Accounting tool for the Current User", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens, NoSandbox);

      const { result } = yield* read(
        ToolResult(EntryList),
        yield* send(handler, callTool("listRevenueEntries", { year: 2026 })),
      );

      assert.isFalse(result.isError ?? false);
      assert.deepStrictEqual(
        result.structuredContent.entries.map((entry) => entry.documentNumber),
        ["FV/user-alice"],
      );
    }),
  );
});

describe("McpLayer without AUTH_BASE_URL", () => {
  it.effect("answers 503", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithoutBaseUrl, SubprocessSandbox);

      const response = yield* send(handler, listTools("Bearer alice-token"));

      assert.strictEqual(response.status, 503);
    }),
  );
});
