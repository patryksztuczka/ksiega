import { XIcon } from "lucide-react";
import { useRef } from "react";
import type { ClipboardEvent, KeyboardEvent, MouseEvent } from "react";

import { cn } from "../lib/utils.ts";
import { Badge } from "./badge.tsx";

interface ChipInputProps {
  readonly id: string;
  readonly values: ReadonlyArray<string>;
  readonly draft: string;
  readonly onDraftChange: (draft: string) => void;
  readonly onCommit: (text: string) => void;
  readonly onRemove: (value: string) => void;
  readonly removeLabel: (value: string) => string;
  readonly placeholder?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly className?: string | undefined;
  readonly "aria-invalid"?: boolean | undefined;
}

export const ChipInput = ({
  id,
  values,
  draft,
  onDraftChange,
  onCommit,
  onRemove,
  removeLabel,
  placeholder,
  disabled,
  className,
  "aria-invalid": ariaInvalid,
}: ChipInputProps) => {
  const input = useRef<HTMLInputElement>(null);

  const commit = (text: string) => {
    if (text.trim() !== "") onCommit(text);
  };

  const changeDraft = (next: string) => {
    if (next.includes(",")) {
      onCommit(next);
    } else {
      onDraftChange(next);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && draft.trim() !== "") {
      event.preventDefault();
      onCommit(draft);

      return;
    }

    const last = values.at(-1);

    if (event.key === "Backspace" && draft === "" && last !== undefined) {
      event.preventDefault();
      onRemove(last);
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const { selectionStart, selectionEnd } = event.currentTarget;
    const start = selectionStart ?? draft.length;
    const end = selectionEnd ?? draft.length;

    event.preventDefault();
    commit(`${draft.slice(0, start)}${event.clipboardData.getData("text")}${draft.slice(end)}`);
  };

  const focusInput = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) {
      event.preventDefault();
      input.current?.focus();
    }
  };

  return (
    <div
      data-slot="chip-input"
      className={cn(
        "flex min-h-10 w-full min-w-0 cursor-text flex-wrap items-center gap-1.5 rounded-xl border border-input bg-card px-2 py-[5px] transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/25 hover:border-foreground/30 has-[input:disabled]:pointer-events-none has-[input:disabled]:opacity-50 has-[input[aria-invalid=true]]:border-destructive has-[input[aria-invalid=true]]:ring-destructive/20",
        className,
      )}
      onMouseDown={focusInput}
    >
      <ul className="contents">
        {values.map((value) => (
          <li key={value} className="flex">
            <Badge className="h-7 gap-0.5 pr-1 pl-2.5 text-[13px] font-medium text-foreground">
              {value}
              <button
                type="button"
                aria-label={removeLabel(value)}
                disabled={disabled}
                className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-border hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40"
                onClick={() => onRemove(value)}
              >
                <XIcon aria-hidden="true" />
              </button>
            </Badge>
          </li>
        ))}
      </ul>
      <input
        ref={input}
        id={id}
        value={draft}
        placeholder={placeholder}
        disabled={disabled}
        aria-invalid={ariaInvalid}
        autoComplete="off"
        className="h-7 min-w-28 flex-1 bg-transparent px-1.5 text-base outline-none placeholder:text-muted-foreground/70 md:text-sm"
        onChange={(event) => changeDraft(event.target.value)}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onBlur={() => commit(draft)}
      />
    </div>
  );
};
