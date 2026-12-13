import { RegistryProvider } from "@effect/atom-react";
import { ApiOrigin } from "@ksiega/client-runtime/api-origin";
import { clientLayer } from "@ksiega/client-runtime/atom-runtime";
import {
  McpClientDirectoryLayer,
  SignInMethodsRpcClientLayer,
} from "@ksiega/client-runtime/identity";
import { TodosRpcClientLayer } from "@ksiega/client-runtime/todos";
import { render, screen } from "@testing-library/react";
import { Effect, Layer, Predicate, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { Atom } from "effect/reactivity";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vite-plus/test";

import { TodosPage } from "../features/todos/index.ts";
import { SignedInLayout } from "./signed-in-layout.tsx";

const RequestIdEnvelope = Schema.fromJsonString(
  Schema.Struct({ id: Schema.Union([Schema.String, Schema.Finite]) }),
);

const rpcAnswering = (exitJson: string) =>
  Layer.mergeAll(TodosRpcClientLayer, SignInMethodsRpcClientLayer, McpClientDirectoryLayer).pipe(
    Layer.provide(ApiOrigin.layer("http://api.test")),
    Layer.provide(
      Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request) =>
          Effect.gen(function* () {
            const raw = Predicate.isTagged(request.body, "Uint8Array")
              ? new TextDecoder().decode(request.body.body).trim()
              : "";

            const { id } = yield* Schema.decodeEffect(RequestIdEnvelope)(raw).pipe(Effect.orDie);

            const body = `{"_tag":"Exit","requestId":${JSON.stringify(id)},"exit":${exitJson}}\n`;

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

const renderTodosAnswering = (exitJson: string) => {
  const router = createMemoryRouter(
    [
      { element: <SignedInLayout />, children: [{ path: "todos", element: <TodosPage /> }] },
      { path: "sign-in", element: <p>sign in</p> },
    ],
    { initialEntries: ["/todos?x=1"] },
  );

  render(
    <RegistryProvider initialValues={[Atom.initialValue(clientLayer, rpcAnswering(exitJson))]}>
      <RouterProvider router={router} />
    </RegistryProvider>,
  );

  return router;
};

describe("session expiry", () => {
  it("sends the user to sign in when the API says the session is gone", async () => {
    const router = renderTodosAnswering(
      '{"_tag":"Failure","cause":[{"_tag":"Fail","error":{"_tag":"UnauthorizedError"}}]}',
    );

    expect(await screen.findByText("sign in")).toBeInTheDocument();
    expect(router.state.location.search).toBe("?redirectTo=%2Ftodos%3Fx%3D1&expired=1");
  });

  it("leaves other failures to the page", async () => {
    const router = renderTodosAnswering(
      '{"_tag":"Failure","cause":[{"_tag":"Fail","error":{"_tag":"AuthenticationUnavailableError"}}]}',
    );

    expect(await screen.findByText(/Could not reach the API/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/todos");
  });

  it("shows the todos the API answers with", async () => {
    const todos = JSON.stringify({
      todos: [
        {
          id: "3f0c5c1e-8a4b-4c3e-9a51-6f1f2d1b7c10",
          title: "Write the starter",
          completed: false,
          createdAt: "2026-10-30T09:00:00.000Z",
        },
      ],
    });

    renderTodosAnswering(`{"_tag":"Success","value":${todos}}`);

    expect(await screen.findByText("Write the starter")).toBeInTheDocument();
  });
});
