import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { zusPeriods } from "@ksiega/client-runtime/accounting";
import { Button } from "@ksiega/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@ksiega/ui/components/card";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";

import { m } from "../../../paraglide/messages.js";
import { ZusPeriodsEditor } from "../forms/zus-periods-form.tsx";
import { accountingFailureMessage } from "./accounting-format.ts";

export const ZusPeriodsCard = () => {
  const result = useAtomValue(zusPeriods);
  const refresh = useAtomRefresh(zusPeriods);
  const periods = Option.getOrUndefined(AsyncResult.value(result));
  const failure = accountingFailureMessage(result);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Okresy ZUS</CardTitle>
        <CardDescription>
          Który rodzaj składek ZUS obowiązywał od kiedy do kiedy. W każdym miesiącu okresu składka
          zdrowotna jest należna w całości, a składki społeczne za niepełny miesiąc liczone są
          proporcjonalnie do liczby dni.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {failure !== undefined && periods === undefined ? (
          <div role="alert" className="flex items-center justify-between gap-3 text-sm">
            <span className="text-destructive">{failure}</span>
            <Button variant="outline" size="sm" onClick={refresh}>
              {m.accounting_retry()}
            </Button>
          </div>
        ) : periods === undefined ? (
          <p className="text-sm text-muted-foreground">Wczytywanie okresów ZUS…</p>
        ) : (
          <ZusPeriodsEditor initial={periods} />
        )}
      </CardContent>
    </Card>
  );
};
