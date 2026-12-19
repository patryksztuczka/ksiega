import type { ReactNode } from "react";

import { cn } from "../lib/utils.ts";
import { Label } from "./label.tsx";

interface FieldProps {
  readonly label: ReactNode;
  readonly htmlFor: string;
  readonly hint?: ReactNode;
  readonly error?: string | undefined;
  readonly className?: string | undefined;
  readonly children: ReactNode;
}

export const Field = ({ label, htmlFor, hint, error, className, children }: FieldProps) => (
  <div data-slot="field" className={cn("grid content-start gap-2", className)}>
    <Label htmlFor={htmlFor}>{label}</Label>
    {children}
    {error === undefined ? undefined : (
      <p role="alert" className="text-xs font-medium text-destructive">
        {error}
      </p>
    )}
    {hint === undefined || error !== undefined ? undefined : (
      <p className="text-xs leading-relaxed text-muted-foreground">{hint}</p>
    )}
  </div>
);
