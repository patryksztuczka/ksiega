import { Select } from "@ksiega/ui/components/select";
import { CalendarDaysIcon } from "lucide-react";

import { useSelectedTaxYear } from "../api/selected-tax-year.ts";
import { SELECTABLE_YEARS } from "./accounting-format.ts";

export const YearSelect = () => {
  const { year, setYear } = useSelectedTaxYear();

  return (
    <div className="relative">
      <CalendarDaysIcon
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-4 z-10 size-4 -translate-y-1/2"
      />
      <Select
        aria-label="Rok podatkowy"
        value={year}
        onChange={(event) => {
          const chosen = SELECTABLE_YEARS.find(
            (candidate) => candidate === Number(event.target.value),
          );

          if (chosen !== undefined) setYear(chosen);
        }}
        className="h-11 w-auto rounded-full border-transparent pr-10 pl-10 font-semibold shadow-card"
      >
        {SELECTABLE_YEARS.map((option) => (
          <option key={option} value={option}>
            Rok {option}
          </option>
        ))}
      </Select>
    </div>
  );
};
