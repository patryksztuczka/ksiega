import { useAtomMount } from "@effect/atom-react";
import {
  ksefConnection,
  revenueEntries,
  taxpayerProfile,
  taxYearSummary,
  zusPayments,
  zusPeriods,
} from "@ksiega/client-runtime/accounting";

import { useSelectedTaxYear } from "./selected-tax-year.ts";

export const useAccountingPrefetch = () => {
  const { year } = useSelectedTaxYear();

  useAtomMount(taxpayerProfile);
  useAtomMount(zusPeriods);
  useAtomMount(ksefConnection);
  useAtomMount(revenueEntries(year));
  useAtomMount(taxYearSummary(year));
  useAtomMount(zusPayments(year));
};
