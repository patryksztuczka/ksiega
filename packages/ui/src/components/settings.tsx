import { useId } from "react";
import type { ReactNode } from "react";

import { cn } from "../lib/utils.ts";
import { Label } from "./label.tsx";

interface SettingsSectionProps {
  readonly title: string;
  readonly description?: ReactNode;
  readonly action?: ReactNode;
  readonly className?: string | undefined;
  readonly children: ReactNode;
}

export const SettingsSection = ({
  title,
  description,
  action,
  className,
  children,
}: SettingsSectionProps) => {
  const titleId = useId();

  return (
    <section
      aria-labelledby={titleId}
      data-slot="settings-section"
      className="grid grid-cols-1 gap-x-10 gap-y-4 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]"
    >
      <div className="grid content-start justify-items-start gap-1.5 px-1 lg:pt-4">
        <h3 id={titleId} className="text-lg leading-tight font-semibold tracking-tight">
          {title}
        </h3>
        {description === undefined ? undefined : (
          <p className="text-sm leading-relaxed text-pretty text-muted-foreground">{description}</p>
        )}
        {action === undefined ? undefined : <div className="mt-2.5">{action}</div>}
      </div>
      <div
        className={cn(
          "min-w-0 divide-y divide-border/70 rounded-3xl bg-card shadow-card",
          className,
        )}
      >
        {children}
      </div>
    </section>
  );
};

interface SettingRowProps {
  readonly label: string;
  readonly htmlFor: string;
  readonly hint?: ReactNode;
  readonly error?: string | undefined;
  readonly layout?: "split" | "inline" | "stacked";
  readonly children: ReactNode;
}

const ROW_LAYOUT = {
  split: "sm:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] sm:items-start",
  inline: "grid-cols-[minmax(0,1fr)_auto] items-center",
  stacked: "",
} as const;

export const settingLabelId = (htmlFor: string): string => `${htmlFor}-label`;

export const SettingRow = ({
  label,
  htmlFor,
  hint,
  error,
  layout = "split",
  children,
}: SettingRowProps) => (
  <div
    data-slot="setting-row"
    className={cn("grid grid-cols-1 gap-x-8 gap-y-2.5 px-5 py-4 sm:px-6", ROW_LAYOUT[layout])}
  >
    <div
      className={cn(
        "grid content-start gap-1",
        layout === "split" && hint === undefined && "sm:pt-2.5",
      )}
    >
      <Label
        id={settingLabelId(htmlFor)}
        htmlFor={htmlFor}
        className="text-sm leading-snug text-foreground"
      >
        {label}
      </Label>
      {hint === undefined ? undefined : (
        <p className="text-[13px] leading-relaxed text-pretty text-muted-foreground">{hint}</p>
      )}
    </div>
    <div className="grid min-w-0 gap-1.5">
      {children}
      {error === undefined ? undefined : (
        <p role="alert" className="text-xs leading-relaxed font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  </div>
);
