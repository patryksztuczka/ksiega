import { Button } from "@ksiega/ui/components/button";
import { FileQuestionIcon } from "lucide-react";
import { Link } from "react-router";

import { EmptyState } from "../../../shared/feedback/empty-state.tsx";

export const InvoiceNotFound = () => (
  <div className="mx-auto w-full max-w-[640px] rounded-3xl bg-card shadow-card">
    <EmptyState
      icon={FileQuestionIcon}
      title="Nie ma takiej faktury"
      actions={
        <Button asChild>
          <Link to="/faktury">Wróć do faktur</Link>
        </Button>
      }
    >
      Adres jest niepełny albo faktura została usunięta.
    </EmptyState>
  </div>
);
