import type { KsefEnvironment } from "@ksiega/domain/accounting/ksef";
import { Badge } from "@ksiega/ui/components/badge";
import { ArrowLeftIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";

import { isTestEnvironment } from "./invoice-format.ts";

interface SentInvoiceHeaderProps {
  readonly number: string;
  readonly listPath: string;
  readonly status: { readonly label: string; readonly tone: "neutral" | "brand" | "success" };
  readonly ksefEnvironment: KsefEnvironment;
  readonly children: ReactNode;
}

export const SentInvoiceHeader = ({
  number,
  listPath,
  status,
  ksefEnvironment,
  children,
}: SentInvoiceHeaderProps) => (
  <div className="grid gap-4 print:hidden">
    <Link
      to={listPath}
      className="inline-flex w-fit items-center gap-1.5 rounded-full text-sm font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40"
    >
      <ArrowLeftIcon aria-hidden="true" className="size-4" />
      Faktury
    </Link>
    <div className="grid gap-3">
      <h2 className="text-[32px] leading-[1.1] font-semibold tracking-tight break-words sm:text-[40px]">
        Faktura {number}
      </h2>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={status.tone}>{status.label}</Badge>
        {isTestEnvironment(ksefEnvironment) ? <Badge tone="warning">Test</Badge> : undefined}
      </div>
      <p className="text-[15px] leading-relaxed text-pretty text-muted-foreground">{children}</p>
    </div>
  </div>
);
