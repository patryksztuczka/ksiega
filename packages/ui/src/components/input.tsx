import type { ComponentProps } from "react";

import { cn } from "../lib/utils.ts";

export const controlClass =
  "h-10 w-full min-w-0 rounded-xl border border-input bg-card px-3.5 text-base transition-[border-color,box-shadow] outline-none placeholder:text-muted-foreground/70 hover:border-foreground/30 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm";

export const Input = ({ className, type, ...props }: ComponentProps<"input">) => (
  <input type={type} data-slot="input" className={cn("flex", controlClass, className)} {...props} />
);
