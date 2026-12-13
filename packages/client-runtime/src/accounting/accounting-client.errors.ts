import { Schema } from "effect";

export class AccountingUnavailableError extends Schema.TaggedError<
  AccountingUnavailableError,
  { readonly brand: unique symbol }
>()("AccountingUnavailableError", {
  reason: Schema.String,
}) {}
