import { ChevronDownIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "../lib/utils.ts";
import { controlClass } from "./input.tsx";

export const Select = ({ className, children, ...props }: ComponentProps<"select">) => (
  <span data-slot="select" className="relative block">
    <select
      className={cn(controlClass, "cursor-pointer appearance-none pr-9", className)}
      {...props}
    >
      {children}
    </select>
    <ChevronDownIcon
      aria-hidden="true"
      className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
    />
  </span>
);
