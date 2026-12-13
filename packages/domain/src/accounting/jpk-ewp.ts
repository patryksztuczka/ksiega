import { Schema } from "effect";

import { Grosze, IsoDate } from "./money.ts";

export const JpkPurpose = Schema.Literals(["0", "1", "2"]);

export type JpkPurpose = typeof JpkPurpose.Type;

export const JpkEwpExportRequest = Schema.Struct({
  dateFrom: IsoDate,
  dateTo: IsoDate,
  purpose: JpkPurpose,
});

export type JpkEwpExportRequest = typeof JpkEwpExportRequest.Type;

export class JpkEwpExport extends Schema.Class<JpkEwpExport, { readonly brand: unique symbol }>(
  "JpkEwpExport",
)({
  fileName: Schema.String,
  xml: Schema.String,
  entryCount: Schema.Int,
  totalRevenueGrosze: Grosze,
  generatedAt: Schema.DateTimeUtcFromString,
  warnings: Schema.Array(Schema.String),
}) {}
