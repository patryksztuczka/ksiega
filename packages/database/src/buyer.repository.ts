import { BuyerStore } from "@ksiega/core/accounting";
import type { UpsertBuyer } from "@ksiega/core/accounting";
import {
  Buyer,
  BuyerId,
  BuyerName,
  BuyerTaxIdentifier,
  EuVatNumber,
} from "@ksiega/domain/accounting/buyer";
import {
  City,
  CountryCode,
  PostalAddress,
  PostalCode,
  Street,
} from "@ksiega/domain/accounting/postal-address";
import { CounterpartyTaxId } from "@ksiega/domain/accounting/revenue-entry";
import { ContactEmail, Nip } from "@ksiega/domain/accounting/taxpayer-profile";
import { UserId } from "@ksiega/domain/identity/user";
import { Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const buyerColumns = {
  id: BuyerId,
  name: BuyerName,
  countryCode: CountryCode,
  street: Street,
  postalCode: PostalCode,
  city: City,
  email: Schema.NullOr(ContactEmail),
  updatedAt: Schema.DateTimeUtcFromDate,
} as const;

const BuyerRow = Schema.Union([
  Schema.Struct({ ...buyerColumns, taxIdKind: Schema.Literal("polish_nip"), taxIdValue: Nip }),
  Schema.Struct({ ...buyerColumns, taxIdKind: Schema.Literal("eu_vat"), taxIdValue: EuVatNumber }),
  Schema.Struct({
    ...buyerColumns,
    taxIdKind: Schema.Literal("foreign"),
    taxIdValue: CounterpartyTaxId,
  }),
  Schema.Struct({ ...buyerColumns, taxIdKind: Schema.Literal("none"), taxIdValue: Schema.Null }),
]);

type BuyerRow = typeof BuyerRow.Type;

const UpsertBuyerRow = Schema.Struct({ ownerId: UserId, row: BuyerRow });

const OwnedBuyerRequest = Schema.Struct({ ownerId: UserId, id: BuyerId });

const taxIdentifierOf = (row: BuyerRow): BuyerTaxIdentifier => {
  switch (row.taxIdKind) {
    case "polish_nip": {
      return BuyerTaxIdentifier.cases.PolishNip.make({ nip: row.taxIdValue });
    }

    case "eu_vat": {
      return BuyerTaxIdentifier.cases.EuVat.make({ number: row.taxIdValue });
    }

    case "foreign": {
      return BuyerTaxIdentifier.cases.Foreign.make({ value: row.taxIdValue });
    }

    case "none": {
      return BuyerTaxIdentifier.cases.None.make({});
    }
  }
};

const toBuyer = (row: BuyerRow) =>
  new Buyer({
    id: row.id,
    name: row.name,
    taxIdentifier: taxIdentifierOf(row),
    address: new PostalAddress({
      countryCode: row.countryCode,
      street: row.street,
      postalCode: row.postalCode,
      city: row.city,
    }),
    email: row.email,
    updatedAt: row.updatedAt,
  });

type TaxIdColumns = {
  [Row in BuyerRow as Row["taxIdKind"]]: Pick<Row, "taxIdKind" | "taxIdValue">;
}[BuyerRow["taxIdKind"]];

const taxIdColumnsOf = (taxIdentifier: BuyerTaxIdentifier): TaxIdColumns =>
  BuyerTaxIdentifier.match<TaxIdColumns>(taxIdentifier, {
    PolishNip: ({ nip }) => ({ taxIdKind: "polish_nip", taxIdValue: nip }),
    EuVat: ({ number }) => ({ taxIdKind: "eu_vat", taxIdValue: number }),
    Foreign: ({ value }) => ({ taxIdKind: "foreign", taxIdValue: value }),
    None: () => ({ taxIdKind: "none", taxIdValue: null }),
  });

const toBuyerRow = ({ buyer, updatedAt }: UpsertBuyer): BuyerRow => ({
  id: buyer.id,
  name: buyer.name,
  countryCode: buyer.address.countryCode,
  street: buyer.address.street,
  postalCode: buyer.address.postalCode,
  city: buyer.address.city,
  email: buyer.email,
  updatedAt,
  ...taxIdColumnsOf(buyer.taxIdentifier),
});

export const BuyerRepositoryLayer = Layer.effect(
  BuyerStore,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    const findByOwner = SqlSchema.findAll({
      Request: UserId,
      Result: BuyerRow,
      execute: (ownerId) => sql`
        select
          "id", "name", "taxIdKind", "taxIdValue", "countryCode", "street", "postalCode", "city",
          "email", "updatedAt"
        from "buyers"
        where "ownerId" = ${ownerId}
        order by lower("name"), "name", "id"
      `,
    });

    const upsertRow = SqlSchema.findOneOption({
      Request: UpsertBuyerRow,
      Result: BuyerRow,
      execute: ({ ownerId, row }) => sql`
        insert into "buyers" ${sql.insert({ ownerId, ...row })}
        on conflict ("id") do update set
          "name" = excluded."name",
          "taxIdKind" = excluded."taxIdKind",
          "taxIdValue" = excluded."taxIdValue",
          "countryCode" = excluded."countryCode",
          "street" = excluded."street",
          "postalCode" = excluded."postalCode",
          "city" = excluded."city",
          "email" = excluded."email",
          "updatedAt" = excluded."updatedAt"
        where "buyers"."ownerId" = excluded."ownerId"
        returning
          "id", "name", "taxIdKind", "taxIdValue", "countryCode", "street", "postalCode", "city",
          "email", "updatedAt"
      `,
    });

    const deleteRow = SqlSchema.findAll({
      Request: OwnedBuyerRequest,
      Result: Schema.Struct({ id: BuyerId }),
      execute: ({ ownerId, id }) => sql`
        delete from "buyers" where "id" = ${id} and "ownerId" = ${ownerId} returning "id"
      `,
    });

    return BuyerStore.of({
      listByOwner: (ownerId) =>
        findByOwner(ownerId).pipe(
          Effect.map((rows) => rows.map(toBuyer)),
          Effect.orDie,
        ),
      upsert: (record) =>
        upsertRow({ ownerId: record.ownerId, row: toBuyerRow(record) }).pipe(
          Effect.map(Option.map(toBuyer)),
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
