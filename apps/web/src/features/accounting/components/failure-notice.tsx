import { Button } from "@ksiega/ui/components/button";

import { m } from "../../../paraglide/messages.js";
import { Notice } from "../../../shared/feedback/notice.tsx";

interface FailureNoticeProps {
  readonly message: string | undefined;
  readonly onRetry?: () => void;
}

export const FailureNotice = ({ message, onRetry }: FailureNoticeProps) =>
  message === undefined ? undefined : (
    <Notice
      tone="error"
      action={
        onRetry === undefined ? undefined : (
          <Button variant="outline" size="sm" onClick={onRetry}>
            {m.accounting_retry()}
          </Button>
        )
      }
    >
      {message}
    </Notice>
  );
