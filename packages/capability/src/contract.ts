import type { Schema } from "effect";

export interface Annotations {
  readonly readOnly: boolean;
  readonly destructive: boolean;
  readonly idempotent: boolean;
  readonly openWorld: boolean;
}

export type PlainSchema = Schema.Top & {
  readonly DecodingServices: never;
  readonly EncodingServices: never;
};

export type InputSchema = Schema.Struct<Record<string, PlainSchema>>;

export interface Contract<
  Name extends string,
  Input extends InputSchema,
  Output extends PlainSchema,
  Failure extends PlainSchema,
> {
  readonly name: Name;
  readonly title: string;
  readonly description: string;
  readonly input: Input;
  readonly output: Output;
  readonly failure: Failure;
  readonly annotations: Annotations;
}

export type AnyContract = Contract<string, InputSchema, PlainSchema, PlainSchema>;

export type NameOf<C> = C extends { readonly name: infer Name extends string } ? Name : never;

export type InputOf<C> = C extends { readonly input: infer Input extends InputSchema }
  ? Input
  : never;

export type OutputOf<C> = C extends { readonly output: infer Output extends PlainSchema }
  ? Output
  : never;

export type FailureOf<C> = C extends { readonly failure: infer Failure extends PlainSchema }
  ? Failure
  : never;

export type DecodedInput = Schema.Struct.Type<Record<string, PlainSchema>>;

export interface DefineContractOptions<
  Input extends InputSchema,
  Output extends PlainSchema,
  Failure extends PlainSchema,
> {
  readonly title: string;
  readonly description: string;
  readonly input: Input;
  readonly output: Output;
  readonly failure: Failure;
  readonly annotations?: Partial<Annotations> | undefined;
}

const defaultAnnotations: Annotations = {
  readOnly: false,
  destructive: false,
  idempotent: false,
  openWorld: false,
};

export const defineContract = <
  const Name extends string,
  Input extends InputSchema,
  Output extends PlainSchema,
  Failure extends PlainSchema,
>(
  name: Name,
  options: DefineContractOptions<Input, Output, Failure>,
): Contract<Name, Input, Output, Failure> => ({
  name,
  title: options.title,
  description: options.description,
  input: options.input,
  output: options.output,
  failure: options.failure,
  annotations: { ...defaultAnnotations, ...options.annotations },
});
