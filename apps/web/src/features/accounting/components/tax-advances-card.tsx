import type { IsoDate } from "@ksiega/domain/accounting/money";
import type { TaxYearSummary } from "@ksiega/domain/accounting/tax-summary";
import { Badge } from "@ksiega/ui/components/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@ksiega/ui/components/card";
import { Table, TableCell, TableHead, TableHeader, TableRow } from "@ksiega/ui/components/table";
import { ReceiptTextIcon } from "lucide-react";

import {
  formatDatePl,
  formatLumpSumRate,
  formatPlnGrosze,
  formatWholePln,
} from "./accounting-format.ts";
import { IconBubble } from "./stat-card.tsx";

interface TaxAdvancesCardProps {
  readonly summary: TaxYearSummary;
  readonly today: IsoDate;
}

export const TaxAdvancesCard = ({ summary, today }: TaxAdvancesCardProps) => {
  const nextPeriod = summary.periods.find((period) => period.dueDate >= today);

  return (
    <Card>
      <CardHeader className="flex items-start gap-3">
        <IconBubble icon={ReceiptTextIcon} />
        <div className="grid gap-1.5">
          <CardTitle>Zaliczki na ryczałt — {summary.year}</CardTitle>
          <CardDescription>
            Proporcjonalne odliczenie zapłaconych składek społecznych (art. 11 ust. 3) oraz 50%
            zapłaconej składki zdrowotnej. Fundusz Pracy nie podlega odliczeniu.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHead>
            <tr>
              <TableHeader>Okres</TableHeader>
              <TableHeader>Termin</TableHeader>
              <TableHeader numeric>Przychód</TableHeader>
              <TableHeader numeric>Społeczne zapł.</TableHeader>
              <TableHeader numeric>50% zdrowotnej</TableHeader>
              <TableHeader>Rozbicie wg stawek</TableHeader>
              <TableHeader numeric>Ryczałt do zapłaty</TableHeader>
            </tr>
          </TableHead>
          <tbody>
            {summary.periods.map((period) => (
              <TableRow key={period.periodNumber}>
                <TableCell className="whitespace-nowrap">
                  <span className="figure font-medium">{period.label}</span>
                  {period === nextPeriod ? (
                    <Badge tone="brand" className="ml-2">
                      najbliższa
                    </Badge>
                  ) : undefined}
                </TableCell>
                <TableCell className="figure whitespace-nowrap text-muted-foreground">
                  {formatDatePl(period.dueDate)}
                </TableCell>
                <TableCell numeric>{formatPlnGrosze(period.totalRevenueGrosze)}</TableCell>
                <TableCell numeric>{formatPlnGrosze(period.socialPaidGrosze)}</TableCell>
                <TableCell numeric>{formatPlnGrosze(period.healthDeductibleGrosze)}</TableCell>
                <TableCell className="figure text-[13px] whitespace-nowrap">
                  {period.byRate.length === 0 ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    <div className="grid gap-1">
                      {period.byRate.map((rateItem) => (
                        <div key={rateItem.rate} className="flex items-center gap-2">
                          <Badge>{formatLumpSumRate(rateItem.rate)}</Badge>
                          <span className="text-muted-foreground">
                            podstawa {formatWholePln(rateItem.taxBasePln)} →
                          </span>
                          <strong className="font-semibold">
                            {formatWholePln(rateItem.taxDuePln)}
                          </strong>
                        </div>
                      ))}
                    </div>
                  )}
                  {period.unusedDeductionCarryGrosze > 0 ? (
                    <div className="mt-1 text-xs text-muted-foreground">
                      Przeniesienie odliczeń: {formatPlnGrosze(period.unusedDeductionCarryGrosze)}
                    </div>
                  ) : undefined}
                </TableCell>
                <TableCell numeric className="text-[15px] font-semibold">
                  {formatWholePln(period.totalTaxDuePln)}
                </TableCell>
              </TableRow>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t font-semibold">
              <TableCell colSpan={2} className="text-[13px] font-normal text-muted-foreground">
                Razem {summary.year}:
              </TableCell>
              <TableCell numeric>{formatPlnGrosze(summary.totalRevenueGrosze)}</TableCell>
              <TableCell numeric>{formatPlnGrosze(summary.totalSocialPaidGrosze)}</TableCell>
              <TableCell numeric>
                {formatPlnGrosze(Math.round(summary.totalHealthPaidGrosze / 2))}
              </TableCell>
              <TableCell />
              <TableCell numeric className="text-base">
                {formatWholePln(summary.totalTaxDuePln)}
              </TableCell>
            </tr>
          </tfoot>
        </Table>
      </CardContent>
    </Card>
  );
};
