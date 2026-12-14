import { useAtom, useAtomRefresh, useAtomValue } from "@effect/atom-react";
import {
  invoice,
  invoiceReview,
  saveInvoiceDraft,
  sendInvoice,
} from "@ksiega/client-runtime/accounting";
import type { AccountingClientError } from "@ksiega/client-runtime/accounting";
import type {
  InvoiceIncompleteError,
  InvoiceNotFoundError,
  InvoiceNumberTakenError,
  InvoiceRevisionMismatchError,
  KsefNotConfiguredError,
  NbpRateUnavailableError,
  TaxpayerProfileRequiredError,
} from "@ksiega/domain/accounting/accounting.errors";
import { BuyerTaxIdentifier } from "@ksiega/domain/accounting/buyer";
import {
  Invoice,
  InvoiceBooking,
  InvoiceId,
  InvoiceReview,
} from "@ksiega/domain/accounting/invoice";
import type { InvoiceBuyer, InvoiceIssue } from "@ksiega/domain/accounting/invoice";
import type { KsefEnvironment } from "@ksiega/domain/accounting/ksef";
import { Button } from "@ksiega/ui/components/button";
import { Skeleton } from "@ksiega/ui/components/skeleton";
import { Exit, Match, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  LoaderCircleIcon,
  MinusIcon,
  SendIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { m } from "../../../paraglide/messages.js";
import { useCachedAtomValue } from "../../../shared/data/use-cached-atom-value.ts";
import { Notice } from "../../../shared/feedback/notice.tsx";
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
  describeInvoiceError,
  describeInvoiceIssues,
  failureMessage,
  formatMinor,
  INVOICE_FIELD_IDS,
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

const ksefOutcome = (environment: KsefEnvironment): Outcome => ({
  done: true,
  title: "Faktura trafi do KSeF",
  detail: isTestEnvironment(environment)
    ? `Na ${KSEF_ENVIRONMENT_NAMES[environment]}, a nie do prawdziwego KSeF.`
    : `Na ${KSEF_ENVIRONMENT_NAMES[environment]}. Numer KSeF zobaczysz, gdy KSeF ją przyjmie.`,
});

const buyerOutcome = ({ taxIdentifier }: InvoiceBuyer): Outcome =>
  BuyerTaxIdentifier.guards.PolishNip(taxIdentifier)
    ? {
        done: true,
        title: "Nabywca odbierze fakturę w KSeF",
        detail: "Ma polski NIP, więc nie musisz mu niczego wysyłać.",
      }
    : {
        done: false,
        title: "Nabywca nie zobaczy faktury w KSeF",
        detail:
          "Nie ma polskiego NIP. Po wysłaniu wydrukuj fakturę albo zapisz ją jako PDF z kodem QR i przekaż nabywcy.",
      };

type SendError =
  | InvoiceNotFoundError
  | InvoiceIncompleteError
  | InvoiceRevisionMismatchError
  | InvoiceNumberTakenError
  | TaxpayerProfileRequiredError
  | KsefNotConfiguredError
  | NbpRateUnavailableError
  | AccountingClientError;

interface WayOut {
  readonly label: string;
  readonly to: string;
}

interface SendFailure {
  readonly sentence: string;
  readonly wayOut?: WayOut;
}

interface ReviewPaths {
  readonly composer: string;
  readonly list: string;
  readonly profile: string;
  readonly connection: string;
}

const NOT_SENT = "Faktura nie została wysłana.";

const describeSendError = (error: SendError, paths: ReviewPaths): SendFailure | undefined =>
  Match.value(error).pipe(
    Match.tag("InvoiceRevisionMismatchError", (): SendFailure => ({
      sentence: `Faktura zmieniła się od czasu sprawdzenia, na przykład w innej karcie. ${NOT_SENT} Poniżej jest jej aktualna wersja. Przeczytaj ją i wyślij jeszcze raz.`,
    })),
    Match.tag("InvoiceNumberTakenError", ({ number }): SendFailure => ({
      sentence: `Numer ${number} ma już inna wysłana faktura. ${NOT_SENT} Wróć do edycji i zmień numer.`,
      wayOut: { label: "Zmień numer", to: `${paths.composer}#${INVOICE_FIELD_IDS.number}` },
    })),
    Match.tag("InvoiceIncompleteError", (): SendFailure => ({
      sentence: `Faktura nie jest już gotowa do wysłania. ${NOT_SENT} Uzupełnij punkty poniżej i sprawdź ją jeszcze raz.`,
    })),
    Match.tag("KsefNotConfiguredError", (): SendFailure => ({
      sentence: `Aplikacja nie jest już połączona z KSeF. ${NOT_SENT} Połącz ją i wróć do tej faktury.`,
      wayOut: { label: "Połącz z KSeF", to: paths.connection },
    })),
    Match.tag("NbpRateUnavailableError", (unavailable): SendFailure => ({
      sentence: `${describeInvoiceError(unavailable) ?? ""} ${NOT_SENT} Spróbuj ponownie za chwilę.`,
    })),
    Match.tag("TaxpayerProfileRequiredError", (): SendFailure => ({
      sentence: `Profil podatnika jest niepełny. ${NOT_SENT} Uzupełnij profil i wróć do tej faktury.`,
      wayOut: { label: "Otwórz profil", to: paths.profile },
    })),
    Match.tag("InvoiceNotFoundError", (): SendFailure => ({
      sentence: "Tej faktury już nie ma. Mogła zostać usunięta w innej karcie.",
      wayOut: { label: "Wróć do faktur", to: paths.list },
    })),
    Match.tag("AccountingUnavailableError", (): SendFailure => ({
      sentence:
        "Aplikacja nie dostała odpowiedzi, więc nie wiadomo, czy faktura wyszła. Wyślij ją jeszcze raz. Ta sama faktura nie trafi do KSeF dwa razy.",
    })),
    Match.tag("UnauthorizedError", () => undefined),
    Match.exhaustive,
  );

const ERRORS_THAT_OUTDATE_THE_REVIEW: ReadonlyArray<string> = [
  "InvoiceRevisionMismatchError",
  "InvoiceIncompleteError",
  "KsefNotConfiguredError",
  "TaxpayerProfileRequiredError",
];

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
  const navigate = useNavigate();
  const { year } = useSelectedTaxYear();
  const yearQuery = `?rok=${String(year)}`;
  const invoicePath = `/faktury/${id}${yearQuery}`;

  const paths: ReviewPaths = {
    composer: invoicePath,
    list: `/faktury${yearQuery}`,
    profile: `/profil${yearQuery}`,
    connection: `/faktury/import${yearQuery}`,
  };

  const reviewAtom = invoiceReview(id);
  const saving = useAtomValue(saveInvoiceDraft(id)).waiting;
  const result = useCachedAtomValue(reviewAtom);
  const refresh = useAtomRefresh(reviewAtom);
  const stored = useAtomValue(invoice(id));
  const [sendState, send] = useAtom(sendInvoice(id), { mode: "promiseExit" });
  const [progress, setProgress] = useState<"reviewing" | "sending" | "sent">("reviewing");

  const sentAlready = Option.exists(
    AsyncResult.value(stored),
    (found) => !Invoice.guards.Draft(found),
  );

  const leaving = sentAlready || (progress === "sent" && !stored.waiting);
  const busy = progress !== "reviewing" || leaving;
  const review = saving ? undefined : Option.getOrUndefined(AsyncResult.value(result));
  const failure = saving || result.waiting || busy ? undefined : failureMessage(result);

  const sendFailure = busy
    ? undefined
    : AsyncResult.matchWithError(sendState, {
        onInitial: () => undefined,
        onSuccess: () => undefined,
        onError: (error) => describeSendError(error, paths),
        onDefect: (defect): SendFailure => ({
          sentence: m.accounting_api_failed({ reason: String(defect) }),
        }),
      });

  useEffect(() => {
    if (leaving) void navigate(invoicePath, { replace: true });
  }, [leaving, navigate, invoicePath]);

  const sendToKsef = async (revision: number) => {
    if (busy) return;

    setProgress("sending");

    const answer = await send(revision);

    if (Exit.isSuccess(answer)) {
      setProgress("sent");

      return;
    }

    const outdated = Option.exists(Exit.findErrorOption(answer), (error) =>
      ERRORS_THAT_OUTDATE_THE_REVIEW.includes(error._tag),
    );

    if (outdated) refresh();

    setProgress("reviewing");
  };

  return (
    <div className="mx-auto grid w-full max-w-[640px] grid-cols-1 gap-7 pb-16">
      <div className="grid gap-4">
        <Link to={paths.composer} className={BACK_LINK}>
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
                ? "Tak zobaczy ją nabywca. Dopóki jej nie wyślesz, zostaje wersją roboczą i możesz ją zmienić."
                : "Faktura nie jest jeszcze gotowa. Każdy punkt poniżej prowadzi do miejsca, które trzeba uzupełnić."}
            </p>
          )}
        </div>
      </div>

      <FailureNotice message={failure} onRetry={refresh} />

      {sendFailure === undefined ? undefined : (
        <Notice
          tone="error"
          action={
            sendFailure.wayOut === undefined ? undefined : (
              <Button asChild size="sm">
                <Link to={sendFailure.wayOut.to}>{sendFailure.wayOut.label}</Link>
              </Button>
            )
          }
        >
          {sendFailure.sentence}
        </Notice>
      )}

      {review === undefined ? (
        failure === undefined ? (
          <Skeleton className="h-[32rem] rounded-lg bg-card" aria-hidden="true" />
        ) : undefined
      ) : (
        InvoiceReview.match(review, {
          Ready: ({ revision, document, booking, ksefEnvironment }) => (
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
                  {ksefEnvironment === null ? undefined : (
                    <OutcomeRow {...ksefOutcome(ksefEnvironment)} />
                  )}
                  {ksefEnvironment !== null && isTestEnvironment(ksefEnvironment) ? undefined : (
                    <OutcomeRow {...buyerOutcome(document.buyer)} />
                  )}
                  <OutcomeRow {...bookingOutcome(booking)} />
                </ul>
              </section>

              {ksefEnvironment === null ? (
                <section className="grid gap-4" aria-label="Wysyłka do KSeF">
                  <Notice tone="warning">
                    Tej faktury jeszcze nie wyślesz, bo aplikacja nie jest połączona z KSeF.
                    Połączysz ją tokenem z Aplikacji Podatnika KSeF. Faktura poczeka jako wersja
                    robocza.
                  </Notice>
                  <div className="flex flex-wrap gap-2.5">
                    <Button asChild variant="secondary" size="lg" className="flex-1">
                      <Link to={paths.composer}>Wróć do edycji</Link>
                    </Button>
                    <Button asChild size="lg" className="flex-1">
                      <Link to={paths.connection}>
                        Połącz z KSeF
                        <ArrowRightIcon aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                </section>
              ) : (
                <section className="grid gap-4" aria-label="Wysyłka do KSeF">
                  {isTestEnvironment(ksefEnvironment) ? (
                    <Notice>
                      To próba. Faktura trafi na {KSEF_ENVIRONMENT_NAMES[ksefEnvironment]} KSeF, nie
                      jest prawdziwą fakturą i przychód nie trafi do ewidencji.
                    </Notice>
                  ) : undefined}
                  <Notice tone="warning">
                    Wysyłki nie można cofnąć. Faktury wysłanej do KSeF nie da się usunąć ani
                    zmienić. Błąd poprawia się tylko fakturą korygującą, a tej aplikacja jeszcze nie
                    wystawia.
                  </Notice>
                  <div className="flex flex-wrap gap-2.5">
                    {busy ? (
                      <Button variant="secondary" size="lg" className="flex-1" disabled>
                        Wróć do edycji
                      </Button>
                    ) : (
                      <Button asChild variant="secondary" size="lg" className="flex-1">
                        <Link to={paths.composer}>Wróć do edycji</Link>
                      </Button>
                    )}
                    <Button
                      size="lg"
                      className="flex-1"
                      disabled={busy}
                      onClick={() => void sendToKsef(revision)}
                    >
                      {busy ? (
                        <>
                          <LoaderCircleIcon aria-hidden="true" className="animate-spin" />
                          Wysyłanie do KSeF…
                        </>
                      ) : (
                        <>
                          <SendIcon aria-hidden="true" />
                          Wyślij do KSeF
                        </>
                      )}
                    </Button>
                  </div>
                </section>
              )}
            </>
          ),
          Incomplete: ({ issues }) => (
            <>
              <Issues
                issues={issues}
                composerPath={(fieldId) => `${paths.composer}#${fieldId}`}
                profilePath={paths.profile}
              />
              <div>
                <Button asChild variant="secondary" size="lg">
                  <Link to={paths.composer}>
                    <ArrowLeftIcon aria-hidden="true" />
                    Wróć do edycji
                  </Link>
                </Button>
              </div>
            </>
          ),
        })
      )}
    </div>
  );
};

export const InvoiceReviewPage = () => {
  const { invoiceId } = useParams();

  useAccountingPrefetch();

  return isInvoiceId(invoiceId) ? <Review key={invoiceId} id={invoiceId} /> : <InvoiceNotFound />;
};
