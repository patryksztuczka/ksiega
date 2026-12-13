import type { ComponentProps } from "react";

import { cn } from "../lib/utils.ts";

export const Skeleton = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    data-slot="skeleton"
    aria-hidden="true"
    className={cn("animate-pulse rounded-xl bg-muted", className)}
    {...props}
  />
);
