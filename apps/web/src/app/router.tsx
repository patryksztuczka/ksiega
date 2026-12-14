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
  CheckEmailPage,
  ConsentPage,
  EmailVerifiedPage,
  ForgotPasswordPage,
  redirectSignedIn,
  requireSession,
  ResetPasswordPage,
  SignInPage,
  SignUpPage,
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
          { path: "sign-up", loader: redirectSignedIn, element: <SignUpPage /> },
          { path: "check-email", element: <CheckEmailPage /> },
          { path: "email-verified", element: <EmailVerifiedPage /> },
          { path: "forgot-password", element: <ForgotPasswordPage /> },
          { path: "reset-password", element: <ResetPasswordPage /> },
          { middleware: [requireSession], element: <SignedInLayout />, children: privateRoutes },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
