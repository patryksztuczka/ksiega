import { cn } from "@ksiega/ui/lib/utils";

export const Wordmark = ({ className }: { readonly className?: string }) => (
  <span className={cn("leading-none font-extrabold tracking-[-0.035em]", className)}>
    tax<span className="text-brand">OS</span>
  </span>
);
