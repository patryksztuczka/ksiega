import { InvoiceStore } from "@ksiega/core/accounting";
import { InvoiceNumberTakenError } from "@ksiega/domain/accounting/accounting.errors";
import { BuyerId } from "@ksiega/domain/accounting/buyer";
import {
  Invoice,
  InvoiceBooking,
  InvoiceDocument,
  InvoiceDraftContent,
  InvoiceId,
  InvoiceRejection,
} from "@ksiega/domain/accounting/invoice";
import { KsefEnvironment } from "@ksiega/domain/accounting/ksef";
import { IsoDate } from "@ksiega/domain/accounting/money";
import { DocumentNumber, KsefNumber } from "@ksiega/domain/accounting/revenue-entry";
import { UserId } from "@ksiega/domain/identity/user";
import { Effect, Layer, Option, Predicate, Schema, Struct } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import type { SqlError } from "effect/sql";

const DraftColumn = InvoiceDraftContent.mapFields(Struct.omit(["buyerId"]));

const common = { id: InvoiceId, buyerId: Schema.NullOr(BuyerId) } as const;

const frozenColumns = {
  ...common,
  document: InvoiceDocument,
  booking: InvoiceBooking,
  ksefEnvironment: KsefEnvironment,
  frozenAt: Schema.DateTimeUtcFromDate,
} as const;

const InvoiceRow = Schema.Union([
  Schema.Struct({
    status: Schema.Literal("draft"),
    ...common,
    revision: Schema.Int,
    draft: DraftColumn,
    rejection: Schema.NullOr(InvoiceRejection),
    updatedAt: Schema.DateTimeUtcFromDate,
  }),
  Schema.Struct({
    status: Schema.Literal("sending"),
    ...frozenColumns,
    lastFailure: Schema.NullOr(Schema.String),
  }),
  Schema.Struct({
    status: Schema.Literal("processing"),
    ...frozenColumns,
    lastFailure: Schema.NullOr(Schema.String),
    ksefSessionReference: Schema.NonEmptyString,
    ksefInvoiceReference: Schema.NonEmptyString,
    submittedAt: Schema.DateTimeUtcFromDate,
  }),
  Schema.Struct({
    status: Schema.Literal("accepted"),
    ...frozenColumns,
    ksefNumber: KsefNumber,
    acceptedAt: Schema.DateTimeUtcFromDate,
  }),
]);

type InvoiceRow = typeof InvoiceRow.Type;

const OwnedInvoiceRequest = Schema.Struct({ ownerId: UserId, id: InvoiceId });

const YearRequest = Schema.Struct({ ownerId: UserId, yearStart: IsoDate, yearEnd: IsoDate });

const SaveDraftRequest = Schema.Struct({
  ownerId: UserId,
  id: InvoiceId,
  buyerId: Schema.NullOr(BuyerId),
  draft: Schema.fromJsonString(DraftColumn),
  now: Schema.DateTimeUtcFromDate,
});

const FreezeRequest = Schema.Struct({
  ownerId: UserId,
  id: InvoiceId,
  revision: Schema.Int,
  document: Schema.fromJsonString(InvoiceDocument),
  booking: Schema.fromJsonString(InvoiceBooking),
  xml: Schema.String,
  ksefEnvironment: KsefEnvironment,
  now: Schema.DateTimeUtcFromDate,
});

const ClaimSubmissionRequest = Schema.Struct({
  ownerId: UserId,
  id: InvoiceId,
  now: Schema.DateTimeUtcFromDate,
  staleBefore: Schema.DateTimeUtcFromDate,
});

const RecordSubmissionRequest = Schema.Struct({
  ownerId: UserId,
  id: InvoiceId,
  sessionReference: Schema.NonEmptyString,
  invoiceReference: Schema.NonEmptyString,
  submittedAt: Schema.DateTimeUtcFromDate,
});

const RecordFailureRequest = Schema.Struct({
  ownerId: UserId,
  id: InvoiceId,
  reason: Schema.String,
});

const AcceptRequest = Schema.Struct({
  ownerId: UserId,
  id: InvoiceId,
  ksefNumber: KsefNumber,
  acceptedAt: Schema.DateTimeUtcFromDate,
});

const RejectRequest = Schema.Struct({
  ownerId: UserId,
  id: InvoiceId,
  buyerId: Schema.NullOr(BuyerId),
  draft: Schema.fromJsonString(DraftColumn),
  rejection: Schema.fromJsonString(InvoiceRejection),
  rejectedAt: Schema.DateTimeUtcFromDate,
});

