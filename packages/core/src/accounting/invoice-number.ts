import type { IsoDate } from "@ksiega/domain/accounting/money";
import { DocumentNumber } from "@ksiega/domain/accounting/revenue-entry";
import { Option, Schema } from "effect";

const COUNTER_MONTH_YEAR =
  /^(?<prefix>.*?)(?<counter>\d+)\/(?<month>0[1-9]|1[0-2])\/(?<year>(?:19|20)\d{2})$/u;

const COUNTER_YEAR = /^(?<prefix>.*?)(?<counter>\d+)\/(?<year>(?:19|20)\d{2})$/u;

const LAST_DIGITS = /^(?<head>.*?)(?<counter>\d+)(?<tail>\D*)$/u;

const decodeNumber = Schema.decodeUnknownOption(DocumentNumber);

const following = (counter: string): string =>
  String(BigInt(counter) + 1n).padStart(counter.length, "0");

const restarted = (counter: string): string =>
  counter.startsWith("0") ? "1".padStart(counter.length, "0") : "1";

const continued = (previous: string, issueDate: IsoDate): Option.Option<string> => {
  const issueYear = issueDate.slice(0, 4);
  const issueMonth = issueDate.slice(5, 7);
  const monthly = COUNTER_MONTH_YEAR.exec(previous)?.groups;

  if (monthly !== undefined) {
    const { prefix = "", counter = "", month, year } = monthly;

    return Option.some(
      month === issueMonth && year === issueYear
        ? `${prefix}${following(counter)}/${issueMonth}/${issueYear}`
        : `${prefix}${restarted(counter)}/${issueMonth}/${issueYear}`,
    );
  }

  const yearly = COUNTER_YEAR.exec(previous)?.groups;

  if (yearly !== undefined) {
    const { prefix = "", counter = "", year } = yearly;

    return Option.some(
      year === issueYear
        ? `${prefix}${following(counter)}/${issueYear}`
        : `${prefix}${restarted(counter)}/${issueYear}`,
    );
  }

  const { head = "", counter, tail = "" } = LAST_DIGITS.exec(previous)?.groups ?? {};

  return counter === undefined ? Option.none() : Option.some(`${head}${following(counter)}${tail}`);
};

export const suggestNextInvoiceNumber = (
  previous: Option.Option<DocumentNumber>,
  issueDate: IsoDate,
): DocumentNumber =>
  previous.pipe(
    Option.flatMap((number) => continued(number, issueDate)),
    Option.flatMap(decodeNumber),
    Option.getOrElse(() =>
      DocumentNumber.make(`1/${issueDate.slice(5, 7)}/${issueDate.slice(0, 4)}`),
    ),
  );
