import type { ReactNode } from "react";

interface PageHeaderProps {
  readonly title: string;
  readonly description?: ReactNode;
  readonly children?: ReactNode;
}

export const PageHeader = ({ title, description, children }: PageHeaderProps) => (
  <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
    <div className="grid max-w-2xl gap-2">
      <h2 className="text-[32px] leading-[1.1] font-semibold tracking-tight text-balance sm:text-[40px]">
        {title}
      </h2>
      {description === undefined ? undefined : (
        <p className="text-[15px] leading-relaxed text-pretty text-muted-foreground print:hidden">
          {description}
        </p>
      )}
    </div>
    {children === undefined ? undefined : (
      <div className="flex flex-wrap items-center gap-2 print:hidden">{children}</div>
    )}
  </div>
);
