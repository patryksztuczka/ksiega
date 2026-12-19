import { RadioGroup as RadioGroupPrimitive } from "radix-ui";

import { cn } from "../lib/utils.ts";

export interface RadioCardOption<Value extends string> {
  readonly value: Value;
  readonly label: string;
  readonly description: string;
}

interface RadioCardsProps<Value extends string> {
  readonly value: Value;
  readonly onValueChange: (value: Value) => void;
  readonly options: ReadonlyArray<RadioCardOption<Value>>;
  readonly id?: string | undefined;
  readonly className?: string | undefined;
  readonly "aria-label"?: string | undefined;
  readonly "aria-labelledby"?: string | undefined;
}

export const RadioCards = <Value extends string>({
  value,
  onValueChange,
  options,
  id,
  className,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
}: RadioCardsProps<Value>) => (
  <RadioGroupPrimitive.Root
    id={id}
    data-slot="radio-cards"
    orientation="vertical"
    value={value}
    aria-label={ariaLabel}
    aria-labelledby={ariaLabelledBy}
    onValueChange={(next) => {
      const option = options.find((candidate) => candidate.value === next);

      if (option !== undefined) onValueChange(option.value);
    }}
    className={cn("grid gap-2", className)}
  >
    {options.map((option) => (
      <RadioGroupPrimitive.Item
        key={option.value}
        value={option.value}
        className="group flex cursor-pointer items-start gap-3 rounded-2xl border border-input bg-card px-4 py-3.5 text-left transition-[border-color,box-shadow] outline-none hover:border-foreground/30 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 data-[state=checked]:border-primary data-[state=checked]:shadow-[inset_0_0_0_1px_var(--primary)]"
      >
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full border border-input transition-colors group-data-[state=checked]:border-primary group-data-[state=checked]:bg-primary"
        >
          <RadioGroupPrimitive.Indicator className="size-1.5 rounded-full bg-primary-foreground" />
        </span>
        <span className="grid min-w-0 gap-1">
          <span className="text-sm leading-tight font-semibold">{option.label}</span>
          <span className="text-[13px] leading-relaxed text-pretty text-muted-foreground">
            {option.description}
          </span>
        </span>
      </RadioGroupPrimitive.Item>
    ))}
  </RadioGroupPrimitive.Root>
);
