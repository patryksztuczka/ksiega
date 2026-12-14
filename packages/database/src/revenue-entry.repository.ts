import { RevenueEntryStore } from "@ksiega/core/accounting";
import type { BookInvoiceRevenue, InsertRevenueEntry } from "@ksiega/core/accounting";
import { InvoiceId } from "@ksiega/domain/accounting/invoice";
import {
  CurrencyCode,
  ExchangeRateScaled,
  Grosze,
  IsoDate,
  LumpSumRate,
} from "@ksiega/domain/accounting/money";
import { CountryCode } from "@ksiega/domain/accounting/postal-address";
import {
  CounterpartyTaxId,
  DocumentNumber,
  EntryNotes,
  ForeignCurrencyBasis,
  KsefNumber,
  RevenueEntry,
  RevenueEntryId,
} from "@ksiega/domain/accounting/revenue-entry";
import type { RevenueEntryPatch } from "@ksiega/domain/accounting/revenue-entry";
import { UserId } from "@ksiega/domain/identity/user";
import { Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { GroszeFromSql } from "./sql-bigint.ts";

const RevenueEntryRow = Schema.Struct({
  id: RevenueEntryId,
  entryDate: IsoDate,
  revenueDate: IsoDate,
  documentNumber: DocumentNumber,
  ksefNumber: Schema.NullOr(KsefNumber),
  counterpartyCountryCode: Schema.NullOr(CountryCode),
  counterpartyTaxId: Schema.NullOr(CounterpartyTaxId),
  amountGrosze: GroszeFromSql,
  lumpSumRate: LumpSumRate,
  notes: Schema.NullOr(EntryNotes),
  originalCurrency: Schema.NullOr(CurrencyCode),
  originalAmountMinor: Schema.NullOr(GroszeFromSql),
  exchangeRateScaled: Schema.NullOr(ExchangeRateScaled),
  exchangeRateTable: Schema.NullOr(Schema.String),
  exchangeRateDate: Schema.NullOr(IsoDate),
  createdAt: Schema.DateTimeUtcFromDate,
});

const InsertRevenueRow = Schema.Struct({
  ownerId: UserId,
  entryDate: IsoDate,
  revenueDate: IsoDate,
  documentNumber: DocumentNumber,
  ksefNumber: Schema.NullOr(KsefNumber),
  counterpartyCountryCode: Schema.NullOr(CountryCode),
  counterpartyTaxId: Schema.NullOr(CounterpartyTaxId),
  amountGrosze: Grosze,
  lumpSumRate: LumpSumRate,
  notes: Schema.NullOr(EntryNotes),
  originalCurrency: Schema.NullOr(CurrencyCode),
  originalAmountMinor: Schema.NullOr(Grosze),
  exchangeRateScaled: Schema.NullOr(ExchangeRateScaled),
  exchangeRateTable: Schema.NullOr(Schema.String),
  exchangeRateDate: Schema.NullOr(IsoDate),
  createdAt: Schema.DateTimeUtcFromDate,
});

const BookInvoiceRow = Schema.Struct({
  ...InsertRevenueRow.fields,
  invoiceId: InvoiceId,
  ksefNumber: KsefNumber,
});

const DateRangeRequest = Schema.Struct({
  ownerId: UserId,
  dateFrom: IsoDate,
  dateTo: IsoDate,
});

const OwnedEntryRequest = Schema.Struct({
  ownerId: UserId,
  id: RevenueEntryId,
});

const ExistingKsefRequest = Schema.Struct({
  ownerId: UserId,
  ksefNumbers: Schema.Array(KsefNumber),
});

const PatchColumnsSchema = Schema.Struct({
  entryDate: Schema.optional(IsoDate),
  revenueDate: Schema.optional(IsoDate),
  documentNumber: Schema.optional(DocumentNumber),
  ksefNumber: Schema.optional(Schema.NullOr(KsefNumber)),
  counterpartyCountryCode: Schema.optional(Schema.NullOr(CountryCode)),
  counterpartyTaxId: Schema.optional(Schema.NullOr(CounterpartyTaxId)),
  amountGrosze: Schema.optional(Grosze),
  lumpSumRate: Schema.optional(LumpSumRate),
  notes: Schema.optional(Schema.NullOr(EntryNotes)),
  originalCurrency: Schema.optional(Schema.NullOr(CurrencyCode)),
  originalAmountMinor: Schema.optional(Schema.NullOr(Grosze)),
  exchangeRateScaled: Schema.optional(Schema.NullOr(ExchangeRateScaled)),
  exchangeRateTable: Schema.optional(Schema.NullOr(Schema.String)),
  exchangeRateDate: Schema.optional(Schema.NullOr(IsoDate)),
});

const UpdateEntryRequest = Schema.Struct({
  ownerId: UserId,
  id: RevenueEntryId,
  columns: PatchColumnsSchema,
});

const toRevenueEntry = (row: typeof RevenueEntryRow.Type): RevenueEntry => {
  const foreignCurrency =
    row.originalCurrency !== null &&
    row.originalAmountMinor !== null &&
    row.exchangeRateScaled !== null &&
    row.exchangeRateTable !== null &&
    row.exchangeRateDate !== null
      ? new ForeignCurrencyBasis({
          currency: row.originalCurrency,
          originalAmountMinor: row.originalAmountMinor,
          exchangeRateScaled: row.exchangeRateScaled,
          exchangeRateTable: row.exchangeRateTable,
          exchangeRateDate: row.exchangeRateDate,
        })
      : null;

  return new RevenueEntry({
    id: row.id,
    entryDate: row.entryDate,
    revenueDate: row.revenueDate,
    documentNumber: row.documentNumber,
    ksefNumber: row.ksefNumber,
    counterpartyCountryCode: row.counterpartyCountryCode,
    counterpartyTaxId: row.counterpartyTaxId,
    amountGrosze: row.amountGrosze,
    lumpSumRate: row.lumpSumRate,
    notes: row.notes,
    foreignCurrency,
    createdAt: row.createdAt,
  });
};

const toInsertRow = ({
  ownerId,
  entry,
  createdAt,
}: InsertRevenueEntry): typeof InsertRevenueRow.Type => ({
  ownerId,
  entryDate: entry.entryDate,
  revenueDate: entry.revenueDate,
  documentNumber: entry.documentNumber,
  ksefNumber: entry.ksefNumber,
  counterpartyCountryCode: entry.counterpartyCountryCode,
  counterpartyTaxId: entry.counterpartyTaxId,
  amountGrosze: entry.amountGrosze,
  lumpSumRate: entry.lumpSumRate,
  notes: entry.notes,
  originalCurrency: entry.foreignCurrency?.currency ?? null,
  originalAmountMinor: entry.foreignCurrency?.originalAmountMinor ?? null,
  exchangeRateScaled: entry.foreignCurrency?.exchangeRateScaled ?? null,
  exchangeRateTable: entry.foreignCurrency?.exchangeRateTable ?? null,
  exchangeRateDate: entry.foreignCurrency?.exchangeRateDate ?? null,
  createdAt,
});

const toBookInvoiceRow = ({
  ownerId,
  invoiceId,
  entry,
  createdAt,
}: BookInvoiceRevenue): typeof BookInvoiceRow.Type => ({
  ...toInsertRow({ ownerId, entry, createdAt }),
  invoiceId,
  ksefNumber: entry.ksefNumber,
});

interface MutablePatchColumns {
  entryDate?: IsoDate;
  revenueDate?: IsoDate;
  documentNumber?: DocumentNumber;
  ksefNumber?: KsefNumber | null;
  counterpartyCountryCode?: CountryCode | null;
  counterpartyTaxId?: CounterpartyTaxId | null;
  amountGrosze?: Grosze;
  lumpSumRate?: LumpSumRate;
  notes?: EntryNotes | null;
  originalCurrency?: CurrencyCode | null;
  originalAmountMinor?: Grosze | null;
  exchangeRateScaled?: ExchangeRateScaled | null;
  exchangeRateTable?: string | null;
  exchangeRateDate?: IsoDate | null;
}

const toPatchColumns = (patch: RevenueEntryPatch): typeof PatchColumnsSchema.Type => {
  const columns: MutablePatchColumns = {};

  if (patch.entryDate !== undefined) columns.entryDate = patch.entryDate;

  if (patch.revenueDate !== undefined) columns.revenueDate = patch.revenueDate;

  if (patch.documentNumber !== undefined) columns.documentNumber = patch.documentNumber;

  if (patch.ksefNumber !== undefined) columns.ksefNumber = patch.ksefNumber;

  if (patch.counterpartyCountryCode !== undefined) {
    columns.counterpartyCountryCode = patch.counterpartyCountryCode;
  }

  if (patch.counterpartyTaxId !== undefined) columns.counterpartyTaxId = patch.counterpartyTaxId;

  if (patch.amountGrosze !== undefined) columns.amountGrosze = patch.amountGrosze;

  if (patch.lumpSumRate !== undefined) columns.lumpSumRate = patch.lumpSumRate;

  if (patch.notes !== undefined) columns.notes = patch.notes;

  if (patch.foreignCurrency !== undefined) {
    columns.originalCurrency = patch.foreignCurrency?.currency ?? null;
    columns.originalAmountMinor = patch.foreignCurrency?.originalAmountMinor ?? null;
    columns.exchangeRateScaled = patch.foreignCurrency?.exchangeRateScaled ?? null;
    columns.exchangeRateTable = patch.foreignCurrency?.exchangeRateTable ?? null;
    columns.exchangeRateDate = patch.foreignCurrency?.exchangeRateDate ?? null;
  }

  return columns;
};

export const RevenueEntryRepositoryLayer = Layer.effect(
  RevenueEntryStore,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    const findByDateRange = SqlSchema.findAll({
      Request: DateRangeRequest,
      Result: RevenueEntryRow,
      execute: ({ ownerId, dateFrom, dateTo }) => sql`
        select
          "id", "entryDate", "revenueDate", "documentNumber", "ksefNumber",
          "counterpartyCountryCode", "counterpartyTaxId", "amountGrosze", "lumpSumRate", "notes",
          "originalCurrency", "originalAmountMinor", "exchangeRateScaled", "exchangeRateTable",
          "exchangeRateDate", "createdAt"
        from "revenue_entries"
        where "ownerId" = ${ownerId}
          and "revenueDate" >= ${dateFrom}
          and "revenueDate" <= ${dateTo}
        order by "revenueDate", "entryDate", "createdAt", "id"
      `,
    });

    const findExistingKsef = SqlSchema.findAll({
      Request: ExistingKsefRequest,
      Result: Schema.Struct({ ksefNumber: KsefNumber }),
      execute: ({ ownerId, ksefNumbers }) => sql`
        select distinct "ksefNumber"
        from "revenue_entries"
        where "ownerId" = ${ownerId}
          and "ksefNumber" is not null
          and ${sql.in("ksefNumber", ksefNumbers)}
      `,
    });

    const insertRow = SqlSchema.findOne({
      Request: InsertRevenueRow,
      Result: RevenueEntryRow,
      execute: (record) => sql`
        insert into "revenue_entries" ${sql.insert(record)}
        returning
          "id", "entryDate", "revenueDate", "documentNumber", "ksefNumber",
          "counterpartyCountryCode", "counterpartyTaxId", "amountGrosze", "lumpSumRate", "notes",
          "originalCurrency", "originalAmountMinor", "exchangeRateScaled", "exchangeRateTable",
          "exchangeRateDate", "createdAt"
      `,
    });

    const bookInvoiceRow = SqlSchema.findAll({
      Request: BookInvoiceRow,
      Result: Schema.Struct({ id: RevenueEntryId }),
      execute: (row) => sql`
        insert into "revenue_entries" (
          "ownerId", "invoiceId", "entryDate", "revenueDate", "documentNumber", "ksefNumber",
          "counterpartyCountryCode", "counterpartyTaxId", "amountGrosze", "lumpSumRate", "notes",
          "originalCurrency", "originalAmountMinor", "exchangeRateScaled", "exchangeRateTable",
          "exchangeRateDate", "createdAt"
        )
        select
          ${row.ownerId}::text, ${row.invoiceId}::uuid, ${row.entryDate}::text,
          ${row.revenueDate}::text, ${row.documentNumber}::text, ${row.ksefNumber}::text,
          ${row.counterpartyCountryCode}::text, ${row.counterpartyTaxId}::text,
          ${row.amountGrosze}::bigint, ${row.lumpSumRate}::text, ${row.notes}::text,
          ${row.originalCurrency}::text, ${row.originalAmountMinor}::bigint,
          ${row.exchangeRateScaled}::integer, ${row.exchangeRateTable}::text,
          ${row.exchangeRateDate}::text, ${row.createdAt}::timestamptz
        where not exists (
          select 1 from "revenue_entries"
          where "ownerId" = ${row.ownerId} and "ksefNumber" = ${row.ksefNumber}
        )
        on conflict ("invoiceId") where "invoiceId" is not null do nothing
        returning "id"
      `,
    });

    const insertManyRows = SqlSchema.findAll({
      Request: Schema.Array(InsertRevenueRow),
      Result: RevenueEntryRow,
      execute: (records) => sql`
        insert into "revenue_entries" ${sql.insert(records)}
        returning
          "id", "entryDate", "revenueDate", "documentNumber", "ksefNumber",
          "counterpartyCountryCode", "counterpartyTaxId", "amountGrosze", "lumpSumRate", "notes",
          "originalCurrency", "originalAmountMinor", "exchangeRateScaled", "exchangeRateTable",
          "exchangeRateDate", "createdAt"
      `,
    });

    const updateRow = SqlSchema.findOneOption({
      Request: UpdateEntryRequest,
      Result: RevenueEntryRow,
      execute: ({ ownerId, id, columns }) =>
        Object.keys(columns).length === 0
          ? sql`
              select
                "id", "entryDate", "revenueDate", "documentNumber", "ksefNumber",
                "counterpartyCountryCode", "counterpartyTaxId", "amountGrosze", "lumpSumRate", "notes",
                "originalCurrency", "originalAmountMinor", "exchangeRateScaled", "exchangeRateTable",
                "exchangeRateDate", "createdAt"
              from "revenue_entries"
              where "id" = ${id} and "ownerId" = ${ownerId}
            `
          : sql`
              update "revenue_entries" set ${sql.update(columns)}
              where "id" = ${id} and "ownerId" = ${ownerId}
              returning
                "id", "entryDate", "revenueDate", "documentNumber", "ksefNumber",
                "counterpartyCountryCode", "counterpartyTaxId", "amountGrosze", "lumpSumRate", "notes",
                "originalCurrency", "originalAmountMinor", "exchangeRateScaled", "exchangeRateTable",
                "exchangeRateDate", "createdAt"
            `,
    });

    const deleteRow = SqlSchema.findAll({
      Request: OwnedEntryRequest,
      Result: Schema.Struct({ id: RevenueEntryId }),
      execute: ({ ownerId, id }) => sql`
        delete from "revenue_entries" where "id" = ${id} and "ownerId" = ${ownerId} returning "id"
      `,
    });

    return RevenueEntryStore.of({
      listByOwnerAndYear: (ownerId, year) =>
        findByDateRange({
          ownerId,
          dateFrom: IsoDate.make(`${String(year)}-01-01`),
          dateTo: IsoDate.make(`${String(year)}-12-31`),
        }).pipe(
          Effect.map((rows) => rows.map(toRevenueEntry)),
          Effect.orDie,
        ),
      listByOwnerAndDateRange: (ownerId, dateFrom, dateTo) =>
        findByDateRange({ ownerId, dateFrom, dateTo }).pipe(
          Effect.map((rows) => rows.map(toRevenueEntry)),
          Effect.orDie,
        ),
      listExistingKsefNumbers: (ownerId, ksefNumbers) =>
        ksefNumbers.length === 0
          ? Effect.succeed(new Set<KsefNumber>())
          : findExistingKsef({ ownerId, ksefNumbers }).pipe(
              Effect.map((rows) => new Set(rows.map((row) => row.ksefNumber))),
              Effect.orDie,
            ),
      insert: (record) =>
        insertRow(toInsertRow(record)).pipe(Effect.map(toRevenueEntry), Effect.orDie),
      bookInvoiceOnce: (record) =>
        bookInvoiceRow(toBookInvoiceRow(record)).pipe(Effect.asVoid, Effect.orDie),
      insertMany: (records) =>
        records.length === 0
          ? Effect.succeed([])
          : insertManyRows(records.map(toInsertRow)).pipe(
              Effect.map((rows) => rows.map(toRevenueEntry)),
              Effect.orDie,
            ),
      update: (ownerId, id, patch) =>
        updateRow({ ownerId, id, columns: toPatchColumns(patch) }).pipe(
          Effect.map(Option.map(toRevenueEntry)),
          Effect.orDie,
        ),
      remove: (ownerId, id) =>
        deleteRow({ ownerId, id }).pipe(
          Effect.map((rows) => rows.length > 0),
          Effect.orDie,
        ),
    });
  }),
);
