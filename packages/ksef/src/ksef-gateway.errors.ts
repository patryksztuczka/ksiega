import { Schema } from "effect";

export class KsefAuthPendingError extends Schema.TaggedError<
  KsefAuthPendingError,
  { readonly brand: unique symbol }
>()("KsefAuthPendingError", { code: Schema.Int }) {}

export class KsefEncryptionError extends Schema.TaggedError<
  KsefEncryptionError,
  { readonly brand: unique symbol }
>()("KsefEncryptionError", { reason: Schema.String }) {}
