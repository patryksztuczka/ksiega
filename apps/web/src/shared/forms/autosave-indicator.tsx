import { cn } from "@ksiega/ui/lib/utils";
import { CheckIcon, CircleAlertIcon, LoaderCircleIcon, PencilLineIcon } from "lucide-react";
import type { ReactNode } from "react";

export type AutosaveIndicatorState = "idle" | "saving" | "saved" | "blocked" | "failed";

interface AutosaveIndicatorProps {
  readonly state: AutosaveIndicatorState;
  readonly blockedBy?: string | undefined;
  readonly failure?: string | undefined;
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

export const AutosaveIndicator = ({
  state,
  blockedBy,
  failure,
  onShowBlocked,
  onRetry,
}: AutosaveIndicatorProps) => (
  <div
    role="status"
    aria-live="polite"
    className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4 print:hidden"
  >
    {state === "idle" ? undefined : (
      <div
        className={cn(
          "pointer-events-auto inline-flex min-h-11 max-w-full items-center gap-2.5 rounded-full py-1.5 pr-5 pl-4 text-sm font-medium shadow-pop",
          state === "saved" && "bg-card text-foreground",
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
        {state === "saved" ? (
          <>
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-success text-white">
              <CheckIcon aria-hidden="true" className="size-3.5" strokeWidth={3} />
            </span>
            Zapisano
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
