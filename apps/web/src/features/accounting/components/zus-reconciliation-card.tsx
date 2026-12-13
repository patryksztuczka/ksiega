import type { ExpectedZusMonth, ZusReconciliation } from "@ksiega/domain/accounting/tax-summary";
import type { TaxYear } from "@ksiega/domain/accounting/zus-payment";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@ksiega/ui/components/card";

import {
  balanceTone,
  formatPlnGrosze,
  formatSignedPlnGrosze,
  monthBalanceGrosze,
  monthNamePl,
} from "./accounting-format.ts";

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
      <CardHeader>
        <CardTitle>Rozliczenie składek ZUS — {year}</CardTitle>
        <CardDescription>
          Należne składki z okresów ZUS porównane z wpłatami zaksięgowanymi za miesiące {year} r.
          Ujemne saldo oznacza niedopłatę.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <div className="text-xs text-muted-foreground">Należne</div>
            <div className="font-mono text-lg font-semibold tabular-nums">
              {formatPlnGrosze(reconciliation.dueGrosze)}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Zapłacone za {year} r.</div>
            <div className="font-mono text-lg font-semibold tabular-nums">
              {formatPlnGrosze(reconciliation.paidGrosze)}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Saldo</div>
            <div
              className={`font-mono text-lg font-semibold tabular-nums ${balanceTone(reconciliation.balanceGrosze)}`}
            >
              {formatSignedPlnGrosze(reconciliation.balanceGrosze)}
            </div>
          </div>
        </div>

        {reconciliation.underpaidMonths.length === 0 ? (
          <p className="text-sm text-muted-foreground">Brak miesięcy z niedopłatą.</p>
        ) : (
          <div className="grid gap-1.5">
            <div className="text-sm font-medium">Niedopłata — do korekty DRA / dopłaty</div>
            <ul className="grid gap-1 text-sm">
              {reconciliation.underpaidMonths.map((month) => (
                <li key={month} className="flex justify-between gap-3">
                  <span>{monthNamePl(month)}</span>
                  <span className="font-mono tabular-nums text-destructive">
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
