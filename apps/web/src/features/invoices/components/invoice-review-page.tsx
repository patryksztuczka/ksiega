import { useAtomMount, useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { invoice, invoiceReview, saveInvoiceDraft } from "@ksiega/client-runtime/accounting";
import { InvoiceBooking, InvoiceId, InvoiceReview } from "@ksiega/domain/accounting/invoice";
import type { InvoiceIssue } from "@ksiega/domain/accounting/invoice";
import type { KsefEnvironment } from "@ksiega/domain/accounting/ksef";
import { Button } from "@ksiega/ui/components/button";
import { Skeleton } from "@ksiega/ui/components/skeleton";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, MinusIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useParams } from "react-router";

import { useCachedAtomValue } from "../../../shared/data/use-cached-atom-value.ts";
import {
  FailureNotice,
  formatDatePl,
  formatLumpSumRate,
  formatPlnGrosze,
  formatRateScaled,
  useAccountingPrefetch,
  useSelectedTaxYear,
} from "../../accounting/index.ts";
import {
  describeInvoiceIssues,
  failureMessage,
  formatMinor,
  isTestEnvironment,
  IssueFix,
  KSEF_ENVIRONMENT_NAMES,
} from "./invoice-format.ts";
import { InvoiceNotFound } from "./invoice-not-found.tsx";
import { InvoicePaper } from "./invoice-paper.tsx";

const isInvoiceId = Schema.is(InvoiceId);

const BACK_LINK =
  "inline-flex w-fit items-center gap-1.5 rounded-full text-sm font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40";

interface Outcome {
  readonly done: boolean;
  readonly title: string;
  readonly detail: ReactNode;
}

const bookingOutcome = (booking: InvoiceBooking): Outcome =>
  InvoiceBooking.match(booking, {
    Planned: ({ revenueDate, lumpSumRate, amountGrosze, foreignCurrency }) => ({
      done: true,
      title: "Wpis w ewidencji powstanie sam",
      detail:
        foreignCurrency === null
          ? `${formatPlnGrosze(amountGrosze)} z datą ${formatDatePl(revenueDate)}, stawka ${formatLumpSumRate(lumpSumRate)}.`
          : `${formatPlnGrosze(amountGrosze)} z datą ${formatDatePl(revenueDate)}, stawka ${formatLumpSumRate(lumpSumRate)}. Przeliczone z ${formatMinor(foreignCurrency.originalAmountMinor, foreignCurrency.currency)} po kursie NBP ${formatRateScaled(foreignCurrency.exchangeRateScaled)} z ${formatDatePl(foreignCurrency.exchangeRateDate)} (tabela ${foreignCurrency.exchangeRateTable}).`,
    }),
    Skipped: ({ reason }) =>
      ({
        test_environment: {
          done: false,
          title: "Wpis w ewidencji nie powstanie",
          detail:
            "KSeF jest połączony ze środowiskiem próbnym, więc ta faktura nie liczy się jako sprzedaż.",
        },
        cash_basis_pit: {
          done: false,
          title: "Wpis w ewidencji powstanie po zapłacie",
          detail:
            "Rozliczasz PIT metodą kasową, więc przychód powstaje w dniu zapłaty. Faktura nie ma jeszcze daty zapłaty.",
        },
      })[reason],
  });

const ksefOutcome = (environment: KsefEnvironment | null, importPath: string): Outcome =>
  environment === null
    ? {
        done: false,
        title: "KSeF nie jest jeszcze połączony",
        detail: (
          <>
            Bez połączenia faktury nie da się wysłać. Token KSeF dodasz w zakładce{" "}
            <Link
              to={importPath}
              className="rounded-sm font-semibold text-foreground underline decoration-foreground/25 underline-offset-[3px] outline-none hover:decoration-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40"
            >
              Importuj z KSeF
            </Link>
            .
          </>
        ),
      }
    : {
        done: true,
        title: "KSeF jest połączony",
        detail: isTestEnvironment(environment)
          ? `Faktura trafi na ${KSEF_ENVIRONMENT_NAMES[environment]}, a nie do prawdziwego KSeF.`
          : `Faktura trafi na ${KSEF_ENVIRONMENT_NAMES[environment]}.`,
      };

const OutcomeRow = ({ done, title, detail }: Outcome) => (
  <li className="flex gap-3.5 px-5 py-4 sm:px-[22px]">
    <span
      aria-hidden="true"
      className={
        done
          ? "mt-0.5 flex size-[22px] shrink-0 items-center justify-center rounded-full bg-success-soft text-success"
          : "mt-0.5 flex size-[22px] shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground"
      }
    >
      {done ? (
        <CheckIcon className="size-3.5" strokeWidth={3} />
      ) : (
        <MinusIcon className="size-3.5" strokeWidth={3} />
      )}
    </span>
    <span className="grid gap-0.5">
      <b className="text-[14.5px] font-semibold">{title}</b>
      <span className="text-[13.5px] leading-relaxed text-pretty text-muted-foreground">
        {detail}
      </span>
    </span>
  </li>
);

