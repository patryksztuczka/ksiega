import type { BuyerId } from "@ksiega/domain/accounting/buyer";
import type {
  Invoice,
  InvoiceDraft,
  InvoiceDraftContent,
  InvoiceId,
} from "@ksiega/domain/accounting/invoice";
import type { IsoDate } from "@ksiega/domain/accounting/money";
import type { DocumentNumber } from "@ksiega/domain/accounting/revenue-entry";
import type { TaxYear } from "@ksiega/domain/accounting/zus-payment";
import type { UserId } from "@ksiega/domain/identity/user";
import { Context } from "effect";
import type { DateTime, Effect, Option } from "effect";

export interface UpsertInvoiceDraft {
  readonly ownerId: UserId;
  readonly id: InvoiceId;
  readonly content: InvoiceDraftContent;
  readonly now: DateTime.Utc;
}

export interface BuyerInvoiceStats {
  readonly invoiceCount: number;
  readonly lastInvoiceDate: IsoDate;
}

export interface InvoiceStoreApi {
  readonly listByOwnerAndYear: (
    ownerId: UserId,
    year: TaxYear,
  ) => Effect.Effect<ReadonlyArray<Invoice>>;
  readonly find: (ownerId: UserId, id: InvoiceId) => Effect.Effect<Option.Option<Invoice>>;
  readonly latestNumber: (ownerId: UserId) => Effect.Effect<Option.Option<DocumentNumber>>;
  readonly statsByBuyer: (
    ownerId: UserId,
  ) => Effect.Effect<ReadonlyMap<BuyerId, BuyerInvoiceStats>>;
  readonly saveDraft: (record: UpsertInvoiceDraft) => Effect.Effect<Option.Option<InvoiceDraft>>;
  readonly removeDraft: (ownerId: UserId, id: InvoiceId) => Effect.Effect<boolean>;
}

export class InvoiceStore extends Context.Service<InvoiceStore, InvoiceStoreApi>()(
  "ksiega/core/accounting/InvoiceStore",
) {}
