import { useEffect, useRef, useState } from "react";

export type AutosaveStatus = "idle" | "saving" | "saved" | "failed";

interface AutosaveOptions<Input> {
  readonly input: Input | undefined;
  readonly fingerprint: string | undefined;
  readonly savedFingerprint: string | undefined;
  readonly delayMs: number;
  readonly save: (input: Input, delayMs: number) => Promise<boolean>;
}

interface Autosave {
  readonly status: AutosaveStatus;
  readonly saveNow: () => void;
  readonly flush: () => void;
  readonly retry: () => void;
}

export const useAutosave = <Input>({
  input,
  fingerprint,
  savedFingerprint: initialSavedFingerprint,
  delayMs,
  save,
}: AutosaveOptions<Input>): Autosave => {
  const [savedFingerprint, setSavedFingerprint] = useState(initialSavedFingerprint);
  const [failedFingerprint, setFailedFingerprint] = useState<string | undefined>(undefined);
  const [urgent, setUrgent] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);

  const unsaved = fingerprint !== undefined && fingerprint !== savedFingerprint;
  const due = unsaved && fingerprint !== failedFingerprint;

  const latest = useRef({ input, save });
  const requested = useRef<string | undefined>(undefined);
  const leftUnsaved = useRef<Input | undefined>(undefined);

  useEffect(() => {
    latest.current = { input, save };
    leftUnsaved.current = due ? input : undefined;
  });

  useEffect(() => {
    const pending = latest.current;

    if (!due || pending.input === undefined) return;

    requested.current = fingerprint;

    void pending.save(pending.input, urgent ? 0 : delayMs).then((succeeded) => {
      const settled = requested.current;

      setUrgent(false);

      if (succeeded) {
        setSavedFingerprint(settled);
        setSavedOnce(true);
      } else {
        setFailedFingerprint(settled);
      }
    });
  }, [due, fingerprint, urgent, delayMs]);

  useEffect(
    () => () => {
      const pending = leftUnsaved.current;

      if (pending !== undefined) void latest.current.save(pending, 0);
    },
    [],
  );

  const status = (): AutosaveStatus => {
    if (due) return "saving";

    if (unsaved) return "failed";

    return savedOnce ? "saved" : "idle";
  };

  return {
    status: status(),
    saveNow: () => {
      setUrgent(true);
    },
    flush: () => {
      if (due) setUrgent(true);
    },
    retry: () => {
      setFailedFingerprint(undefined);
      setUrgent(true);
    },
  };
};