const SENT_NUMBER_INDEX = "invoices_ownerId_number_sent_idx";

const isSentNumberTaken = ({ reason }: SqlError.SqlError): boolean =>
  Predicate.isTagged(reason, "UniqueViolation") && reason.constraint === SENT_NUMBER_INDEX;

const BuyerStatsRow = Schema.Struct({
  buyerId: BuyerId,
  invoiceCount: Schema.Int,
  lastInvoiceDate: IsoDate,
});

const toInvoice = (row: InvoiceRow): Invoice => {
  switch (row.status) {
    case "draft": {
      return Invoice.cases.Draft.make({
        id: row.id,
        revision: row.revision,
        content: { ...row.draft, buyerId: row.buyerId },
        rejection: row.rejection,
        updatedAt: row.updatedAt,
      });
    }

    case "sending": {
      return Invoice.cases.Sending.make({
        id: row.id,
        buyerId: row.buyerId,
        document: row.document,
        booking: row.booking,
        ksefEnvironment: row.ksefEnvironment,
        frozenAt: row.frozenAt,
        lastFailure: row.lastFailure,
      });
    }

    case "processing": {
      return Invoice.cases.Processing.make({
        id: row.id,
        buyerId: row.buyerId,
        document: row.document,
        booking: row.booking,
        ksefEnvironment: row.ksefEnvironment,
        frozenAt: row.frozenAt,
        lastFailure: row.lastFailure,
        submission: {
          sessionReference: row.ksefSessionReference,
          invoiceReference: row.ksefInvoiceReference,
          submittedAt: row.submittedAt,
        },
      });
    }

    case "accepted": {
      return Invoice.cases.Accepted.make({
        id: row.id,
        buyerId: row.buyerId,
        document: row.document,
        booking: row.booking,
        ksefEnvironment: row.ksefEnvironment,
        frozenAt: row.frozenAt,
        ksefNumber: row.ksefNumber,
        acceptedAt: row.acceptedAt,
      });
    }
  }
};

