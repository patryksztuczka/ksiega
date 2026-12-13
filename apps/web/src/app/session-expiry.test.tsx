import { RegistryProvider } from "@effect/atom-react";
import { AccountingRpcClientLayer } from "@ksiega/client-runtime/accounting";
import { ApiOrigin } from "@ksiega/client-runtime/api-origin";
import { clientLayer } from "@ksiega/client-runtime/atom-runtime";
import {
  McpClientDirectoryLayer,
  SignInMethodsRpcClientLayer,
} from "@ksiega/client-runtime/identity";
import { render, screen } from "@testing-library/react";
import { Effect, Layer, Predicate, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { Atom } from "effect/reactivity";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vite-plus/test";

import { RevenueLedgerPage } from "../features/accounting/index.ts";
import { SignedInLayout } from "./signed-in-layout.tsx";

const RequestEnvelope = Schema.fromJsonString(
  Schema.Struct({
    id: Schema.Union([Schema.String, Schema.Finite]),
    tag: Schema.String,
  }),
);

const rpcAnswering = (exitByTag: (tag: string) => string) =>
  Layer.mergeAll(
    AccountingRpcClientLayer,
    SignInMethodsRpcClientLayer,
    McpClientDirectoryLayer,
  ).pipe(
    Layer.provide(ApiOrigin.layer("http://api.test")),
    Layer.provide(
      Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request) =>
          Effect.gen(function* () {
            const raw = Predicate.isTagged(request.body, "Uint8Array")
              ? new TextDecoder().decode(request.body.body).trim()
              : "";

            const { id, tag } = yield* Schema.decodeEffect(RequestEnvelope)(raw).pipe(Effect.orDie);

            const body = `{"_tag":"Exit","requestId":${JSON.stringify(id)},"exit":${exitByTag(tag)}}\n`;

            return HttpClientResponse.fromWeb(
              request,
              new Response(body, {
                status: 200,
                headers: { "content-type": "application/x-ndjson" },
              }),
            );
          }),
        ),
      ),
    ),
  );

const renderLedgerAnswering = (exitByTag: (tag: string) => string) => {
  const router = createMemoryRouter(
    [
      {
        element: <SignedInLayout />,
        children: [{ path: "ewidencja", element: <RevenueLedgerPage /> }],
      },
      { path: "sign-in", element: <p>sign in</p> },
    ],
    { initialEntries: ["/ewidencja?rok=2026"] },
  );

  render(
    <RegistryProvider initialValues={[Atom.initialValue(clientLayer, rpcAnswering(exitByTag))]}>
      <RouterProvider router={router} />
    </RegistryProvider>,
  );

  return router;
};

describe("session expiry", () => {
  it("sends the user to sign in when the API says the session is gone", async () => {
    const router = renderLedgerAnswering(
      () => '{"_tag":"Failure","cause":[{"_tag":"Fail","error":{"_tag":"UnauthorizedError"}}]}',
    );

    expect(await screen.findByText("sign in")).toBeInTheDocument();
    expect(router.state.location.search).toBe("?redirectTo=%2Fewidencja%3Frok%3D2026&expired=1");
  });

  it("leaves other failures to the page", async () => {
    const router = renderLedgerAnswering(
      () =>
        '{"_tag":"Failure","cause":[{"_tag":"Fail","error":{"_tag":"AuthenticationUnavailableError"}}]}',
    );

    expect(await screen.findByText(/Nie udało się połączyć z API/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/ewidencja");
  });

  it("shows the revenue entries the API answers with", async () => {
    const entries = JSON.stringify({
      entries: [
        {
          id: "3f0c5c1e-8a4b-4c3e-9a51-6f1f2d1b7c10",
          entryDate: "2026-02-05",
          revenueDate: "2026-01-31",
          documentNumber: "FV/2026/01/001",
          ksefNumber: null,
          counterpartyCountryCode: null,
          counterpartyTaxId: null,
          amountGrosze: 1_000_000,
          lumpSumRate: "12",
          notes: null,
          foreignCurrency: null,
          createdAt: "2026-02-05T09:00:00.000Z",
        },
      ],
    });

    const summary = JSON.stringify({
      year: 2026,
      profileConfigured: true,
      settlementPeriod: "monthly",
      statutoryYearSupported: true,
      periods: [],
      zusMonths: [],
      zusReconciliation: {
        dueGrosze: 0,
        paidGrosze: 0,
        balanceGrosze: 0,
        underpaidMonths: [],
        overpaidMonths: [],
      },
      healthSettlement: {
        ytdRevenueMinusSocialGrosze: 1_000_000,
        currentBracket: "up_to_60k",
        nextThresholdGrosze: 6_000_000,
        headroomToNextThresholdGrosze: 5_000_000,
        expectedAnnualHealthGrosze: 598_020,
        paidHealthGrosze: 0,
        accruedMonthlyHealthGrosze: 598_020,
        projectedAnnualAdjustmentGrosze: 0,
      },
      totalRevenueGrosze: 1_000_000,
      totalTaxDuePln: 1_200,
      totalSocialPaidGrosze: 0,
      totalHealthPaidGrosze: 0,
      totalLaborFundPaidGrosze: 0,
    });

    renderLedgerAnswering((tag) => {
      if (tag === "listRevenueEntries") return `{"_tag":"Success","value":${entries}}`;

      if (tag === "getTaxYearSummary") return `{"_tag":"Success","value":${summary}}`;

      return '{"_tag":"Success","value":{"profile":null}}';
    });

    expect(await screen.findByText("FV/2026/01/001")).toBeInTheDocument();
  });
});
