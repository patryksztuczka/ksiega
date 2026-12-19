import { cn } from "@ksiega/ui/lib/utils";
import type { ReactNode } from "react";

interface LabelledFigureProps {
  readonly label: string;
  readonly value: ReactNode;
  readonly hint?: ReactNode;
  readonly className?: string | undefined;
}

export const LabelledFigure = ({ label, value, hint, className }: LabelledFigureProps) => (
  <div className="grid content-start gap-1">
    <div className="text-[13px] text-muted-foreground">{label}</div>
    <div className={cn("figure text-xl leading-tight font-semibold", className)}>{value}</div>
    {hint === undefined ? undefined : (
      <div className="figure text-[13px] text-muted-foreground">{hint}</div>
    )}
  </div>
);
