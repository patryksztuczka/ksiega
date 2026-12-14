import { useAtom, useAtomMount } from "@effect/atom-react";
import { checkInvoice, followInvoice } from "@ksiega/client-runtime/accounting";
import { Invoice } from "@ksiega/domain/accounting/invoice";
import { Button } from "@ksiega/ui/components/button";
import { cn } from "@ksiega/ui/lib/utils";
import { CheckIcon, LoaderCircleIcon, RefreshCwIcon } from "lucide-react";
import { Link } from "react-router";

import { Notice } from "../../../shared/feedback/notice.tsx";
import { FailureNotice, useSelectedTaxYear } from "../../accounting/index.ts";
import {
  failureMessage,
  formatChangedAt,
  formatMinor,
  isTestEnvironment,
  KSEF_ENVIRONMENT_NAMES,
  sentStatus,
} from "./invoice-format.ts";
import { InvoicePaper } from "./invoice-paper.tsx";
import { SentInvoiceHeader } from "./sent-invoice-header.tsx";

type InvoiceOnItsWay = typeof Invoice.cases.Sending.Type | typeof Invoice.cases.Processing.Type;

const STEPS = ["Wysłana", "KSeF sprawdza", "Przyjęta"] as const;

const Steps = ({ current }: { readonly current: number }) => (
  <ol className="grid grid-cols-3">
    {STEPS.map((label, index) => {
      const done = index < current;
      const active = index === current;

      return (
        <li
          key={label}
          aria-current={active ? "step" : undefined}
          className="relative grid justify-items-center gap-2.5 text-center"
        >
          {index === 0 ? undefined : (
            <span
              aria-hidden="true"
              className={cn(
                "absolute top-[13px] right-1/2 h-0.5 w-full -translate-y-1/2",
                done || active ? "bg-success" : "bg-border",
              )}
            />
          )}
          <span
            aria-hidden="true"
            className={cn(
              "relative flex size-[26px] items-center justify-center rounded-full",
              done && "bg-success text-white",
              active && "bg-card text-success ring-2 ring-success",
              !done && !active && "bg-card text-muted-foreground ring-2 ring-border",
            )}
          >
            {done ? <CheckIcon className="size-3.5" strokeWidth={3} /> : undefined}
            {active ? (
              <span className="size-2 animate-pulse rounded-full bg-success motion-reduce:animate-none" />
            ) : undefined}
          </span>
          <span
            className={cn(
              "px-1 text-[13.5px] leading-tight",
              active ? "font-semibold" : done ? "font-medium" : "text-muted-foreground",
            )}
          >
            {label}
            <span className="sr-only">
              {done ? " (gotowe)" : active ? " (w toku)" : " (jeszcze nie)"}
            </span>
          </span>
        </li>
      );
    })}
  </ol>
);

export const InvoiceProgress = ({ invoice }: { readonly invoice: InvoiceOnItsWay }) => {
  const { year } = useSelectedTaxYear();
  const yearQuery = `?rok=${String(year)}`;
  const [checkState, check] = useAtom(checkInvoice(invoice.id));
  const { document, ksefEnvironment, lastFailure } = invoice;
  const taken = Invoice.guards.Processing(invoice);

  useAtomMount(followInvoice(invoice.id));

  return (
    <div className="mx-auto grid w-full max-w-[640px] grid-cols-1 gap-7 pb-16">
      <SentInvoiceHeader
        number={document.number}
        listPath={`/faktury${yearQuery}`}
        status={sentStatus(invoice)}
        ksefEnvironment={ksefEnvironment}
      >
        {document.buyer.name} · {formatMinor(document.totalMinor, document.currency)}
        {isTestEnvironment(ksefEnvironment)
          ? `. Faktura próbna, ${KSEF_ENVIRONMENT_NAMES[ksefEnvironment]} KSeF.`
          : undefined}
      </SentInvoiceHeader>

      <section
        aria-label="Postęp wysyłki"
        className="grid gap-6 rounded-3xl bg-card px-5 py-6 shadow-card sm:px-[22px]"
      >
        <Steps current={taken ? 1 : 0} />
        <div className="grid gap-1.5 text-[14.5px] leading-relaxed text-pretty">
          <p className="font-semibold">
            {Invoice.guards.Processing(invoice)
              ? `KSeF dostał fakturę ${formatChangedAt(invoice.submission.submittedAt)} i ją sprawdza.`
              : "Faktura jest w drodze do KSeF."}
          </p>
          <p className="text-muted-foreground">
            {lastFailure === null
              ? "Nic nie musisz robić. Ta strona sama sprawdza, co odpowiedział KSeF, i pokaże wynik. Możesz ją też zamknąć. Status sprawdzi się, gdy wrócisz do faktur."
              : "Ostatnia próba się nie powiodła, powód jest niżej. Ta strona próbuje dalej sama i pokaże wynik."}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-4">
          <span className="text-[13px] text-muted-foreground">
            Faktury nie da się już zmienić ani usunąć.
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={checkState.waiting}
            onClick={() => {
              check();
            }}
          >
            {checkState.waiting ? (
              <LoaderCircleIcon aria-hidden="true" className="animate-spin" />
            ) : (
              <RefreshCwIcon aria-hidden="true" />
            )}
            Sprawdź teraz
          </Button>
        </div>
      </section>

      {lastFailure === null ? undefined : (
        <Notice
          tone="warning"
          action={
            <Button asChild variant="outline" size="sm">
              <Link to={`/faktury/import${yearQuery}`}>Połączenie z KSeF</Link>
            </Button>
          }
        >
          <p>
            {taken
              ? "Ostatnie sprawdzenie w KSeF się nie powiodło. Aplikacja sprawdzi jeszcze raz sama."
              : "Ostatnia próba wysłania się nie powiodła i nie wiadomo, czy faktura dotarła do KSeF. Aplikacja spróbuje ponownie sama. Nie wystawiaj tej faktury drugi raz w innym programie."}
          </p>
          <p className="mt-1.5 text-muted-foreground">{lastFailure}</p>
        </Notice>
      )}

      <FailureNotice message={checkState.waiting ? undefined : failureMessage(checkState)} />

      <InvoicePaper document={document} />
    </div>
  );
};
