import { createBrowserRouter, redirect } from "react-router";
import type { RouteObject } from "react-router";

import {
  DashboardPage,
  JpkExportPage,
  KsefImportPage,
  RevenueLedgerPage,
  TaxesAndZusPage,
  TaxpayerProfilePage,
} from "../features/accounting/index.ts";
import {
  ConsentPage,
  redirectSignedIn,
  requireSession,
  SignInPage,
} from "../features/auth/index.ts";
import {
  InvoiceListPage,
  InvoicePage,
  InvoiceReviewPage,
  NewInvoicePage,
} from "../features/invoices/index.ts";
import { AppLayout } from "./app-layout.tsx";
import { NotFoundPage, RouteError } from "./route-error.tsx";
import { SignedInLayout } from "./signed-in-layout.tsx";

export const privateRoutes: Array<RouteObject> = [
  { path: "pulpit", element: <DashboardPage /> },
  { path: "ewidencja", element: <RevenueLedgerPage /> },
  { path: "podatki", element: <TaxesAndZusPage /> },
  {
    path: "faktury",
    children: [
      { index: true, element: <InvoiceListPage /> },
      { path: "nowa", element: <NewInvoicePage /> },
      { path: "import", element: <KsefImportPage /> },
      { path: ":invoiceId", element: <InvoicePage /> },
      { path: ":invoiceId/sprawdz", element: <InvoiceReviewPage /> },
    ],
  },
  { path: "jpk", element: <JpkExportPage /> },
  { path: "profil", element: <TaxpayerProfilePage /> },
  {
    path: "oauth/consent",
    element: <ConsentPage />,
  },
];

export const routes: Array<RouteObject> = [
  {
    element: <AppLayout />,
    hydrateFallbackElement: <div className="min-h-svh" />,
    errorElement: <RouteError />,
    children: [
      {
        children: [
          { index: true, loader: () => redirect("/pulpit") },
          { path: "sign-in", loader: redirectSignedIn, element: <SignInPage /> },
          { middleware: [requireSession], element: <SignedInLayout />, children: privateRoutes },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
