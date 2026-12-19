import type { TaxYear } from "@ksiega/domain/accounting/zus-payment";
import { useSearchParams } from "react-router";

import { DEFAULT_TAX_YEAR, SELECTABLE_YEARS } from "../components/accounting-format.ts";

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
