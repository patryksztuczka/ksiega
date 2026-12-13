import { Card } from "@ksiega/ui/components/card";
import { cn } from "@ksiega/ui/lib/utils";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface StatCardProps {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly value: ReactNode;
  readonly children?: ReactNode;
  readonly className?: string;
}

export const IconBubble = ({
  icon: Icon,
  className,
}: {
  readonly icon: LucideIcon;
  readonly className?: string;
}) => (
  <span
    className={cn(
      "inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground",
      className,
    )}
  >
    <Icon aria-hidden="true" className="size-[18px]" />
  </span>
);

export const StatCard = ({ icon, label, value, children, className }: StatCardProps) => (
  <Card className={cn("gap-4 px-6", className)}>
    <div className="flex items-center gap-3">
      <IconBubble icon={icon} />
      <span className="text-[15px] leading-tight font-medium">{label}</span>
    </div>
    <div className="figure text-[28px] leading-none font-semibold">{value}</div>
    {children === undefined ? undefined : (
      <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
        {children}
      </div>
    )}
  </Card>
);