export const InvoiceRepositoryLayer = Layer.effect(
  InvoiceStore,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    const columns = sql`
      "id", "status", "revision", "buyerId", "draft", "rejection", "document", "booking",
      "ksefEnvironment", "frozenAt", "lastFailure", "ksefSessionReference", "ksefInvoiceReference",
      "submittedAt", "ksefNumber", "acceptedAt", "updatedAt"
    `;

    const findRow = SqlSchema.findOneOption({
      Request: OwnedInvoiceRequest,
      Result: InvoiceRow,
      execute: ({ ownerId, id }) => sql`
        select ${columns} from "invoices" where "id" = ${id} and "ownerId" = ${ownerId}
      `,
    });

    const findByYear = SqlSchema.findAll({
      Request: YearRequest,
      Result: InvoiceRow,
      execute: ({ ownerId, yearStart, yearEnd }) => sql`
        select ${columns} from "invoices"
        where "ownerId" = ${ownerId}
          and (
            "status" <> 'accepted'
            or ("document" ->> 'issueDate') between ${yearStart} and ${yearEnd}
          )
        order by
          ("status" = 'accepted'),
          coalesce("document" ->> 'issueDate', "draft" ->> 'issueDate') desc nulls first,
          "updatedAt" desc,
          "id"
      `,
    });

    const findLatestNumber = SqlSchema.findOneOption({
      Request: UserId,
      Result: Schema.Struct({ number: DocumentNumber }),
      execute: (ownerId) => sql`
        select coalesce("document" ->> 'number', "draft" ->> 'number') as "number"
        from "invoices"
        where "ownerId" = ${ownerId}
          and coalesce("document" ->> 'number', "draft" ->> 'number') is not null
        order by
          coalesce("document" ->> 'issueDate', "draft" ->> 'issueDate') desc nulls last,
          "createdAt" desc,
          "id"
        limit 1
      `,
    });

    const findStatsByBuyer = SqlSchema.findAll({
      Request: UserId,
      Result: BuyerStatsRow,
      execute: (ownerId) => sql`
        select
          "buyerId",
          count(*)::integer as "invoiceCount",
          max("document" ->> 'issueDate') as "lastInvoiceDate"
        from "invoices"
        where "ownerId" = ${ownerId} and "buyerId" is not null and "status" <> 'draft'
        group by "buyerId"
      `,
    });

    const upsertDraft = SqlSchema.findOneOption({
      Request: SaveDraftRequest,
      Result: InvoiceRow,
      execute: ({ ownerId, id, buyerId, draft, now }) => sql`
        insert into "invoices" ("id", "ownerId", "status", "buyerId", "draft", "createdAt", "updatedAt")
        values (
          ${id}, ${ownerId}, 'draft',
          (select "id" from "buyers" where "id" = ${buyerId} and "ownerId" = ${ownerId}),
          ${draft}::jsonb, ${now}, ${now}
        )
        on conflict ("id") do update set
          "draft" = excluded."draft",
          "buyerId" = excluded."buyerId",
          "updatedAt" = excluded."updatedAt",
          "revision" = "invoices"."revision" + 1
        where "invoices"."ownerId" = excluded."ownerId"
          and "invoices"."status" = 'draft'
          and ("invoices"."draft", "invoices"."buyerId")
            is distinct from (excluded."draft", excluded."buyerId")
        returning ${columns}
      `,
    });

    const deleteDraft = SqlSchema.findAll({
      Request: OwnedInvoiceRequest,
      Result: Schema.Struct({ id: InvoiceId }),
      execute: ({ ownerId, id }) => sql`
        delete from "invoices"
        where "id" = ${id} and "ownerId" = ${ownerId} and "status" = 'draft'
        returning "id"
      `,
    });

    const findXmlRow = SqlSchema.findOneOption({
      Request: OwnedInvoiceRequest,
      Result: Schema.Struct({ xml: Schema.String }),
      execute: ({ ownerId, id }) => sql`
        select "xml" from "invoices"
        where "id" = ${id} and "ownerId" = ${ownerId} and "xml" is not null
      `,
    });

    const freezeDraft = SqlSchema.findOneOption({
      Request: FreezeRequest,
      Result: InvoiceRow,
      execute: ({ ownerId, id, revision, document, booking, xml, ksefEnvironment, now }) => sql`
        update "invoices" set
          "status" = 'sending',
          "draft" = null,
          "rejection" = null,
          "document" = ${document}::jsonb,
          "booking" = ${booking}::jsonb,
          "xml" = ${xml},
          "ksefEnvironment" = ${ksefEnvironment},
          "frozenAt" = ${now},
          "updatedAt" = ${now}
        where "id" = ${id} and "ownerId" = ${ownerId}
          and "status" = 'draft' and "revision" = ${revision}
        returning ${columns}
      `,
    });

    const claimSending = SqlSchema.findOneOption({
      Request: ClaimSubmissionRequest,
      Result: Schema.Struct({ xml: Schema.String }),
      execute: ({ ownerId, id, now, staleBefore }) => sql`
        update "invoices" set "submissionClaimedAt" = ${now}
        where "id" = ${id} and "ownerId" = ${ownerId} and "status" = 'sending'
          and ("submissionClaimedAt" is null or "submissionClaimedAt" < ${staleBefore})
        returning "xml"
      `,
    });

    const markSubmitted = SqlSchema.findOneOption({
      Request: RecordSubmissionRequest,
      Result: InvoiceRow,
      execute: ({ ownerId, id, sessionReference, invoiceReference, submittedAt }) => sql`
        update "invoices" set
          "status" = 'processing',
          "ksefSessionReference" = ${sessionReference},
          "ksefInvoiceReference" = ${invoiceReference},
          "submittedAt" = ${submittedAt},
          "lastFailure" = null,
          "updatedAt" = ${submittedAt}
        where "id" = ${id} and "ownerId" = ${ownerId} and "status" = 'sending'
        returning ${columns}
      `,
    });

    const markFailed = SqlSchema.findOneOption({
      Request: RecordFailureRequest,
      Result: InvoiceRow,
      execute: ({ ownerId, id, reason }) => sql`
        update "invoices" set "lastFailure" = ${reason}
        where "id" = ${id} and "ownerId" = ${ownerId} and "status" in ('sending', 'processing')
        returning ${columns}
      `,
    });

    const markAccepted = SqlSchema.findOneOption({
      Request: AcceptRequest,
      Result: InvoiceRow,
      execute: ({ ownerId, id, ksefNumber, acceptedAt }) => sql`
        update "invoices" set
          "status" = 'accepted',
          "ksefNumber" = ${ksefNumber},
          "acceptedAt" = ${acceptedAt},
          "lastFailure" = null,
          "updatedAt" = ${acceptedAt}
        where "id" = ${id} and "ownerId" = ${ownerId} and "status" = 'processing'
        returning ${columns}
      `,
    });

    const reopenDraft = SqlSchema.findOneOption({
      Request: RejectRequest,
      Result: InvoiceRow,
      execute: ({ ownerId, id, buyerId, draft, rejection, rejectedAt }) => sql`
        update "invoices" set
          "status" = 'draft',
          "draft" = ${draft}::jsonb,
          "rejection" = ${rejection}::jsonb,
          "revision" = "revision" + 1,
          "buyerId" = (select "id" from "buyers" where "id" = ${buyerId} and "ownerId" = ${ownerId}),
          "document" = null,
          "booking" = null,
          "xml" = null,
          "ksefEnvironment" = null,
          "frozenAt" = null,
          "submissionClaimedAt" = null,
          "lastFailure" = null,
          "ksefSessionReference" = null,
          "ksefInvoiceReference" = null,
          "submittedAt" = null,
          "updatedAt" = ${rejectedAt}
        where "id" = ${id} and "ownerId" = ${ownerId} and "status" in ('sending', 'processing')
        returning ${columns}
      `,
    });

    const find = (ownerId: UserId, id: InvoiceId) =>
      findRow({ ownerId, id }).pipe(Effect.map(Option.map(toInvoice)));

    return InvoiceStore.of({
      listByOwnerAndYear: (ownerId, year) =>
        findByYear({
          ownerId,
          yearStart: IsoDate.make(`${String(year)}-01-01`),
          yearEnd: IsoDate.make(`${String(year)}-12-31`),
        }).pipe(
          Effect.map((rows) => rows.map(toInvoice)),
          Effect.orDie,
        ),
      find: (ownerId, id) => find(ownerId, id).pipe(Effect.orDie),
      findXml: (ownerId, id) =>
        findXmlRow({ ownerId, id }).pipe(Effect.map(Option.map((row) => row.xml)), Effect.orDie),
      latestNumber: (ownerId) =>
        findLatestNumber(ownerId).pipe(Effect.map(Option.map((row) => row.number)), Effect.orDie),
      statsByBuyer: (ownerId) =>
        findStatsByBuyer(ownerId).pipe(
          Effect.map(
            (rows) =>
              new Map(
                rows.map(({ buyerId, invoiceCount, lastInvoiceDate }) => [
                  buyerId,
                  { invoiceCount, lastInvoiceDate },
                ]),
              ),
          ),
          Effect.orDie,
        ),
      saveDraft: ({ ownerId, id, content: { buyerId, ...draft }, now }) =>
        upsertDraft({ ownerId, id, buyerId, draft, now }).pipe(
          Effect.flatMap(
            Option.match({
              onSome: (row) => Effect.succeedSome(toInvoice(row)),
              onNone: () => find(ownerId, id),
            }),
          ),
          Effect.map(Option.filter(Invoice.guards.Draft)),
          Effect.orDie,
        ),
      removeDraft: (ownerId, id) =>
        deleteDraft({ ownerId, id }).pipe(
          Effect.map((rows) => rows.length > 0),
          Effect.orDie,
        ),
      freeze: (record) =>
        freezeDraft(record).pipe(
          Effect.map(Option.map(toInvoice)),
          Effect.catchTags({
            SqlError: (error) =>
              isSentNumberTaken(error)
                ? Effect.fail(new InvoiceNumberTakenError({ number: record.document.number }))
                : Effect.die(error),
            SchemaError: Effect.die,
          }),
        ),
      claimSubmission: (claim) =>
        claimSending(claim).pipe(Effect.map(Option.map((row) => row.xml)), Effect.orDie),
      recordSubmission: ({ ownerId, id, submission }) =>
        markSubmitted({ ownerId, id, ...submission }).pipe(
          Effect.map(Option.map(toInvoice)),
          Effect.orDie,
        ),
      recordFailure: (record) =>
        markFailed(record).pipe(Effect.map(Option.map(toInvoice)), Effect.orDie),
      accept: (record) =>
        markAccepted(record).pipe(Effect.map(Option.map(toInvoice)), Effect.orDie),
      reject: ({ ownerId, id, content: { buyerId, ...draft }, rejection }) =>
        reopenDraft({
          ownerId,
          id,
          buyerId,
          draft,
          rejection,
          rejectedAt: rejection.rejectedAt,
        }).pipe(Effect.map(Option.map(toInvoice)), Effect.orDie),
    });
  }),
);
