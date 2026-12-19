import type { IsoDate } from "@ksiega/domain/accounting/money";
import type { ExpectedZusMonth, TaxYearSummary } from "@ksiega/domain/accounting/tax-summary";
import { Badge } from "@ksiega/ui/components/badge";
import { Button } from "@ksiega/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@ksiega/ui/components/card";
import { Table, TableCell, TableHead, TableHeader, TableRow } from "@ksiega/ui/components/table";
import { ShieldCheckIcon } from "lucide-react";

import {
  balanceTone,
  formatDatePl,
  formatPlnGrosze,
  formatSignedPlnGrosze,
  monthBalanceGrosze,
  monthNamePl,
  zusRegimeLabel,
} from "./accounting-format.ts";
import { zusMonthStatus } from "./obligations.ts";
import type { ZusMonthStatus } from "./obligations.ts";
import { IconBubble } from "./stat-card.tsx";

const STATUS_BADGES = {
  paid: { tone: "success", label: "Opłacono" },
  due: { tone: "brand", label: "Do zapłaty" },
  overdue: { tone: "danger", label: "Po terminie" },
  outside: { tone: "neutral", label: "Bez tytułu ubezpieczenia" },
} as const satisfies Record<ZusMonthStatus, { readonly tone: string; readonly label: string }>;

interface ZusDuesCardProps {
  readonly summary: TaxYearSummary;
  readonly today: IsoDate;
  readonly onRecordPayment: (month: ExpectedZusMonth) => void;
}

export const ZusDuesCard = ({ summary, today, onRecordPayment }: ZusDuesCardProps) => (
  <Card>
    <CardHeader className="flex items-start gap-3">
      <IconBubble icon={ShieldCheckIcon} />
      <div className="grid gap-1.5">
        <CardTitle>Składki ZUS — należne miesięcznie ({summary.year})</CardTitle>
        <CardDescription>
          Składki wynikają z tytułu ubezpieczenia obowiązującego w danym miesiącu. Saldo to wpłaty
          minus należność. Kliknij „Zaksięguj wpłatę”, aby zapisać faktyczną wpłatę ZUS i uwzględnić
          ją w odliczeniach ryczałtu.
        </CardDescription>
      </div>
    </CardHeader>
    <CardContent className="px-0">
      <Table>
        <TableHead>
          <tr>
            <TableHeader>Miesiąc</TableHeader>
            <TableHeader>Termin</TableHeader>
            <TableHeader>Tytuł ubezpieczenia</TableHeader>
            <TableHeader numeric>Społeczne</TableHeader>
            <TableHeader numeric>Fundusz Pracy</TableHeader>
            <TableHeader numeric>Zdrowotna</TableHeader>
            <TableHeader numeric>Razem ZUS</TableHeader>
            <TableHeader numeric>Saldo</TableHeader>
            <TableHeader>Status</TableHeader>
            <TableHeader>
              <span className="sr-only">Akcja</span>
            </TableHeader>
          </tr>
        </TableHead>
        <tbody>
          {summary.zusMonths.map((item) => {
            const status = zusMonthStatus(item, today);
            const balance = monthBalanceGrosze(item);

            return (
              <TableRow key={item.month}>
                <TableCell className="align-middle font-medium">
                  {monthNamePl(item.month)}
                </TableCell>
                <TableCell className="figure align-middle whitespace-nowrap text-muted-foreground">
                  {formatDatePl(item.dueDate)}
                </TableCell>
                <TableCell className="align-middle text-[13px] whitespace-nowrap">
                  {item.regimes.length === 0 ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    item.regimes.map(zusRegimeLabel).join(", ")
                  )}
                </TableCell>
                <TableCell numeric className="align-middle">
                  {formatPlnGrosze(item.socialTotalGrosze)}
                </TableCell>
                <TableCell numeric className="align-middle text-muted-foreground">
                  {formatPlnGrosze(item.laborFundGrosze)}
                </TableCell>
                <TableCell numeric className="align-middle">
                  {formatPlnGrosze(item.healthGrosze)}
                </TableCell>
                <TableCell numeric className="align-middle font-semibold">
                  {formatPlnGrosze(item.totalDueGrosze)}
                </TableCell>
                <TableCell numeric className={`align-middle ${balanceTone(balance)}`}>
                  {formatSignedPlnGrosze(balance)}
                </TableCell>
                <TableCell className="align-middle">
                  <Badge tone={STATUS_BADGES[status].tone}>{STATUS_BADGES[status].label}</Badge>
                </TableCell>
                <TableCell className="py-2 text-right align-middle">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={item.regimes.length === 0}
                    aria-label={`Zaksięguj wpłatę za ${monthNamePl(item.month).toLowerCase()}`}
                    onClick={() => onRecordPayment(item)}
                  >
                    Zaksięguj wpłatę
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </tbody>
      </Table>
    </CardContent>
  </Card>
);
