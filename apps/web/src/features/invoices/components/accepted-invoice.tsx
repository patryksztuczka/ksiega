import { useAtomRefresh } from "@effect/atom-react";
import { invoiceXml } from "@ksiega/client-runtime/accounting";
import { BuyerTaxIdentifier } from "@ksiega/domain/accounting/buyer";
import { InvoiceBooking } from "@ksiega/domain/accounting/invoice";
import type { Invoice } from "@ksiega/domain/accounting/invoice";
import { ksefVerificationLink } from "@ksiega/domain/accounting/ksef-verification";
import { Button } from "@ksiega/ui/components/button";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { CopyPlusIcon, DownloadIcon, PrinterIcon } from "lucide-react";
import { Link } from "react-router";

import { useCachedAtomValue } from "../../../shared/data/use-cached-atom-value.ts";
import { downloadFile } from "../../../shared/files/download-file.ts";
import {
  FailureNotice,
  formatDatePl,
  formatLumpSumRate,
  formatPlnGrosze,
  formatRateScaled,
  useSelectedTaxYear,
} from "../../accounting/index.ts";
import {
  failureMessage,
  formatChangedAt,
  formatMinor,
  isTestEnvironment,
  KSEF_ENVIRONMENT_NAMES,
  sentStatus,
  SIMILAR_TO_PARAM,
} from "./invoice-format.ts";
import { InvoicePaper } from "./invoice-paper.tsx";
import { OutcomeRow } from "./outcome-row.tsx";
import type { Outcome } from "./outcome-row.tsx";
import { SentInvoiceHeader } from "./sent-invoice-header.tsx";

type AcceptedInvoiceRecord = typeof Invoice.cases.Accepted.Type;

const QUIET_LINK =
  "rounded-sm font-semibold text-foreground underline decoration-foreground/25 underline-offset-[3px] outline-none hover:decoration-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40";

const bookedOutcome = (booking: InvoiceBooking, yearQuery: string): Outcome =>
  InvoiceBooking.match(booking, {
    Planned: ({ revenueDate, lumpSumRate, amountGrosze, foreignCurrency }) => ({
      done: true,
      title: "Przychód jest w ewidencji",
      detail: (
        <>
          {formatPlnGrosze(amountGrosze)} z datą {formatDatePl(revenueDate)}, stawka{" "}
          {formatLumpSumRate(lumpSumRate)}.{" "}
          {foreignCurrency === null
            ? undefined
            : `Przeliczone z ${formatMinor(foreignCurrency.originalAmountMinor, foreignCurrency.currency)} po kursie NBP ${formatRateScaled(foreignCurrency.exchangeRateScaled)} z ${formatDatePl(foreignCurrency.exchangeRateDate)} (tabela ${foreignCurrency.exchangeRateTable}). `}
          <Link to={`/ewidencja?rok=${revenueDate.slice(0, 4)}`} className={QUIET_LINK}>
            Otwórz ewidencję
          </Link>
        </>
      ),
    }),
    Skipped: ({ reason }) =>
      ({
        test_environment: {
          done: false,
          title: "Przychodu nie ma w ewidencji",
          detail: "To była próba, więc faktura nie liczy się jako sprzedaż i nie zmienia podatku.",
        },
        cash_basis_pit: {
          done: false,
          title: "Przychód trafi do ewidencji po zapłacie",
          detail: (
            <>
              Rozliczasz PIT metodą kasową, a faktura nie miała daty zapłaty. Gdy nabywca zapłaci,
              dodaj wpis ręcznie, z datą zapłaty i numerem KSeF tej faktury.{" "}
              <Link to={`/ewidencja${yearQuery}`} className={QUIET_LINK}>
                Otwórz ewidencję
              </Link>
            </>
          ),
        },
      })[reason],
  });

const DELIVER_YOURSELF: Outcome = {
  done: false,
  title: "Przekaż fakturę nabywcy",
  detail:
    "Nabywca nie ma polskiego NIP, więc nie zobaczy jej w KSeF. Wydrukuj fakturę albo zapisz ją jako PDF. Kod QR pozwala sprawdzić ją w KSeF.",
};

export const AcceptedInvoice = ({ invoice }: { readonly invoice: AcceptedInvoiceRecord }) => {
  const { year } = useSelectedTaxYear();
  const yearQuery = `?rok=${String(year)}`;
  const fileAtom = invoiceXml(invoice.id);
  const fileResult = useCachedAtomValue(fileAtom);
  const reloadFile = useAtomRefresh(fileAtom);
  const file = Option.getOrUndefined(AsyncResult.value(fileResult));
  const { document, booking, ksefEnvironment, ksefNumber, acceptedAt } = invoice;
  const test = isTestEnvironment(ksefEnvironment);

  const link =
    file === undefined
      ? undefined
      : ksefVerificationLink({
          environment: ksefEnvironment,
          sellerNip: document.seller.nip,
          issueDate: document.issueDate,
          sha256Base64Url: file.sha256Base64Url,
        });

  return (
    <div className="mx-auto grid w-full max-w-[640px] grid-cols-1 gap-7 pb-16 print:max-w-none print:pb-0">
      <SentInvoiceHeader
        number={document.number}
        listPath={`/faktury${yearQuery}`}
        status={sentStatus(invoice)}
        ksefEnvironment={ksefEnvironment}
      >
        KSeF przyjął fakturę {formatChangedAt(acceptedAt)}.
        {test
          ? ` Poszła na ${KSEF_ENVIRONMENT_NAMES[ksefEnvironment]} KSeF, więc to próba, a nie prawdziwa faktura.`
          : undefined}
      </SentInvoiceHeader>

      <div className="flex flex-wrap gap-2 print:hidden">
        <Button
          disabled={file === undefined}
          onClick={() => {
            globalThis.print();
          }}
        >
          <PrinterIcon aria-hidden="true" />
          Drukuj lub zapisz PDF
        </Button>
        <Button
          variant="secondary"
          disabled={file === undefined}
          onClick={() => {
            if (file !== undefined) {
              downloadFile({ ...file, type: "application/xml;charset=utf-8" });
            }
          }}
        >
          <DownloadIcon aria-hidden="true" />
          Pobierz XML
        </Button>
        <Button asChild variant="secondary">
          <Link to={`/faktury/nowa${yearQuery}&${SIMILAR_TO_PARAM}=${invoice.id}`}>
            <CopyPlusIcon aria-hidden="true" />
            Wystaw podobną
          </Link>
        </Button>
      </div>

      <FailureNotice
        message={
          fileResult.waiting || failureMessage(fileResult) === undefined
            ? undefined
            : `Nie udało się pobrać pliku faktury, więc nie ma jeszcze kodu QR, wydruku ani pliku XML. ${failureMessage(fileResult) ?? ""}`
        }
        onRetry={reloadFile}
      />

      <InvoicePaper
        document={document}
        ksef={{ number: ksefNumber, acceptedAt, environment: ksefEnvironment, link }}
      />

      <section className="grid gap-3 print:hidden" aria-labelledby="inv-facts-title">
        <h3
          id="inv-facts-title"
          className="px-1 text-lg leading-tight font-semibold tracking-tight"
        >
          Co się stało po wysłaniu
        </h3>
        <ul className="divide-y divide-border/70 rounded-3xl bg-card shadow-card">
          <OutcomeRow {...bookedOutcome(booking, yearQuery)} />
          {test || BuyerTaxIdentifier.guards.PolishNip(document.buyer.taxIdentifier) ? undefined : (
            <OutcomeRow {...DELIVER_YOURSELF} />
          )}
        </ul>
      </section>
    </div>
  );
};
