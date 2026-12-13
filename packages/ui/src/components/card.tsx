import type { ComponentProps } from "react";

import { cn } from "../lib/utils.ts";

export const Card = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    data-slot="card"
    className={cn(
      "flex flex-col gap-5 rounded-3xl bg-card py-6 text-card-foreground shadow-card print:rounded-none print:shadow-none",
      className,
    )}
    {...props}
  />
);

export const CardHeader = ({ className, ...props }: ComponentProps<"div">) => (
  <div data-slot="card-header" className={cn("grid gap-1.5 px-6", className)} {...props} />
);

export const CardTitle = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    data-slot="card-title"
    className={cn("text-[17px] leading-tight font-semibold tracking-tight", className)}
    {...props}
  />
);

export const CardDescription = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    data-slot="card-description"
    className={cn("text-sm leading-relaxed text-pretty text-muted-foreground", className)}
    {...props}
  />
);

export const CardContent = ({ className, ...props }: ComponentProps<"div">) => (
  <div data-slot="card-content" className={cn("px-6", className)} {...props} />
);
