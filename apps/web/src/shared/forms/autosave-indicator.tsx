import { cn } from "@ksiega/ui/lib/utils";
import { CheckIcon, CircleAlertIcon, LoaderCircleIcon, PencilLineIcon } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

export type AutosaveIndicatorState = "idle" | "saving" | "saved" | "blocked" | "failed";

interface AutosaveIndicatorProps {
  readonly state: AutosaveIndicatorState;
  readonly blockedBy?: string | undefined;
  readonly failure?: string | undefined;
  readonly className?: string | undefined;
  readonly onShowBlocked: () => void;
  readonly onRetry: () => void;
}

const PillAction = ({
  onClick,
  children,
}: {
  readonly onClick: () => void;
  readonly children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    className="-mr-2 inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full bg-white/15 px-3 text-[13px] font-semibold transition-colors outline-none hover:bg-white/25 focus-visible:ring-[3px] focus-visible:ring-white/40"
  >
    {children}
  </button>
);

type SavedPhase = "counting" | "leaving" | "gone";

const SavedPill = () => {
  const [phase, setPhase] = useState<SavedPhase>("counting");

  if (phase === "gone") return undefined;

  return (
    <div
      data-testid="autosave-saved"
      className={cn(
        "group pointer-events-auto relative inline-flex min-h-11 max-w-full items-center gap-2.5 rounded-full bg-card py-1.5 pr-5 pl-4 text-sm font-medium text-foreground shadow-pop",
        phase === "leaving" &&
          "animate-out duration-300 fill-mode-forwards fade-out-0 slide-out-to-bottom-2",
      )}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && phase === "leaving") setPhase("gone");
      }}
    >
      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-success text-white">
        <CheckIcon aria-hidden="true" className="size-3.5" strokeWidth={3} />
      </span>
      Zapisano
      <span
        aria-hidden="true"
        className="absolute inset-x-5 bottom-1.5 h-0.5 overflow-hidden rounded-full bg-foreground/10"
      >
        <span
          data-testid="autosave-countdown"
          className="block h-full origin-left animate-countdown rounded-full bg-success group-hover:[animation-play-state:paused]"
          onAnimationEnd={() => setPhase("leaving")}
        />
      </span>
    </div>
  );
};

export const AutosaveIndicator = ({
  state,
  blockedBy,
  failure,
  className,
  onShowBlocked,
  onRetry,
}: AutosaveIndicatorProps) => (
  <div
    role="status"
    aria-live="polite"
    className={cn(
      "pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4 print:hidden",
      className,
    )}
  >
    {state === "saved" ? <SavedPill /> : undefined}
    {state === "idle" || state === "saved" ? undefined : (
      <div
        className={cn(
          "pointer-events-auto inline-flex min-h-11 max-w-full items-center gap-2.5 rounded-full py-1.5 pr-5 pl-4 text-sm font-medium shadow-pop",
          state === "saving" && "bg-card text-muted-foreground",
          state === "blocked" && "bg-primary text-primary-foreground",
          state === "failed" && "bg-destructive text-white",
        )}
      >
        {state === "saving" ? (
          <>
            <LoaderCircleIcon aria-hidden="true" className="size-4 shrink-0 animate-spin" />
            Zapisywanie…
          </>
        ) : undefined}
        {state === "blocked" ? (
          <>
            <PencilLineIcon aria-hidden="true" className="size-4 shrink-0 text-brand" />
            <span className="min-w-0">
              Niezapisane
              {blockedBy === undefined ? undefined : (
                <span className="font-normal text-primary-foreground/70">
                  {" "}
                  · popraw: {blockedBy}
                </span>
              )}
            </span>
            <PillAction onClick={onShowBlocked}>Pokaż</PillAction>
          </>
        ) : undefined}
        {state === "failed" ? (
          <>
            <CircleAlertIcon aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0">{failure ?? "Nie udało się zapisać zmian."}</span>
            <PillAction onClick={onRetry}>Spróbuj ponownie</PillAction>
          </>
        ) : undefined}
      </div>
    )}
  </div>
);
