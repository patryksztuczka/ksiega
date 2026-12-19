import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface EmptyStateProps {
  readonly icon: LucideIcon;
  readonly title: string;
  readonly children?: ReactNode;
  readonly actions?: ReactNode;
}

export const EmptyState = ({ icon: Icon, title, children, actions }: EmptyStateProps) => (
  <div className="flex flex-col items-center gap-4 px-6 py-12 text-center">
    <span className="inline-flex size-14 items-center justify-center rounded-full bg-brand-soft text-brand-soft-foreground">
      <Icon aria-hidden="true" className="size-6" />
    </span>
    <div className="grid max-w-md gap-1.5">
      <p className="text-base font-semibold">{title}</p>
      {children === undefined ? undefined : (
        <p className="text-sm leading-relaxed text-pretty text-muted-foreground">{children}</p>
      )}
    </div>
    {actions === undefined ? undefined : (
      <div className="flex flex-wrap justify-center gap-2 print:hidden">{actions}</div>
    )}
  </div>
);
