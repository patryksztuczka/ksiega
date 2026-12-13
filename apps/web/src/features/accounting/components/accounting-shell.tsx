import { TaxYear } from "@ksiega/domain/accounting/zus-payment";
import { NavLink, Outlet, useSearchParams } from "react-router";

import { m } from "../../../paraglide/messages.js";
import { DEFAULT_TAX_YEAR, SELECTABLE_YEARS } from "./accounting-format.ts";

export interface SelectedTaxYear {
  readonly year: TaxYear;
  readonly setYear: (next: TaxYear) => void;
}

export const useSelectedTaxYear = (): SelectedTaxYear => {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = Number(searchParams.get("rok"));
  const matched = SELECTABLE_YEARS.find((candidate) => candidate === raw) ?? DEFAULT_TAX_YEAR;

  const setYear = (next: TaxYear) => {
    const updated = new URLSearchParams(searchParams);

    updated.set("rok", String(next));
    setSearchParams(updated, { replace: true });
  };

  return { year: matched, setYear };
};

const NAV_ITEMS = [
  { to: "/ewidencja", label: () => m.nav_ledger() },
  { to: "/podatki", label: () => m.nav_taxes() },
  { to: "/ksef", label: () => m.nav_ksef() },
  { to: "/jpk", label: () => m.nav_jpk() },
  { to: "/profil", label: () => m.nav_profile() },
] as const;

export const AccountingShell = () => {
  const { year, setYear } = useSelectedTaxYear();
  const yearQuery = `?rok=${String(year)}`;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 print:hidden">
        <nav className="flex flex-wrap items-center gap-1.5" aria-label="Sekcje księgowości">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={`${item.to}${yearQuery}`}
              className={({ isActive }) =>
                `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`
              }
            >
              {item.label()}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-2 text-sm">
          <label htmlFor="tax-year-select" className="text-muted-foreground">
            Rok podatkowy
          </label>
          <select
            id="tax-year-select"
            value={year}
            onChange={(event) => {
              const chosen = SELECTABLE_YEARS.find(
                (candidate) => candidate === Number(event.target.value),
              );

              if (chosen !== undefined) setYear(chosen);
            }}
            className="h-8 rounded-md border bg-background px-2 font-mono text-sm font-medium"
          >
            {SELECTABLE_YEARS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
      </div>
      <Outlet />
    </div>
  );
};
