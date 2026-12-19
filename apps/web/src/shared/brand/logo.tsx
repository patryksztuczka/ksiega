import { cn } from "@ksiega/ui/lib/utils";

import { Wordmark } from "./wordmark.tsx";

export const LogoMark = ({ className }: { readonly className?: string }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 40 40"
    className={cn("size-9 shrink-0", className)}
    fill="none"
  >
    <rect width="40" height="40" rx="11" className="fill-primary" />
    <path
      d="M26.5 11.5 13.5 28.5"
      className="stroke-primary-foreground"
      strokeWidth="4.2"
      strokeLinecap="round"
    />
    <circle cx="13.2" cy="14" r="3.6" className="fill-primary-foreground" />
    <circle cx="26.8" cy="26" r="3.6" className="fill-brand" />
  </svg>
);

export const Logo = () => (
  <span className="inline-flex items-center gap-2.5">
    <LogoMark />
    <Wordmark className="text-[23px]" />
  </span>
);
