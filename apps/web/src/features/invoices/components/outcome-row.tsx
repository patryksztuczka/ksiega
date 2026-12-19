import { CheckIcon, MinusIcon } from "lucide-react";
import type { ReactNode } from "react";

export interface Outcome {
  readonly done: boolean;
  readonly title: string;
  readonly detail: ReactNode;
}

export const OutcomeRow = ({ done, title, detail }: Outcome) => (
  <li className="flex gap-3.5 px-5 py-4 sm:px-[22px]">
    <span
      aria-hidden="true"
      className={
        done
          ? "mt-0.5 flex size-[22px] shrink-0 items-center justify-center rounded-full bg-success-soft text-success"
          : "mt-0.5 flex size-[22px] shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground"
      }
    >
      {done ? (
        <CheckIcon className="size-3.5" strokeWidth={3} />
      ) : (
        <MinusIcon className="size-3.5" strokeWidth={3} />
      )}
    </span>
    <span className="grid min-w-0 gap-0.5">
      <b className="text-[14.5px] font-semibold">{title}</b>
      <span className="text-[13.5px] leading-relaxed text-pretty text-muted-foreground">
        {detail}
      </span>
    </span>
  </li>
);
