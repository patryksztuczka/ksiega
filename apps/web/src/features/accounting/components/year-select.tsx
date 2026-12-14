import { Select } from "@ksiega/ui/components/select";
import { CalendarDaysIcon } from "lucide-react";

import { useSelectedTaxYear } from "../api/selected-tax-year.ts";
import { SELECTABLE_YEARS } from "./accounting-format.ts";

const YEAR_OPTIONS = SELECTABLE_YEARS.map((option) => ({
  value: String(option),
  label: `Rok ${String(option)}`,
}));

export const YearSelect = () => {
  const { year, setYear } = useSelectedTaxYear();

  return (
    <Select
      aria-label="Rok podatkowy"
      value={String(year)}
      options={YEAR_OPTIONS}
      onValueChange={(value) => {
        const chosen = SELECTABLE_YEARS.find((candidate) => candidate === Number(value));

        if (chosen !== undefined) setYear(chosen);
      }}
      leading={<CalendarDaysIcon aria-hidden="true" className="size-4 shrink-0" />}
      className="h-11 w-auto gap-2.5 rounded-full border-transparent px-4 font-semibold shadow-card"
    />
  );
};
