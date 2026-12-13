import { formatGroszeDecimal, parseDecimalToGrosze } from "@ksiega/domain/accounting/money";
import { ZusPeriodInput, ZusRegime } from "@ksiega/domain/accounting/zus-period";
import { Option, Schema, SchemaTransformation } from "effect";

const EmptyAsNull = Schema.String.pipe(
  Schema.decodeTo(
    Schema.NullOr(Schema.String),
    SchemaTransformation.transform({
      decode: (value) => (value.trim() === "" ? null : value.trim()),
      encode: (value) => value ?? "",
    }),
  ),
);

const PlnAsGrosze = Schema.String.check(
  Schema.isPattern(/^\s*(\d[\d\s]*([.,]\d{1,2})?)?\s*$/u),
).pipe(
  Schema.decodeTo(
    Schema.NullOr(Schema.Finite),
    SchemaTransformation.transform({
      decode: (value) => Option.getOrNull(parseDecimalToGrosze(value)),
      encode: (grosze) => (grosze === null ? "" : formatGroszeDecimal(grosze).replace(".", ",")),
    }),
  ),
);

const malyZusPlusHasBase = Schema.makeFilter((period: ZusPeriodInput) =>
  period.regime !== "maly_zus_plus" ||
  (period.customSocialBaseGrosze !== null && period.customSocialBaseGrosze > 0)
    ? undefined
    : { path: ["customSocialBasePln"], issue: "Mały ZUS Plus needs a contribution base" },
);

const ZusPeriodRow = Schema.Struct({
  regime: ZusRegime,
  startDate: Schema.String,
  endDate: EmptyAsNull,
  voluntarySickness: Schema.Boolean,
  customSocialBasePln: PlnAsGrosze,
})
  .pipe(
    Schema.decodeTo(
      ZusPeriodInput,
      SchemaTransformation.transform({
        decode: ({ customSocialBasePln, ...row }) => ({
          ...row,
          customSocialBaseGrosze: row.regime === "maly_zus_plus" ? customSocialBasePln : null,
        }),
        encode: ({ customSocialBaseGrosze, ...period }) => ({
          ...period,
          customSocialBasePln: customSocialBaseGrosze,
        }),
      }),
    ),
  )
  .check(malyZusPlusHasBase);

type ZusPeriodRowValues = typeof ZusPeriodRow.Encoded;

export const ZusPeriodsForm = Schema.Struct({ periods: Schema.Array(ZusPeriodRow) });

export type ZusPeriodsFormValues = typeof ZusPeriodsForm.Encoded;

export type ZusPeriodsFormInput = typeof ZusPeriodsForm.Type;

export const toZusPeriodRow = (period: ZusPeriodInput): ZusPeriodRowValues => ({
  regime: period.regime,
  startDate: period.startDate,
  endDate: period.endDate ?? "",
  voluntarySickness: period.voluntarySickness,
  customSocialBasePln:
    period.customSocialBaseGrosze === null
      ? ""
      : formatGroszeDecimal(period.customSocialBaseGrosze).replace(".", ","),
});
