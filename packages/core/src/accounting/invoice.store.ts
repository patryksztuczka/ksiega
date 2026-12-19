import type { InvoiceNumberTakenError } from "@ksiega/domain/accounting/accounting.errors";
import type { BuyerId } from "@ksiega/domain/accounting/buyer";
import type {
  Invoice,
  InvoiceBooking,
  InvoiceDocument,
  InvoiceDraft,
  InvoiceDraftContent,
  InvoiceId,
  InvoiceRejection,
  KsefSubmission,
} from "@ksiega/domain/accounting/invoice";
import type { KsefEnvironment } from "@ksiega/domain/accounting/ksef";
import type { IsoDate } from "@ksiega/domain/accounting/money";
import type { DocumentNumber, KsefNumber } from "@ksiega/domain/accounting/revenue-entry";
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

export interface FreezeInvoice {
  readonly ownerId: UserId;
  readonly id: InvoiceId;
  readonly revision: number;
  readonly document: InvoiceDocument;
  readonly booking: InvoiceBooking;
  readonly xml: string;
  readonly ksefEnvironment: KsefEnvironment;
  readonly now: DateTime.Utc;
}

export interface ClaimInvoiceSubmission {
  readonly ownerId: UserId;
  readonly id: InvoiceId;
  readonly now: DateTime.Utc;
  readonly staleBefore: DateTime.Utc;
}

export interface RecordInvoiceSubmission {
  readonly ownerId: UserId;
  readonly id: InvoiceId;
  readonly submission: KsefSubmission;
}

export interface RecordInvoiceFailure {
  readonly ownerId: UserId;
  readonly id: InvoiceId;
  readonly reason: string;
}

export interface AcceptInvoice {
  readonly ownerId: UserId;
  readonly id: InvoiceId;
  readonly ksefNumber: KsefNumber;
  readonly acceptedAt: DateTime.Utc;
}

export interface RejectInvoice {
  readonly ownerId: UserId;
  readonly id: InvoiceId;
  readonly content: InvoiceDraftContent;
  readonly rejection: InvoiceRejection;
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
  readonly findXml: (ownerId: UserId, id: InvoiceId) => Effect.Effect<Option.Option<string>>;
  readonly latestNumber: (ownerId: UserId) => Effect.Effect<Option.Option<DocumentNumber>>;
  readonly statsByBuyer: (
    ownerId: UserId,
  ) => Effect.Effect<ReadonlyMap<BuyerId, BuyerInvoiceStats>>;
  readonly saveDraft: (record: UpsertInvoiceDraft) => Effect.Effect<Option.Option<InvoiceDraft>>;
  readonly removeDraft: (ownerId: UserId, id: InvoiceId) => Effect.Effect<boolean>;
  readonly freeze: (
    record: FreezeInvoice,
  ) => Effect.Effect<Option.Option<Invoice>, InvoiceNumberTakenError>;
  readonly claimSubmission: (claim: ClaimInvoiceSubmission) => Effect.Effect<Option.Option<string>>;
  readonly recordSubmission: (
    record: RecordInvoiceSubmission,
  ) => Effect.Effect<Option.Option<Invoice>>;
  readonly recordFailure: (record: RecordInvoiceFailure) => Effect.Effect<Option.Option<Invoice>>;
  readonly accept: (record: AcceptInvoice) => Effect.Effect<Option.Option<Invoice>>;
  readonly reject: (record: RejectInvoice) => Effect.Effect<Option.Option<Invoice>>;
}

export class InvoiceStore extends Context.Service<InvoiceStore, InvoiceStoreApi>()(
  "ksiega/core/accounting/InvoiceStore",
) {}
