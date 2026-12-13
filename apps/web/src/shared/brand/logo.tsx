import { cn } from "@ksiega/ui/lib/utils";

import { Wordmark } from "./wordmark.tsx";

export const LogoMark = ({ className }: { readonly className?: string }) => (
  <span
    aria-hidden="true"
    className={cn(
      "inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-brand text-[22px] text-brand-foreground",
      className,
    )}
  >
    <span className="font-display -translate-y-px leading-none">k</span>
  </span>
);

export const Logo = () => (
  <span className="inline-flex items-center gap-2.5">
    <LogoMark />
    <Wordmark className="text-[26px]" />
  </span>
);
