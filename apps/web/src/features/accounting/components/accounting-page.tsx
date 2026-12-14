import type { ReactNode } from "react";

import { PageHeader } from "../../../shared/layout/page-header.tsx";
import { useAccountingPrefetch } from "../api/accounting-prefetch.ts";
import { YearSelect } from "./year-select.tsx";

interface AccountingPageProps {
  readonly title: string;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  readonly yearless?: boolean;
  readonly children: ReactNode;
}

export const AccountingPage = ({
  title,
  description,
  actions,
  yearless = false,
  children,
}: AccountingPageProps) => {
  useAccountingPrefetch();

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title={title} description={description}>
        {actions}
        {yearless ? undefined : <YearSelect />}
      </PageHeader>
      {children}
    </div>
  );
};
