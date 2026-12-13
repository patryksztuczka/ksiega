import type { ReactNode } from "react";

export { Notice } from "../../../shared/feedback/notice.tsx";

export const PRIMARY_ACTION = "h-12 w-full text-[15px]";

export const SECONDARY_ACTION = PRIMARY_ACTION;

export const AuthPage = ({
  title,
  description,
  children,
}: {
  readonly title: string;
  readonly description?: ReactNode;
  readonly children?: ReactNode;
}) => (
  <section className="mx-auto flex w-full max-w-[440px] flex-col gap-7 rounded-3xl bg-card p-6 shadow-card sm:mt-8 sm:p-9">
    <div className="flex flex-col gap-2.5">
      <h2 className="text-[30px] leading-[1.1] font-semibold tracking-tight text-balance">
        {title}
        <span className="text-brand">.</span>
      </h2>
      {description === undefined ? undefined : (
        <p className="text-[15px] leading-relaxed text-pretty text-muted-foreground">
          {description}
        </p>
      )}
    </div>
    {children}
  </section>
);

export const Divider = ({ label }: { readonly label: string }) => (
  <div className="flex items-center gap-3 text-xs font-medium tracking-[0.12em] text-muted-foreground uppercase">
    <span className="h-px flex-1 bg-border" />
    {label}
    <span className="h-px flex-1 bg-border" />
  </div>
);
