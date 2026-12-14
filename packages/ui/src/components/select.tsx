import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { Select as SelectPrimitive } from "radix-ui";
import type { ReactNode } from "react";

import { cn } from "../lib/utils.ts";
import { controlClass } from "./input.tsx";

export interface SelectOption<Value extends string> {
  readonly value: Value;
  readonly label: ReactNode;
  readonly hint?: ReactNode;
}

interface SelectProps<Value extends string> {
  readonly value: Value | undefined;
  readonly onValueChange: (value: Value) => void;
  readonly options: ReadonlyArray<SelectOption<Value>>;
  readonly id?: string | undefined;
  readonly placeholder?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly leading?: ReactNode;
  readonly className?: string | undefined;
  readonly contentClassName?: string | undefined;
  readonly "aria-label"?: string | undefined;
  readonly "aria-invalid"?: boolean | undefined;
}

export const Select = <Value extends string>({
  value,
  onValueChange,
  options,
  id,
  placeholder,
  disabled,
  leading,
  className,
  contentClassName,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
}: SelectProps<Value>) => (
  <SelectPrimitive.Root
    {...(value === undefined ? {} : { value })}
    onValueChange={(next) => {
      const found = options.find((option) => option.value === next);

      if (found !== undefined) onValueChange(found.value);
    }}
    {...(disabled === undefined ? {} : { disabled })}
  >
    <SelectPrimitive.Trigger
      id={id}
      data-slot="select"
      aria-label={ariaLabel}
      aria-invalid={ariaInvalid}
      className={cn(
        controlClass,
        "flex cursor-pointer items-center justify-between gap-2 text-left data-[placeholder]:text-muted-foreground/70 data-[state=open]:border-ring data-[state=open]:ring-[3px] data-[state=open]:ring-ring/25 [&>span]:truncate",
        className,
      )}
    >
      {leading}
      <SelectPrimitive.Value placeholder={placeholder} />
      <SelectPrimitive.Icon asChild>
        <ChevronDownIcon
          aria-hidden="true"
          className="ml-auto size-4 shrink-0 text-muted-foreground transition-transform duration-200 [[data-state=open]>&]:rotate-180"
        />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        data-slot="select-content"
        position="popper"
        sideOffset={6}
        className={cn(
          "z-50 max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width) overflow-hidden rounded-2xl bg-popover text-popover-foreground shadow-pop data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
          contentClassName,
        )}
      >
        <SelectPrimitive.Viewport className="grid gap-0.5 p-1.5">
          {options.map((option) => (
            <SelectPrimitive.Item
              key={option.value}
              value={option.value}
              data-slot="select-item"
              className="relative flex cursor-pointer items-center gap-3 rounded-xl py-2 pr-9 pl-3 text-sm font-medium outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent data-[state=checked]:font-semibold"
            >
              <span className="grid gap-0.5">
                <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                {option.hint === undefined ? undefined : (
                  <span className="text-xs font-normal text-muted-foreground">{option.hint}</span>
                )}
              </span>
              <SelectPrimitive.ItemIndicator className="absolute right-3 inline-flex items-center text-brand">
                <CheckIcon aria-hidden="true" className="size-4" strokeWidth={2.5} />
              </SelectPrimitive.ItemIndicator>
            </SelectPrimitive.Item>
          ))}
        </SelectPrimitive.Viewport>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  </SelectPrimitive.Root>
);
