import { Grosze, NonNegativeGrosze } from "@ksiega/domain/accounting/money";
import { Schema, SchemaGetter } from "effect";

const FiniteFromBigInt = Schema.BigInt.pipe(
  Schema.decodeTo(Schema.Finite, {
    decode: SchemaGetter.transform((value) => Number(value)),
    encode: SchemaGetter.transform((value) => BigInt(Math.trunc(value))),
  }),
);

const SqlNumber = Schema.Union([Schema.Finite, Schema.FiniteFromString, FiniteFromBigInt]);

export const GroszeFromSql = SqlNumber.pipe(Schema.decodeTo(Grosze));

export const NonNegativeGroszeFromSql = SqlNumber.pipe(Schema.decodeTo(NonNegativeGrosze));
