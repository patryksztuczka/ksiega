import { XIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "../lib/utils.ts";

export const Sheet = DialogPrimitive.Root;

export const SheetTrigger = DialogPrimitive.Trigger;

export const SheetClose = DialogPrimitive.Close;

export const SheetContent = ({
  title,
  description,
  closeLabel,
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof DialogPrimitive.Content>, "title"> & {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly closeLabel: string;
}) => (
  <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/30 backdrop-blur-[2px] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
    <DialogPrimitive.Content
      data-slot="sheet"
      className={cn(
        "fixed inset-y-0 right-0 z-50 flex w-full flex-col bg-card shadow-pop outline-none duration-200 data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:animate-in data-[state=open]:slide-in-from-right sm:inset-y-3 sm:right-3 sm:max-w-[560px] sm:rounded-3xl",
        className,
      )}
      {...props}
    >
      <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
        <div className="grid gap-1.5">
          <DialogPrimitive.Title className="text-xl leading-tight font-semibold tracking-tight">
            {title}
          </DialogPrimitive.Title>
          {description === undefined ? undefined : (
            <DialogPrimitive.Description className="text-sm leading-relaxed text-pretty text-muted-foreground">
              {description}
            </DialogPrimitive.Description>
          )}
        </div>
        <DialogPrimitive.Close
          aria-label={closeLabel}
          className="-mt-1 -mr-2 inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40"
        >
          <XIcon className="size-[18px]" />
        </DialogPrimitive.Close>
      </div>
      {children}
    </DialogPrimitive.Content>
  </DialogPrimitive.Portal>
);

export const SheetBody = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    data-slot="sheet-body"
    className={cn("min-h-0 flex-1 overflow-y-auto px-6 pb-6", className)}
    {...props}
  />
);

export const SheetFooter = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    data-slot="sheet-footer"
    className={cn(
      "flex flex-wrap items-center justify-end gap-2 border-t px-6 py-4 sm:rounded-b-3xl",
      className,
    )}
    {...props}
  />
);
