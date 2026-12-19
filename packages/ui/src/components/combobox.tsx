import { CheckIcon, ChevronsUpDownIcon, SearchIcon } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { cn } from "../lib/utils.ts";
import { controlClass } from "./input.tsx";

export interface ComboboxOption {
  readonly value: string;
  readonly label: string;
  readonly hint?: string;
}

interface ComboboxProps {
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly options: ReadonlyArray<ComboboxOption>;
  readonly searchPlaceholder: string;
  readonly emptyLabel: string;
  readonly id?: string | undefined;
  readonly placeholder?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly className?: string | undefined;
  readonly "aria-label"?: string | undefined;
  readonly "aria-invalid"?: boolean | undefined;
}

const VISIBLE_LIMIT = 60;

const matches = (option: ComboboxOption, query: string): boolean =>
  option.label.toLowerCase().includes(query) ||
  (option.hint?.toLowerCase().includes(query) ?? false);

export const Combobox = ({
  value,
  onValueChange,
  options,
  searchPlaceholder,
  emptyLabel,
  id,
  placeholder,
  disabled,
  className,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
}: ComboboxProps) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();

  const selected = options.find((option) => option.value === value);
  const needle = query.trim().toLowerCase();

  const visible = (
    needle === "" ? options : options.filter((option) => matches(option, needle))
  ).slice(0, VISIBLE_LIMIT);

  const active = visible[Math.min(activeIndex, visible.length - 1)];
  const optionId = (option: ComboboxOption) => `${listId}-${option.value}`;

  const changeOpen = (next: boolean) => {
    setOpen(next);
    setQuery("");
    setActiveIndex(0);
  };

  const pick = (option: ComboboxOption) => {
    onValueChange(option.value);
    changeOpen(false);
  };

  const moveActive = (index: number) => {
    const next = Math.max(0, Math.min(index, visible.length - 1));
    const target = visible[next];

    setActiveIndex(next);

    if (target !== undefined) {
      requestAnimationFrame(() => {
        list.current
          ?.querySelector(`[id="${optionId(target)}"]`)
          ?.scrollIntoView({ block: "nearest" });
      });
    }
  };

  const handleKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveActive(activeIndex + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveActive(activeIndex - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();

      if (active !== undefined) pick(active);
    }
  };

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={changeOpen}>
      <PopoverPrimitive.Trigger
        id={id}
        data-slot="combobox"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        className={cn(
          controlClass,
          "flex cursor-pointer items-center justify-between gap-2 text-left data-[state=open]:border-ring data-[state=open]:ring-[3px] data-[state=open]:ring-ring/25",
          className,
        )}
      >
        <span className={cn("truncate", selected === undefined && "text-muted-foreground/70")}>
          {selected === undefined ? placeholder : selected.label}
        </span>
        <ChevronsUpDownIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          data-slot="combobox-content"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="z-50 flex max-h-[min(24rem,var(--radix-popover-content-available-height))] w-(--radix-popover-trigger-width) min-w-72 flex-col overflow-hidden rounded-2xl bg-popover text-popover-foreground shadow-pop outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          <div className="flex items-center gap-2.5 border-b px-4">
            <SearchIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            <input
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={active === undefined ? undefined : optionId(active)}
              aria-label={searchPlaceholder}
              autoComplete="off"
              placeholder={searchPlaceholder}
              value={query}
              className="h-11 w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleKey}
            />
          </div>
          <div
            ref={list}
            id={listId}
            role="listbox"
            className="grid min-h-0 gap-0.5 overflow-y-auto p-1.5"
          >
            {visible.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">{emptyLabel}</p>
            ) : (
              visible.map((option, index) => (
                <div
                  key={option.value}
                  id={optionId(option)}
                  role="option"
                  aria-selected={option.value === value}
                  data-active={option === active ? "" : undefined}
                  className="relative flex cursor-pointer items-center gap-3 rounded-xl py-2 pr-9 pl-3 text-sm font-medium select-none data-[active]:bg-accent"
                  onPointerMove={() => setActiveIndex(index)}
                  onClick={() => pick(option)}
                >
                  <span className="grid min-w-0 gap-0.5">
                    <span className={cn(option.value === value && "font-semibold")}>
                      {option.label}
                    </span>
                    {option.hint === undefined ? undefined : (
                      <span className="font-mono text-xs font-normal text-muted-foreground">
                        {option.hint}
                      </span>
                    )}
                  </span>
                  {option.value === value ? (
                    <CheckIcon
                      aria-hidden="true"
                      className="absolute right-3 size-4 text-brand"
                      strokeWidth={2.5}
                    />
                  ) : undefined}
                </div>
              ))
            )}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
};
