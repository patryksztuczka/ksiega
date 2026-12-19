import { MAX_OTHER_PKD_CODES, parsePkdCode } from "@ksiega/domain/accounting/taxpayer-profile";
import type { PkdCode } from "@ksiega/domain/accounting/taxpayer-profile";
import { Option } from "effect";

interface OtherPkdCodesEntry {
  readonly codes: ReadonlyArray<PkdCode>;
  readonly draft: string;
  readonly error: string | undefined;
}

const PKD_CODE_SEPARATORS = /[\s,;]+/u;

const notPkdCodesMessage = (rejected: ReadonlyArray<string>): string =>
  rejected.length === 1
    ? `„${rejected[0] ?? ""}” nie jest kodem PKD. Wpisz kod w postaci 62.01.Z.`
    : `To nie są kody PKD: ${rejected.join(", ")}. Wpisz każdy kod w postaci 62.01.Z.`;

export const enterOtherPkdCodes = (
  codes: ReadonlyArray<PkdCode>,
  mainCode: PkdCode | null,
  text: string,
): OtherPkdCodesEntry => {
  const accepted = [...codes];
  const rejected: Array<string> = [];
  let repeatsMain = false;
  let overLimit = false;

  for (const token of text.split(PKD_CODE_SEPARATORS).filter((part) => part !== "")) {
    const code = Option.getOrUndefined(parsePkdCode(token));

    if (code === undefined) {
      rejected.push(token);
    } else if (code === mainCode) {
      repeatsMain = true;
    } else if (!accepted.includes(code) && accepted.length >= MAX_OTHER_PKD_CODES) {
      overLimit = true;
    } else if (!accepted.includes(code)) {
      accepted.push(code);
    }
  }

  const error = (): string | undefined => {
    if (rejected.length > 0) return notPkdCodesMessage(rejected);

    if (overLimit) {
      return `Lista mieści najwyżej ${String(MAX_OTHER_PKD_CODES)} pozostałych kodów PKD.`;
    }

    return repeatsMain && mainCode !== null
      ? `Kod ${mainCode} jest już głównym kodem PKD.`
      : undefined;
  };

  return { codes: accepted, draft: rejected.join(", "), error: error() };
};