const Issues = ({
  issues,
  composerPath,
  profilePath,
}: {
  readonly issues: ReadonlyArray<InvoiceIssue>;
  readonly composerPath: (fieldId: string) => string;
  readonly profilePath: string;
}) => (
  <section className="grid gap-3" aria-labelledby="inv-issues-title">
    <h3 id="inv-issues-title" className="px-1 text-lg leading-tight font-semibold tracking-tight">
      Do uzupełnienia
    </h3>
    <ul className="divide-y divide-border/70 rounded-3xl bg-card shadow-card">
      {describeInvoiceIssues(issues).map(({ sentence, fix }) => (
        <li key={sentence}>
          <Link
            to={IssueFix.match(fix, {
              InvoiceField: ({ fieldId }) => composerPath(fieldId),
              Profile: () => profilePath,
            })}
            className="group flex items-center justify-between gap-4 rounded-3xl px-5 py-4 text-[14.5px] font-medium text-pretty outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 sm:px-[22px]"
          >
            <span className="group-hover:underline">{sentence}</span>
            <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-muted-foreground group-hover:text-foreground">
              {IssueFix.guards.Profile(fix) ? "Profil" : "Popraw"}
              <ArrowRightIcon aria-hidden="true" className="size-3.5" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  </section>
);

const Review = ({ id }: { readonly id: InvoiceId }) => {
  const { year } = useSelectedTaxYear();
  const yearQuery = `?rok=${String(year)}`;
  const composerPath = `/faktury/${id}${yearQuery}`;
  const reviewAtom = invoiceReview(id);
  const saving = useAtomValue(saveInvoiceDraft(id)).waiting;
  const result = useCachedAtomValue(reviewAtom);
  const refresh = useAtomRefresh(reviewAtom);
  const review = saving ? undefined : Option.getOrUndefined(AsyncResult.value(result));
  const failure = saving || result.waiting ? undefined : failureMessage(result);

  useAtomMount(invoice(id));

  return (
    <div className="mx-auto grid w-full max-w-[640px] grid-cols-1 gap-7 pb-16">
      <div className="grid gap-4">
        <Link to={composerPath} className={BACK_LINK}>
          <ArrowLeftIcon aria-hidden="true" className="size-4" />
          Wróć do edycji
        </Link>
        <div className="grid gap-2">
          <h2 className="text-[32px] leading-[1.1] font-semibold tracking-tight sm:text-[40px]">
            Sprawdź fakturę
          </h2>
          {review === undefined ? undefined : (
            <p className="text-[15px] leading-relaxed text-pretty text-muted-foreground">
              {InvoiceReview.guards.Ready(review)
                ? "Tak będzie wyglądać po wystawieniu. Na razie zostaje wersją roboczą, więc możesz wrócić i coś zmienić."
                : "Faktura nie jest jeszcze gotowa. Każdy punkt poniżej prowadzi do miejsca, które trzeba uzupełnić."}
            </p>
          )}
        </div>
      </div>

      <FailureNotice message={failure} onRetry={refresh} />

      {review === undefined ? (
        failure === undefined ? (
          <Skeleton className="h-[32rem] rounded-lg bg-card" aria-hidden="true" />
        ) : undefined
      ) : (
        InvoiceReview.match(review, {
          Ready: ({ document, booking, ksefEnvironment }) => (
            <>
              <InvoicePaper document={document} />
              <section className="grid gap-3" aria-labelledby="inv-outcomes-title">
                <h3
                  id="inv-outcomes-title"
                  className="px-1 text-lg leading-tight font-semibold tracking-tight"
                >
                  Co się stanie po wysłaniu
                </h3>
                <ul className="divide-y divide-border/70 rounded-3xl bg-card shadow-card">
                  <OutcomeRow {...bookingOutcome(booking)} />
                  <OutcomeRow {...ksefOutcome(ksefEnvironment, `/faktury/import${yearQuery}`)} />
                </ul>
              </section>
            </>
          ),
          Incomplete: ({ issues }) => (
            <Issues
              issues={issues}
              composerPath={(fieldId) => `${composerPath}#${fieldId}`}
              profilePath={`/profil${yearQuery}`}
            />
          ),
        })
      )}

      <div>
        <Button asChild variant="secondary" size="lg">
          <Link to={composerPath}>
            <ArrowLeftIcon aria-hidden="true" />
            Wróć do edycji
          </Link>
        </Button>
      </div>
    </div>
  );
};

export const InvoiceReviewPage = () => {
  const { invoiceId } = useParams();

  useAccountingPrefetch();

  return isInvoiceId(invoiceId) ? <Review key={invoiceId} id={invoiceId} /> : <InvoiceNotFound />;
};
