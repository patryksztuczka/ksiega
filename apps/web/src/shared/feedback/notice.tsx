import { cn } from "@ksiega/ui/lib/utils";
import { CircleAlertIcon, CircleCheckIcon, InfoIcon, TriangleAlertIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type NoticeTone = "info" | "success" | "warning" | "error";

interface ToneStyle {
  readonly icon: LucideIcon;
  readonly className: string;
  readonly iconClassName: string;
}

const TONES = {
  info: {
    icon: InfoIcon,
    className: "bg-secondary text-foreground",
    iconClassName: "text-muted-foreground",
  },
  success: {
    icon: CircleCheckIcon,
    className: "bg-success-soft text-foreground",
    iconClassName: "text-success",
  },
  warning: {
    icon: TriangleAlertIcon,
    className: "bg-warning-soft text-foreground",
    iconClassName: "text-warning",
  },
  error: {
    icon: CircleAlertIcon,
    className: "bg-destructive-soft text-destructive",
    iconClassName: "text-destructive",
  },
} satisfies Record<NoticeTone, ToneStyle>;

interface NoticeProps {
  readonly tone?: NoticeTone;
  readonly action?: ReactNode;
  readonly className?: string;
  readonly children: ReactNode;
}

export const Notice = ({ tone = "info", action, className, children }: NoticeProps) => {
  const { icon: Icon, className: toneClassName, iconClassName } = TONES[tone];

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl px-4 py-3 text-sm leading-relaxed print:hidden",
        toneClassName,
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
        <Icon aria-hidden="true" className={cn("mt-0.5 size-[18px] shrink-0", iconClassName)} />
        <div className="min-w-0 text-pretty">{children}</div>
      </div>
      {action}
    </div>
  );
};
