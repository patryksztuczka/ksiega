import type { VatTreatment } from "@ksiega/domain/accounting/invoice";
import type { VatExemptionBasis } from "@ksiega/domain/accounting/taxpayer-profile";
import { RadioCards } from "@ksiega/ui/components/radio-cards";
import { ShieldCheckIcon } from "lucide-react";
import { useState } from "react";

import {
  INVOICE_FIELD_IDS,
  VAT_TREATMENT_OPTIONS,
  vatTreatmentBasis,
  vatTreatmentTitle,
} from "./invoice-format.ts";

interface VatLineProps {
  readonly treatment: VatTreatment;
  readonly followsBuyer: boolean;
  readonly exemptionBasis: VatExemptionBasis;
  readonly onChoose: (treatment: VatTreatment) => void;
}

const sourceOf = (treatment: VatTreatment, followsBuyer: boolean): string => {
  if (!followsBuyer) return "wybrane przez Ciebie";

  return treatment === "exempt" ? "ustawione w profilu" : "wynika z danych nabywcy";
};

export const VatLine = ({ treatment, followsBuyer, exemptionBasis, onChoose }: VatLineProps) => {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-[18px] bg-foreground/[0.06]">
      <div className="flex items-center gap-3 px-4 py-3.5 sm:px-[18px]">
        <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[10px] bg-card">
          <ShieldCheckIcon aria-hidden="true" className="size-[17px]" />
        </span>
        <p className="grid min-w-0 flex-1 gap-0.5 text-[13.5px]">
          <span className="text-sm font-semibold text-pretty">{vatTreatmentTitle(treatment)}</span>
          <span className="text-pretty text-muted-foreground">
            {vatTreatmentBasis(treatment, exemptionBasis)} · {sourceOf(treatment, followsBuyer)}
          </span>
        </p>
        <button
          type="button"
          id={INVOICE_FIELD_IDS.vat}
          aria-expanded={open}
          aria-controls="inv-vat-choices"
          className="shrink-0 cursor-pointer rounded-full px-1 text-[13.5px] font-semibold underline decoration-foreground/25 underline-offset-[3px] outline-none hover:decoration-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40"
          onClick={() => setOpen(!open)}
        >
          {open ? "Gotowe" : "Zmień"}
        </button>
      </div>
      {open ? (
        <div id="inv-vat-choices" className="grid gap-3 px-4 pb-4 sm:px-[18px]">
          <RadioCards
            aria-label="Jak rozliczasz VAT na tej fakturze"
            value={treatment}
            options={VAT_TREATMENT_OPTIONS}
            onValueChange={onChoose}
          />
          <p className="text-[13px] leading-relaxed text-pretty text-muted-foreground">
            Dopóki nie wybierzesz sam, rozliczenie VAT dopasowuje się do nabywcy. Sprzedaż za
            granicę potwierdź z księgową lub księgowym, bo zależy od tego, co i komu sprzedajesz.
          </p>
        </div>
      ) : undefined}
    </div>
  );
};
