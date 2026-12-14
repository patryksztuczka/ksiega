import { useAtomRefresh, useAtomSet } from "@effect/atom-react";
import { invoice, newInvoiceId, taxpayerProfile } from "@ksiega/client-runtime/accounting";
import { InvoiceNotFoundError } from "@ksiega/domain/accounting/accounting.errors";
import { draftContentOf, Invoice, InvoiceId } from "@ksiega/domain/accounting/invoice";
import { Skeleton } from "@ksiega/ui/components/skeleton";
import { localToday } from "@ksiega/ui/lib/calendar";
import { Exit, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";

import { useCachedAtomValue } from "../../../shared/data/use-cached-atom-value.ts";
import { FailureNotice, useAccountingPrefetch } from "../../accounting/index.ts";
import { AcceptedInvoice } from "./accepted-invoice.tsx";
import { InvoiceComposer } from "./invoice-composer.tsx";
import { failureMessage, SIMILAR_TO_PARAM } from "./invoice-format.ts";
import { InvoiceNotFound } from "./invoice-not-found.tsx";
import { InvoiceProgress } from "./invoice-progress.tsx";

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

type ComposerProps = Parameters<typeof InvoiceComposer>[0];

const SimilarInvoiceComposer = ({
  templateId,
  ...composer
}: ComposerProps & { readonly templateId: InvoiceId }) => {
  const result = useCachedAtomValue(invoice(templateId));
  const template = AsyncResult.value(result);
  const loading = Option.isNone(template) && (result.waiting || AsyncResult.isInitial(result));

  return composer.draft === undefined && loading ? (
    <ComposerSkeleton />
  ) : (
    <InvoiceComposer
      {...composer}
      template={Option.getOrUndefined(
        Option.map(template, (found) =>
          Invoice.guards.Draft(found) ? found.content : draftContentOf(found),
        ),
      )}
    />
  );
};

const OpenInvoice = ({ id }: { readonly id: InvoiceId }) => {
  const invoiceAtom = invoice(id);
  const result = useCachedAtomValue(invoiceAtom);
  const profileResult = useCachedAtomValue(taxpayerProfile);
  const refresh = useAtomRefresh(invoiceAtom);
  const [searchParams] = useSearchParams();
  const [today] = useState(localToday);
  const [editedVersion, setEditedVersion] = useState<string | undefined>(undefined);

  const found = Option.getOrUndefined(AsyncResult.value(result));
  const missing = Option.exists(AsyncResult.error(result), isInvoiceNotFound);
  const profile = Option.getOrUndefined(AsyncResult.value(profileResult));
  const templateId = searchParams.get(SIMILAR_TO_PARAM);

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

  if (found !== undefined && !Invoice.guards.Draft(found)) {
    return Invoice.guards.Accepted(found) ? (
      <AcceptedInvoice invoice={found} />
    ) : (
      <InvoiceProgress invoice={found} />
    );
  }

  const version = found === undefined ? "new" : `${String(found.revision)}`;

  const composer: ComposerProps = {
    id,
    draft: found,
    profile,
    today,
    onEdited: () => {
      setEditedVersion((current) => current ?? version);
    },
  };

  return isInvoiceId(templateId) ? (
    <SimilarInvoiceComposer key={editedVersion ?? version} templateId={templateId} {...composer} />
  ) : (
    <InvoiceComposer key={editedVersion ?? version} {...composer} />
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
