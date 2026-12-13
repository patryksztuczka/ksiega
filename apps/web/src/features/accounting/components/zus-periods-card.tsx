import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { zusPeriods } from "@ksiega/client-runtime/accounting";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@ksiega/ui/components/card";
import { Skeleton } from "@ksiega/ui/components/skeleton";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { CalendarRangeIcon } from "lucide-react";

import { ZusPeriodsEditor } from "../forms/zus-periods-form.tsx";
import { accountingFailureMessage } from "./accounting-format.ts";
import { FailureNotice } from "./failure-notice.tsx";
import { IconBubble } from "./stat-card.tsx";

export const ZusPeriodsCard = () => {
  const result = useAtomValue(zusPeriods);
  const refresh = useAtomRefresh(zusPeriods);
  const periods = Option.getOrUndefined(AsyncResult.value(result));
  const failure = accountingFailureMessage(result);

  return (
    <Card>
      <CardHeader className="flex items-start gap-3">
        <IconBubble icon={CalendarRangeIcon} />
        <div className="grid gap-1.5">
          <CardTitle>Okresy ZUS</CardTitle>
          <CardDescription>
            Który rodzaj składek ZUS obowiązywał od kiedy do kiedy. W każdym miesiącu okresu składka
            zdrowotna jest należna w całości, a składki społeczne za niepełny miesiąc liczone są
            proporcjonalnie do liczby dni.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        {failure !== undefined && periods === undefined ? (
          <FailureNotice message={failure} onRetry={refresh} />
        ) : periods === undefined ? (
          <div className="grid gap-3" aria-busy="true">
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
          </div>
        ) : (
          <ZusPeriodsEditor initial={periods} />
        )}
      </CardContent>
    </Card>
  );
};
