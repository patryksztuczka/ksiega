import { ZusPaymentStore } from "@ksiega/core/accounting";
import { IsoDate, NonNegativeGrosze } from "@ksiega/domain/accounting/money";
import { EntryNotes } from "@ksiega/domain/accounting/revenue-entry";
import {
  CalendarMonth,
  TaxYear,
  ZusPayment,
  ZusPaymentId,
} from "@ksiega/domain/accounting/zus-payment";
import { UserId } from "@ksiega/domain/identity/user";
import { Effect, Layer, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { NonNegativeGroszeFromSql } from "./sql-bigint.ts";

const ZusPaymentRow = Schema.Struct({
  id: ZusPaymentId,
  paymentDate: IsoDate,
  contributionYear: TaxYear,
  contributionMonth: CalendarMonth,
  socialGrosze: NonNegativeGroszeFromSql,
  healthGrosze: NonNegativeGroszeFromSql,
  laborFundGrosze: NonNegativeGroszeFromSql,
  notes: Schema.NullOr(EntryNotes),
  createdAt: Schema.DateTimeUtcFromDate,
});

const InsertZusPaymentRow = Schema.Struct({
  ownerId: UserId,
  paymentDate: IsoDate,
  contributionYear: TaxYear,
  contributionMonth: CalendarMonth,
  socialGrosze: NonNegativeGrosze,
  healthGrosze: NonNegativeGrosze,
  laborFundGrosze: NonNegativeGrosze,
  notes: Schema.NullOr(EntryNotes),
  createdAt: Schema.DateTimeUtcFromDate,
});

const ListZusYearRequest = Schema.Struct({
  ownerId: UserId,
  year: TaxYear,
  dateFrom: IsoDate,
  dateTo: IsoDate,
});

const OwnedZusPaymentRequest = Schema.Struct({
  ownerId: UserId,
  id: ZusPaymentId,
});

const toZusPayment = (row: typeof ZusPaymentRow.Type) => new ZusPayment(row);

export const ZusPaymentRepositoryLayer = Layer.effect(
  ZusPaymentStore,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    const findForYear = SqlSchema.findAll({
      Request: ListZusYearRequest,
      Result: ZusPaymentRow,
      execute: ({ ownerId, year, dateFrom, dateTo }) => sql`
        select
          "id", "paymentDate", "contributionYear", "contributionMonth",
          "socialGrosze", "healthGrosze", "laborFundGrosze", "notes", "createdAt"
        from "zus_payments"
        where "ownerId" = ${ownerId}
          and (
            ("paymentDate" >= ${dateFrom} and "paymentDate" <= ${dateTo})
            or "contributionYear" = ${year}
          )
        order by "paymentDate", "contributionYear", "contributionMonth", "createdAt", "id"
      `,
    });

    const insertRow = SqlSchema.findOne({
      Request: InsertZusPaymentRow,
      Result: ZusPaymentRow,
      execute: (record) => sql`
        insert into "zus_payments" ${sql.insert(record)}
        returning
          "id", "paymentDate", "contributionYear", "contributionMonth",
          "socialGrosze", "healthGrosze", "laborFundGrosze", "notes", "createdAt"
      `,
    });

    const deleteRow = SqlSchema.findAll({
      Request: OwnedZusPaymentRequest,
      Result: Schema.Struct({ id: ZusPaymentId }),
      execute: ({ ownerId, id }) => sql`
        delete from "zus_payments" where "id" = ${id} and "ownerId" = ${ownerId} returning "id"
      `,
    });

    return ZusPaymentStore.of({
      listByOwnerForTaxYear: (ownerId, year) =>
        findForYear({
          ownerId,
          year,
          dateFrom: IsoDate.make(`${String(year)}-01-01`),
          dateTo: IsoDate.make(`${String(year)}-12-31`),
        }).pipe(
          Effect.map((rows) => rows.map(toZusPayment)),
          Effect.orDie,
        ),
      insert: ({ ownerId, payment, createdAt }) =>
        insertRow({ ownerId, ...payment, createdAt }).pipe(Effect.map(toZusPayment), Effect.orDie),
      remove: (ownerId, id) =>
        deleteRow({ ownerId, id }).pipe(
          Effect.map((rows) => rows.length > 0),
          Effect.orDie,
        ),
    });
  }),
);
