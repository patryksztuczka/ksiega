import type { ComponentProps } from "react";

import { cn } from "../lib/utils.ts";

export const Table = ({ className, ...props }: ComponentProps<"table">) => (
  <div data-slot="table" className="relative overflow-x-auto">
    <table className={cn("w-full text-left text-sm", className)} {...props} />
  </div>
);

export const TableHead = ({ className, ...props }: ComponentProps<"thead">) => (
  <thead
    className={cn("border-b text-xs text-muted-foreground [&_th]:font-medium", className)}
    {...props}
  />
);

export const TableRow = ({ className, ...props }: ComponentProps<"tr">) => (
  <tr
    className={cn(
      "border-b border-border/70 transition-colors last:border-0 [tbody>&:hover]:bg-muted/50",
      className,
    )}
    {...props}
  />
);

interface CellProps {
  readonly numeric?: boolean;
}

const cellClass = (numeric: boolean) =>
  cn("px-3 first:pl-6 last:pr-6", numeric ? "figure text-right whitespace-nowrap" : undefined);

export const TableHeader = ({
  className,
  numeric = false,
  ...props
}: ComponentProps<"th"> & CellProps) => (
  <th
    scope="col"
    className={cn(cellClass(numeric), "py-3 whitespace-nowrap", className)}
    {...props}
  />
);

export const TableCell = ({
  className,
  numeric = false,
  ...props
}: ComponentProps<"td"> & CellProps) => (
  <td className={cn(cellClass(numeric), "py-3.5 align-top", className)} {...props} />
);
