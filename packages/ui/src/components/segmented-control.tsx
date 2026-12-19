import { RadioGroup as RadioGroupPrimitive } from "radix-ui";

import { cn } from "../lib/utils.ts";

export interface SegmentedControlOption<Value extends string> {
  readonly value: Value;
  readonly label: string;
}

interface SegmentedControlProps<Value extends string> {
  readonly value: Value;
  readonly onValueChange: (value: Value) => void;
  readonly options: ReadonlyArray<SegmentedControlOption<Value>>;
  readonly id?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly className?: string | undefined;
  readonly "aria-label"?: string | undefined;
  readonly "aria-labelledby"?: string | undefined;
}

export const SegmentedControl = <Value extends string>({
  value,
  onValueChange,
  options,
  id,
  disabled,
  className,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
}: SegmentedControlProps<Value>) => (
  <RadioGroupPrimitive.Root
    id={id}
    data-slot="segmented-control"
    orientation="horizontal"
    value={value}
    disabled={disabled}
    aria-label={ariaLabel}
    aria-labelledby={ariaLabelledBy}
    onValueChange={(next) => {
      const option = options.find((candidate) => candidate.value === next);

      if (option !== undefined) onValueChange(option.value);
    }}
    className={cn(
      "grid h-10 w-full auto-cols-fr grid-flow-col gap-1 rounded-xl bg-muted p-1",
      className,
    )}
  >
    {options.map((option) => (
      <RadioGroupPrimitive.Item
        key={option.value}
        value={option.value}
        className="inline-flex min-w-0 cursor-pointer items-center justify-center rounded-lg px-3 text-sm font-medium whitespace-nowrap text-muted-foreground transition-[color,background-color,box-shadow] duration-200 outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-card data-[state=checked]:text-foreground data-[state=checked]:shadow-sm"
      >
        <span className="truncate">{option.label}</span>
      </RadioGroupPrimitive.Item>
    ))}
  </RadioGroupPrimitive.Root>
);
