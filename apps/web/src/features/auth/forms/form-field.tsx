import { Field } from "@ksiega/ui/components/field";
import { Input } from "@ksiega/ui/components/input";
import type { ComponentProps } from "react";

export const FormField = ({
  label,
  error,
  id,
  ...input
}: ComponentProps<"input"> & {
  readonly id: string;
  readonly label: string;
  readonly error: string | undefined;
}) => (
  <Field label={label} htmlFor={id} error={error}>
    <Input
      id={id}
      className="h-11"
      aria-invalid={error === undefined ? undefined : true}
      {...input}
    />
  </Field>
);
