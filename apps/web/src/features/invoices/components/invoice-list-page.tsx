import { useAtom, useAtomRefresh, useAtomSet } from "@effect/atom-react";
import {
  checkInvoice,
  invoices,
  removeInvoiceDraft,
  taxpayerProfile,
} from "@ksiega/client-runtime/accounting";
import { Invoice, invoiceHeadline } from "@ksiega/domain/accounting/invoice";
import type { InvoiceDraft } from "@ksiega/domain/accounting/invoice";
import { Badge } from "@ksiega/ui/components/badge";
import { Button } from "@ksiega/ui/components/button";
import { ConfirmDialog } from "@ksiega/ui/components/confirm-dialog";
import { Skeleton } from "@ksiega/ui/components/skeleton";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { ChevronRightIcon, PlusIcon, ReceiptTextIcon, Trash2Icon } from "lucide-react";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router";

import { useCachedAtomValue } from "../../../shared/data/use-cached-atom-value.ts";
import { EmptyState } from "../../../shared/feedback/empty-state.tsx";
import { Notice } from "../../../shared/feedback/notice.tsx";
import {
  AccountingPage,
  FailureNotice,
  formatDatePl,
  useSelectedTaxYear,
} from "../../accounting/index.ts";
import {
  failureMessage,
  formatChangedAt,
  formatMinor,
  isTestEnvironment,
  sentStatus,
} from "./invoice-format.ts";
import type { SentInvoice } from "./invoice-format.ts";

const ROW_LINK =
  "group flex min-w-0 flex-1 flex-wrap items-center gap-x-6 gap-y-1.5 rounded-2xl py-4 pr-2 pl-5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 sm:pl-6";

const amountOf = (totalMinor: number | null, currency: string): string =>
  totalMinor === null ? "Bez kwoty" : formatMinor(totalMinor, currency);

const ListSection = ({
  title,
  count,
  children,
}: {
  readonly title: string;
  readonly count: number;
  readonly children: ReactNode;
}) => (
  <section className="grid gap-3">
    <h3 className="flex items-center gap-2.5 px-1 text-lg leading-tight font-semibold tracking-tight">
      {title}
      <Badge>{count}</Badge>
    </h3>
    <ul className="divide-y divide-border/70 rounded-3xl bg-card shadow-card">{children}</ul>
  </section>
);

const DraftRow = ({
  draft,
  yearQuery,
}: {
  readonly draft: InvoiceDraft;
  readonly yearQuery: string;
}) => {
  const [removed, remove] = useAtom(removeInvoiceDraft(draft.id), { mode: "promiseExit" });
  const { number, buyerName, totalMinor, currency } = invoiceHeadline(draft);
  const name = number ?? "bez numeru";

  return (
    <li className="flex items-center gap-1 pr-3 sm:pr-4">
      <Link to={`/faktury/${draft.id}${yearQuery}`} className={ROW_LINK}>
        <span className="grid min-w-0 flex-1 basis-56 gap-1">
          <span className="truncate text-[15px] font-semibold group-hover:underline">
            {number ?? "Bez numeru"}
          </span>
          <span className="text-sm text-muted-foreground">
            {buyerName ?? "Nabywca nie wybrany"} · zmieniona {formatChangedAt(draft.updatedAt)}
          </span>
          {draft.rejection === null ? undefined : (
            <span className="text-sm text-pretty text-destructive">{draft.rejection.reason}</span>
          )}
        </span>
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {draft.rejection === null ? undefined : <Badge tone="danger">KSeF nie przyjął</Badge>}
          <span className="figure text-[15px] font-semibold whitespace-nowrap">
            {amountOf(totalMinor, currency)}
          </span>
        </span>
      </Link>
      <ConfirmDialog
        trigger={
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground hover:text-destructive"
            disabled={removed.waiting}
            aria-label={`Usuń wersję roboczą ${name}`}
          >
            <Trash2Icon aria-hidden="true" />
          </Button>
        }
        title="Usunąć wersję roboczą?"
        description={`Wersja robocza ${name} zniknie na dobre. Wysłanych faktur to nie dotyczy.`}
        confirmLabel="Usuń wersję roboczą"
        cancelLabel="Zostaw"
        onConfirm={() => void remove()}
      />
    </li>
  );
};

