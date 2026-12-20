import { Schema } from "effect";

const Email = Schema.Trim.pipe(
  Schema.decodeTo(Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/))),
);

export const EmailForm = Schema.Struct({ email: Email });

export type EmailFormValues = typeof EmailForm.Encoded;

export type EmailInput = typeof EmailForm.Type;
