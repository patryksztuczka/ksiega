import type { InvoiceId } from "@ksiega/domain/accounting/invoice";
import type { IsoDate } from "@ksiega/domain/accounting/money";
import type {
  KsefNumber,
  NewRevenueEntry,
  RevenueEntry,
  RevenueEntryId,
  RevenueEntryPatch,
} from "@ksiega/domain/accounting/revenue-entry";
import type { TaxYear } from "@ksiega/domain/accounting/zus-payment";
import type { UserId } from "@ksiega/domain/identity/user";
import { Context } from "effect";
import type { DateTime, Effect, Option } from "effect";

export interface InsertRevenueEntry {
  readonly ownerId: UserId;
  readonly entry: NewRevenueEntry;
  readonly createdAt: DateTime.Utc;
}

export interface BookInvoiceRevenue {
  readonly ownerId: UserId;
  readonly invoiceId: InvoiceId;
  readonly entry: NewRevenueEntry & { readonly ksefNumber: KsefNumber };
  readonly createdAt: DateTime.Utc;
}

export interface RevenueEntryStoreApi {
  readonly listByOwnerAndYear: (
    ownerId: UserId,
    year: TaxYear,
  ) => Effect.Effect<ReadonlyArray<RevenueEntry>>;
  readonly listByOwnerAndDateRange: (
    ownerId: UserId,
    dateFrom: IsoDate,
    dateTo: IsoDate,
  ) => Effect.Effect<ReadonlyArray<RevenueEntry>>;
  readonly listExistingKsefNumbers: (
    ownerId: UserId,
    ksefNumbers: ReadonlyArray<KsefNumber>,
  ) => Effect.Effect<ReadonlySet<KsefNumber>>;
  readonly insert: (record: InsertRevenueEntry) => Effect.Effect<RevenueEntry>;
  readonly bookInvoiceOnce: (record: BookInvoiceRevenue) => Effect.Effect<void>;
  readonly insertMany: (
    records: ReadonlyArray<InsertRevenueEntry>,
  ) => Effect.Effect<ReadonlyArray<RevenueEntry>>;
  readonly update: (
    ownerId: UserId,
    id: RevenueEntryId,
    patch: RevenueEntryPatch,
  ) => Effect.Effect<Option.Option<RevenueEntry>>;
  readonly remove: (ownerId: UserId, id: RevenueEntryId) => Effect.Effect<boolean>;
}

export class RevenueEntryStore extends Context.Service<RevenueEntryStore, RevenueEntryStoreApi>()(
  "ksiega/core/accounting/RevenueEntryStore",
) {}
