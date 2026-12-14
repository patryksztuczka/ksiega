import { useAtomRefresh, useAtomSet } from "@effect/atom-react";
import { invoice, newInvoiceId, taxpayerProfile } from "@ksiega/client-runtime/accounting";
import { InvoiceNotFoundError } from "@ksiega/domain/accounting/accounting.errors";
import { Invoice, InvoiceId } from "@ksiega/domain/accounting/invoice";
import { Badge } from "@ksiega/ui/components/badge";
import { Skeleton } from "@ksiega/ui/components/skeleton";
import { localToday } from "@ksiega/ui/lib/calendar";
import { Exit, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { ArrowLeftIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";

import { useCachedAtomValue } from "../../../shared/data/use-cached-atom-value.ts";
import { Notice } from "../../../shared/feedback/notice.tsx";
import {
  FailureNotice,
  useAccountingPrefetch,
  useSelectedTaxYear,
} from "../../accounting/index.ts";
import { InvoiceComposer } from "./invoice-composer.tsx";
import {
  failureMessage,
  formatChangedAt,
  isTestEnvironment,
  KSEF_ENVIRONMENT_NAMES,
  sentStatus,
} from "./invoice-format.ts";
import type { SentInvoice } from "./invoice-format.ts";
import { InvoiceNotFound } from "./invoice-not-found.tsx";
import { InvoicePaper } from "./invoice-paper.tsx";

const isInvoiceId = Schema.is(InvoiceId);

const isInvoiceNotFound = Schema.is(InvoiceNotFoundError);

const ComposerSkeleton = () => (
  <div className="mx-auto grid w-full max-w-[640px] gap-7" aria-busy="true">
    <Skeleton className="h-10 w-64 bg-card" />
    <Skeleton className="h-24 rounded-3xl bg-card" />
    <Skeleton className="h-56 rounded-3xl bg-card" />
    <Skeleton className="h-64 rounded-3xl bg-card" />
  </div>
);

const sentProgress = (sent: SentInvoice): string | undefined =>
  Invoice.match(sent, {
    Draft: () => undefined,
    Sending: () => "Faktura czeka na wysłanie do KSeF. Nie da się jej już zmienić.",
    Processing: ({ submission }) =>
      `KSeF dostał fakturę ${formatChangedAt(submission.submittedAt)} i ją sprawdza.`,
    Accepted: ({ acceptedAt }) => `KSeF przyjął fakturę ${formatChangedAt(acceptedAt)}.`,
  });

const lastFailureOf = (sent: SentInvoice): string | null =>
  Invoice.match(sent, {
    Draft: () => null,
    Sending: ({ lastFailure }) => lastFailure,
    Processing: ({ lastFailure }) => lastFailure,
    Accepted: () => null,
  });

const SentInvoiceSummary = ({ sent }: { readonly sent: SentInvoice }) => {
  const { year } = useSelectedTaxYear();
  const status = sentStatus(sent);
  const lastFailure = lastFailureOf(sent);

  return (
    <div className="mx-auto grid w-full max-w-[640px] grid-cols-1 gap-7 pb-16">
      <div className="grid gap-4">
        <Link
          to={`/faktury?rok=${String(year)}`}
          className="inline-flex w-fit items-center gap-1.5 rounded-full text-sm font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40"
        >
          <ArrowLeftIcon aria-hidden="true" className="size-4" />
          Faktury
        </Link>
        <div className="grid gap-3">
          <h2 className="text-[32px] leading-[1.1] font-semibold tracking-tight break-words sm:text-[40px]">
            Faktura {sent.document.number}
          </h2>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={status.tone}>{status.label}</Badge>
            {isTestEnvironment(sent.ksefEnvironment) ? (
              <Badge tone="warning">Test</Badge>
            ) : undefined}
          </div>
          <p className="text-[15px] leading-relaxed text-pretty text-muted-foreground">
            {sentProgress(sent)}
            {isTestEnvironment(sent.ksefEnvironment)
              ? ` Wysłana na ${KSEF_ENVIRONMENT_NAMES[sent.ksefEnvironment]}.`
              : undefined}
          </p>
          {Invoice.guards.Accepted(sent) ? (
            <p className="text-sm text-muted-foreground">
              Numer KSeF{" "}
              <span className="font-mono text-[13px] break-all text-foreground">
                {sent.ksefNumber}
              </span>
            </p>
          ) : undefined}
        </div>
      </div>

      {lastFailure === null ? undefined : (
        <Notice tone="warning">Ostatnia próba się nie powiodła: {lastFailure}</Notice>
      )}

      <InvoicePaper document={sent.document} />
    </div>
  );
};

const OpenInvoice = ({ id }: { readonly id: InvoiceId }) => {
  const invoiceAtom = invoice(id);
  const result = useCachedAtomValue(invoiceAtom);
  const profileResult = useCachedAtomValue(taxpayerProfile);
  const refresh = useAtomRefresh(invoiceAtom);
  const [today] = useState(localToday);
  const [editedVersion, setEditedVersion] = useState<string | undefined>(undefined);

  const found = Option.getOrUndefined(AsyncResult.value(result));
  const missing = Option.exists(AsyncResult.error(result), isInvoiceNotFound);
  const profile = Option.getOrUndefined(AsyncResult.value(profileResult));

  if (profile === undefined || (found === undefined && !missing)) {
    const failure = result.waiting ? undefined : failureMessage(result);

    return failure === undefined ? (
      <ComposerSkeleton />
    ) : (
      <div className="mx-auto w-full max-w-[640px]">
        <FailureNotice message={failure} onRetry={refresh} />
      </div>
    );
  }

  if (found !== undefined && !Invoice.guards.Draft(found))
    return <SentInvoiceSummary sent={found} />;

  const version = found === undefined ? "new" : `${String(found.revision)}`;

  return (
    <InvoiceComposer
      key={editedVersion ?? version}
      id={id}
      draft={found}
      profile={profile}
      today={today}
      onEdited={() => {
        setEditedVersion((current) => current ?? version);
      }}
    />
  );
};

export const InvoicePage = () => {
  const { invoiceId } = useParams();

  useAccountingPrefetch();

  return isInvoiceId(invoiceId) ? (
    <OpenInvoice key={invoiceId} id={invoiceId} />
  ) : (
    <InvoiceNotFound />
  );
};

export const NewInvoicePage = () => {
  const navigate = useNavigate();
  const { search } = useLocation();
  const mint = useAtomSet(newInvoiceId, { mode: "promiseExit" });

  useEffect(() => {
    const open = async () => {
      const minted = await mint();

      if (Exit.isSuccess(minted)) {
        await navigate(`/faktury/${minted.value}${search}`, { replace: true });
      }
    };

    void open();
  }, [mint, navigate, search]);

  return <ComposerSkeleton />;
};