const SentRow = ({
  invoice,
  yearQuery,
}: {
  readonly invoice: SentInvoice;
  readonly yearQuery: string;
}) => {
  const { number, buyerName, issueDate, totalMinor, currency } = invoiceHeadline(invoice);
  const status = sentStatus(invoice);
  const check = useAtomSet(checkInvoice(invoice.id));
  const checkedAtOpening = useRef(Invoice.guards.Accepted(invoice));

  useEffect(() => {
    if (checkedAtOpening.current) return;

    checkedAtOpening.current = true;
    check();
  }, [check]);

  return (
    <li className="flex items-center pr-3 sm:pr-4">
      <Link to={`/faktury/${invoice.id}${yearQuery}`} className={ROW_LINK}>
        <span className="grid min-w-0 flex-1 basis-56 gap-1">
          <span className="truncate text-[15px] font-semibold group-hover:underline">{number}</span>
          <span className="text-sm text-muted-foreground">
            {buyerName}
            {issueDate === null ? undefined : ` · wystawiona ${formatDatePl(issueDate)}`}
          </span>
          {Invoice.guards.Accepted(invoice) ? (
            <span className="font-mono text-xs break-all text-muted-foreground">
              KSeF: {invoice.ksefNumber}
            </span>
          ) : invoice.lastFailure === null ? undefined : (
            <span className="text-sm text-pretty text-warning">
              Ostatnia próba się nie powiodła. Szczegóły są w fakturze.
            </span>
          )}
        </span>
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="flex items-center gap-1.5">
            <Badge tone={status.tone}>{status.label}</Badge>
            {isTestEnvironment(invoice.ksefEnvironment) ? (
              <Badge tone="warning">Test</Badge>
            ) : undefined}
          </span>
          <span className="figure text-[15px] font-semibold whitespace-nowrap">
            {amountOf(totalMinor, currency)}
          </span>
        </span>
        <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
};

const ListSkeleton = () => (
  <div className="grid gap-3" aria-hidden="true">
    <Skeleton className="h-7 w-40 bg-card" />
    <Skeleton className="h-40 rounded-3xl bg-card" />
  </div>
);

export const InvoiceListPage = () => {
  const { year } = useSelectedTaxYear();
  const yearQuery = `?rok=${String(year)}`;
  const listAtom = invoices(year);
  const listResult = useCachedAtomValue(listAtom);
  const profileResult = useCachedAtomValue(taxpayerProfile);
  const refresh = useAtomRefresh(listAtom);

  const list = Option.getOrUndefined(AsyncResult.value(listResult));
  const profile = Option.getOrUndefined(AsyncResult.value(profileResult));
  const drafts = (list ?? []).filter(Invoice.guards.Draft);
  const sent = (list ?? []).flatMap((invoice) => (Invoice.guards.Draft(invoice) ? [] : [invoice]));

  const blocker =
    profile === null
      ? "Zanim wystawisz fakturę, uzupełnij profil: dane podatnika, adres działalności i rachunek bankowy. Trafiają na fakturę jako dane sprzedawcy."
      : profile?.isVatPayer === true
        ? "W profilu jesteś czynnym podatnikiem VAT. Faktur ze stawkami VAT jeszcze tu nie wystawisz, więc nowa faktura nie dałaby się wysłać."
        : undefined;

  const issueAction =
    blocker === undefined ? (
      <Button asChild>
        <Link to={`/faktury/nowa${yearQuery}`}>
          <PlusIcon aria-hidden="true" />
          Wystaw fakturę
        </Link>
      </Button>
    ) : undefined;

  return (
    <AccountingPage
      title="Faktury"
      description="Faktury sprzedaży, które wystawiasz w aplikacji. Wersja robocza zapisuje się sama, więc możesz ją przerwać i dokończyć później."
      actions={
        <>
          <Button asChild variant="ghost">
            <Link to={`/faktury/import${yearQuery}`}>Importuj z KSeF</Link>
          </Button>
          {issueAction}
        </>
      }
    >
      {blocker === undefined ? undefined : (
        <Notice
          tone="warning"
          action={
            <Button asChild size="sm">
              <Link to={`/profil${yearQuery}`}>Otwórz profil</Link>
            </Button>
          }
        >
          {blocker}
        </Notice>
      )}

      <FailureNotice message={failureMessage(listResult)} onRetry={refresh} />

      <div className="grid gap-8 pt-2 pb-16" aria-busy={listResult.waiting}>
        {list === undefined ? (
          AsyncResult.isFailure(listResult) ? undefined : (
            <ListSkeleton />
          )
        ) : list.length === 0 ? (
          <div className="rounded-3xl bg-card shadow-card">
            <EmptyState
              icon={ReceiptTextIcon}
              title="Nie masz jeszcze żadnej faktury"
              actions={issueAction}
            >
              Tu wystawisz fakturę sprzedaży i sprawdzisz ją przed wysłaniem. Zaczęta faktura
              zostaje na liście jako wersja robocza, dopóki jej nie dokończysz albo nie usuniesz.
            </EmptyState>
          </div>
        ) : (
          <>
            {drafts.length === 0 ? undefined : (
              <ListSection title="Wersje robocze" count={drafts.length}>
                {drafts.map((draft) => (
                  <DraftRow key={draft.id} draft={draft} yearQuery={yearQuery} />
                ))}
              </ListSection>
            )}
            {sent.length === 0 ? (
              <p className="px-1 text-sm text-muted-foreground">
                W {String(year)} roku nie masz jeszcze wysłanych faktur.
              </p>
            ) : (
              <ListSection title="Wysłane" count={sent.length}>
                {sent.map((invoice) => (
                  <SentRow key={invoice.id} invoice={invoice} yearQuery={yearQuery} />
                ))}
              </ListSection>
            )}
          </>
        )}
      </div>
    </AccountingPage>
  );
};
