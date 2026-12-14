import { MAX_OTHER_PKD_CODES, parsePkdCode } from "@ksiega/domain/accounting/taxpayer-profile";
import type { PkdCode, TaxpayerProfile } from "@ksiega/domain/accounting/taxpayer-profile";
import { Option } from "effect";
import { useState } from "react";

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

const MAIN_CODE_FORMAT_ERROR = "Wpisz główny kod PKD w postaci 62.01.Z albo zostaw pole puste.";

interface PkdCodes {
  readonly mainPkdCode: PkdCode | null;
  readonly otherPkdCodes: ReadonlyArray<PkdCode>;
}

export const usePkdCodesFields = (initial: TaxpayerProfile | null) => {
  const [mainCode, setMainCode] = useState<string>(initial?.mainPkdCode ?? "");
  const [mainError, setMainError] = useState<string | undefined>(undefined);

  const [otherCodes, setOtherCodes] = useState<ReadonlyArray<PkdCode>>(
    initial?.otherPkdCodes ?? [],
  );

  const [otherDraft, setOtherDraft] = useState("");
  const [otherError, setOtherError] = useState<string | undefined>(undefined);

  const parsedMain = Option.getOrNull(parsePkdCode(mainCode));
  const mainIsMalformed = parsedMain === null && mainCode.trim() !== "";

  const clearErrors = () => {
    setMainError(undefined);
    setOtherError(undefined);
  };

  const enterOtherCodes = (text: string) => {
    const entry = enterOtherPkdCodes(otherCodes, parsedMain, text);

    setOtherCodes(entry.codes);
    setOtherDraft(entry.draft);
    setOtherError(entry.error);

    return entry;
  };

  const normaliseMainCode = () => {
    if (parsedMain !== null) setMainCode(parsedMain);

    setMainError(mainIsMalformed ? MAIN_CODE_FORMAT_ERROR : undefined);
  };

  const resolve = (): PkdCodes | undefined => {
    const entry = enterOtherCodes(otherDraft);

    normaliseMainCode();

    if (entry.error !== undefined || mainIsMalformed) return undefined;

    if (parsedMain === null && entry.codes.length > 0) {
      setMainError("Podaj główny kod PKD albo usuń pozostałe kody.");

      return undefined;
    }

    if (parsedMain !== null && entry.codes.includes(parsedMain)) {
      setOtherError(`Kod ${parsedMain} jest głównym kodem PKD. Usuń go z pozostałych kodów.`);

      return undefined;
    }

    return { mainPkdCode: parsedMain, otherPkdCodes: entry.codes };
  };

  return {
    mainCode,
    mainError,
    otherCodes,
    otherDraft,
    otherError,
    changeMainCode: (value: string) => {
      setMainCode(value);
      clearErrors();
    },
    normaliseMainCode,
    changeOtherDraft: (draft: string) => {
      setOtherDraft(draft);
      clearErrors();
    },
    enterOtherCodes,
    removeOtherCode: (code: string) => {
      setOtherCodes(otherCodes.filter((other) => other !== code));
      clearErrors();
    },
    resolve,
  };
};
