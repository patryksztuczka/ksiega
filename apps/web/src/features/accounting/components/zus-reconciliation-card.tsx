import type { ExpectedZusMonth, ZusReconciliation } from "@ksiega/domain/accounting/tax-summary";
import type { TaxYear } from "@ksiega/domain/accounting/zus-payment";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@ksiega/ui/components/card";
import { CircleCheckIcon, ScaleIcon } from "lucide-react";

import {
  balanceTone,
  formatPlnGrosze,
  formatSignedPlnGrosze,
  monthBalanceGrosze,
  monthNamePl,
} from "./accounting-format.ts";
import { LabelledFigure } from "./labelled-figure.tsx";
import { IconBubble } from "./stat-card.tsx";

interface ZusReconciliationCardProps {
  readonly year: TaxYear;
  readonly reconciliation: ZusReconciliation;
  readonly months: ReadonlyArray<ExpectedZusMonth>;
}

export const ZusReconciliationCard = ({
  year,
  reconciliation,
  months,
}: ZusReconciliationCardProps) => {
  const balanceOf = (month: number): number => {
    const found = months.find((item) => item.month === month);

    return found === undefined ? 0 : monthBalanceGrosze(found);
  };

  return (
    <Card>
      <CardHeader className="flex items-start gap-3">
        <IconBubble icon={ScaleIcon} />
        <div className="grid gap-1.5">
          <CardTitle>Rozliczenie składek ZUS — {year}</CardTitle>
          <CardDescription>
            Należne składki z tytułów ubezpieczenia porównane z wpłatami zaksięgowanymi za miesiące{" "}
            {year} r. Ujemne saldo oznacza niedopłatę.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="grid gap-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <LabelledFigure label="Należne" value={formatPlnGrosze(reconciliation.dueGrosze)} />
          <LabelledFigure
            label={`Zapłacone za ${String(year)} r.`}
            value={formatPlnGrosze(reconciliation.paidGrosze)}
          />
          <LabelledFigure
            label="Saldo"
            value={formatSignedPlnGrosze(reconciliation.balanceGrosze)}
            className={balanceTone(reconciliation.balanceGrosze)}
          />
        </div>

        {reconciliation.underpaidMonths.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CircleCheckIcon aria-hidden="true" className="size-4 text-success" />
            Brak miesięcy z niedopłatą.
          </p>
        ) : (
          <div className="grid gap-2 rounded-2xl bg-destructive-soft p-4">
            <div className="text-sm font-semibold">Niedopłata — do korekty DRA / dopłaty</div>
            <ul className="grid gap-x-12 gap-y-1.5 text-sm sm:grid-cols-2">
              {reconciliation.underpaidMonths.map((month) => (
                <li key={month} className="flex justify-between gap-3">
                  <span>{monthNamePl(month)}</span>
                  <span className="figure font-medium text-destructive">
                    {formatSignedPlnGrosze(balanceOf(month))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {reconciliation.overpaidMonths.length === 0 ? undefined : (
          <p className="text-sm text-muted-foreground">
            Nadpłata w miesiącach:{" "}
            {reconciliation.overpaidMonths.map((month) => monthNamePl(month)).join(", ")}.
          </p>
        )}
      </CardContent>
    </Card>
  );
};
