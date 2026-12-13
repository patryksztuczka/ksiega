import { Schema } from "effect";

export class KsefAuthPendingError extends Schema.TaggedError<
  KsefAuthPendingError,
  { readonly brand: unique symbol }
>()("KsefAuthPendingError", { code: Schema.Int }) {}
