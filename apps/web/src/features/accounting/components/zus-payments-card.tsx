import { useAtom } from "@effect/atom-react";
import { removeZusPayment } from "@ksiega/client-runtime/accounting";
import type { TaxYear, ZusPayment } from "@ksiega/domain/accounting/zus-payment";
import { Button } from "@ksiega/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@ksiega/ui/components/card";
import { ConfirmDialog } from "@ksiega/ui/components/confirm-dialog";
import { Skeleton } from "@ksiega/ui/components/skeleton";
import { Table, TableCell, TableHead, TableHeader, TableRow } from "@ksiega/ui/components/table";
import { BanknoteIcon, PlusIcon, Trash2Icon } from "lucide-react";

import { EmptyState } from "../../../shared/feedback/empty-state.tsx";
import { formatDatePl, formatPlnGrosze, monthNamePl } from "./accounting-format.ts";
import { IconBubble } from "./stat-card.tsx";

const ZusPaymentRow = ({ payment }: { readonly payment: ZusPayment }) => {
  const [removed, remove] = useAtom(removeZusPayment(payment.id), { mode: "promiseExit" });
  const period = `${monthNamePl(payment.contributionMonth)} ${String(payment.contributionYear)}`;

  return (
    <TableRow>
      <TableCell className="figure align-middle whitespace-nowrap">
        {formatDatePl(payment.paymentDate)}
      </TableCell>
      <TableCell className="align-middle font-medium whitespace-nowrap">{period}</TableCell>
      <TableCell numeric className="align-middle">
        {formatPlnGrosze(payment.socialGrosze)}
      </TableCell>
      <TableCell numeric className="align-middle">
        {formatPlnGrosze(payment.healthGrosze)}
      </TableCell>
      <TableCell numeric className="align-middle text-muted-foreground">
        {formatPlnGrosze(payment.laborFundGrosze)}
      </TableCell>
      <TableCell className="max-w-64 align-middle text-[13px] text-muted-foreground">
        {payment.notes ?? "—"}
      </TableCell>
      <TableCell className="py-2 text-right align-middle">
        <ConfirmDialog
          trigger={
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground hover:text-destructive"
              disabled={removed.waiting}
              aria-label={`Usuń wpłatę za ${period.toLowerCase()}`}
            >
              <Trash2Icon aria-hidden="true" />
            </Button>
          }
          title="Usunąć wpłatę ZUS?"
          description={`Wpłata z ${formatDatePl(payment.paymentDate)} za ${period.toLowerCase()} przestanie zmniejszać podstawę ryczałtu i saldo składek. Tej operacji nie można cofnąć.`}
          confirmLabel="Usuń wpłatę"
          cancelLabel="Anuluj"
          onConfirm={() => void remove()}
        />
      </TableCell>
    </TableRow>
  );
};

interface ZusPaymentsCardProps {
  readonly year: TaxYear;
  readonly payments: ReadonlyArray<ZusPayment> | undefined;
  readonly onRecordPayment: () => void;
}

export const ZusPaymentsCard = ({ year, payments, onRecordPayment }: ZusPaymentsCardProps) => (
  <Card>
    <CardHeader className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      <div className="flex min-w-0 flex-1 basis-80 items-start gap-3">
        <IconBubble icon={BanknoteIcon} />
        <div className="grid gap-1.5">
          <CardTitle>Zaksięgowane wpłaty ZUS ({year})</CardTitle>
          <CardDescription>
            Tylko faktycznie zapłacone składki społeczne i 50% zdrowotnej zmniejszają podstawę
            ryczałtu w miesiącu lub kwartale zapłaty.
          </CardDescription>
        </div>
      </div>
      <Button onClick={onRecordPayment}>
        <PlusIcon aria-hidden="true" />
        Zaksięguj wpłatę
      </Button>
    </CardHeader>
    <CardContent className="px-0">
      {payments === undefined ? (
        <div className="grid gap-3 px-6" aria-hidden="true">
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
        </div>
      ) : payments.length === 0 ? (
        <EmptyState
          icon={BanknoteIcon}
          title={`Brak zaksięgowanych wpłat ZUS za ${String(year)} rok`}
        >
          Zapisz każdy przelew do ZUS, a aplikacja odliczy go od ryczałtu i porówna z należnymi
          składkami.
        </EmptyState>
      ) : (
        <Table>
          <TableHead>
            <tr>
              <TableHeader>Data zapłaty</TableHeader>
              <TableHeader>Za okres</TableHeader>
              <TableHeader numeric>Społeczne</TableHeader>
              <TableHeader numeric>Zdrowotna</TableHeader>
              <TableHeader numeric>Fundusz Pracy</TableHeader>
              <TableHeader>Uwagi</TableHeader>
              <TableHeader>
                <span className="sr-only">Akcje</span>
              </TableHeader>
            </tr>
          </TableHead>
          <tbody>
            {payments.map((payment) => (
              <ZusPaymentRow key={payment.id} payment={payment} />
            ))}
          </tbody>
        </Table>
      )}
    </CardContent>
  </Card>
);
