import { KsefSubmissionStatus } from "@ksiega/core/accounting";
import { KsefApiError } from "@ksiega/domain/accounting/accounting.errors";
import { KsefNumber } from "@ksiega/domain/accounting/revenue-entry";
import { Option, Result, Schema } from "effect";

import { MISSING_PERMISSIONS_ADVICE, sentence } from "./ksef-http-failure.ts";

export const SessionInvoiceStatusResponse = Schema.Struct({
  ksefNumber: Schema.optional(Schema.NullOr(Schema.String)),
  status: Schema.Struct({
    code: Schema.Int,
    description: Schema.String,
    details: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
    extensions: Schema.optional(
      Schema.NullOr(Schema.Record(Schema.String, Schema.NullOr(Schema.String))),
    ),
  }),
});

type SessionInvoiceStatusResponse = typeof SessionInvoiceStatusResponse.Type;

const PROCESSING_CODES: ReadonlySet<number> = new Set([100, 150]);

const ACCEPTED_CODE = 200;

const DUPLICATE_CODE = 440;

const MISSING_PERMISSION_CODE = 410;

const NOT_PROCESSED_CODES: ReadonlySet<number> = new Set([405, 500, 550]);

export const ksefNumberOf = (value: string | null | undefined): Option.Option<KsefNumber> =>
  Schema.decodeUnknownOption(KsefNumber)(value);

const sessionReferenceOf = (value: string | null | undefined): string | null =>
  value === undefined || value === "" ? null : value;

const rejectionReason = (status: SessionInvoiceStatusResponse["status"]): string => {
  const described = [status.description, ...(status.details ?? [])]
    .filter((part) => part !== "")
    .join(" · ");

  const code = String(status.code);

  if (NOT_PROCESSED_CODES.has(status.code)) {
    return `${sentence(`KSeF nie przetworzył faktury (kod ${code}): ${described}`)} KSeF nie przyjął tej faktury, można ją wysłać ponownie.`;
  }

  if (status.code === MISSING_PERMISSION_CODE) {
    return `${sentence(`KSeF odrzucił fakturę (kod ${code}): ${described}`)} Token KSeF nie ma uprawnienia do wystawiania faktur (InvoiceWrite). ${MISSING_PERMISSIONS_ADVICE}`;
  }

  return sentence(`KSeF odrzucił fakturę (kod ${code}): ${described}`);
};

export const submissionStatusOf = (
  response: SessionInvoiceStatusResponse,
): Result.Result<KsefSubmissionStatus, KsefApiError> => {
  const { status } = response;

  if (PROCESSING_CODES.has(status.code)) {
    return Result.succeed(KsefSubmissionStatus.Processing());
  }

  if (status.code === ACCEPTED_CODE) {
    return Option.match(ksefNumberOf(response.ksefNumber), {
      onNone: () =>
        Result.fail(
          new KsefApiError({
            reason: "KSeF przyjął fakturę (status 200), ale nie zwrócił poprawnego numeru KSeF.",
          }),
        ),
      onSome: (ksefNumber) => Result.succeed(KsefSubmissionStatus.Accepted({ ksefNumber })),
    });
  }

  if (status.code === DUPLICATE_CODE) {
    return Result.succeed(
      KsefSubmissionStatus.Duplicate({
        originalKsefNumber: Option.getOrNull(
          ksefNumberOf(status.extensions?.["originalKsefNumber"]),
        ),
        originalSessionReference: sessionReferenceOf(
          status.extensions?.["originalSessionReferenceNumber"],
        ),
      }),
    );
  }

  return Result.succeed(
    KsefSubmissionStatus.Rejected({ code: status.code, reason: rejectionReason(status) }),
  );
};
