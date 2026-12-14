import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@ksiega/ui/components/card";
import { ChipInput } from "@ksiega/ui/components/chip-input";
import { Field } from "@ksiega/ui/components/field";
import { Input } from "@ksiega/ui/components/input";
import { BriefcaseBusinessIcon } from "lucide-react";

import type { usePkdCodesFields } from "./pkd-codes-fields.ts";
import { IconBubble } from "./stat-card.tsx";

export const PkdCodesCard = ({
  fields,
}: {
  readonly fields: ReturnType<typeof usePkdCodesFields>;
}) => (
  <Card>
    <CardHeader className="flex items-start gap-3">
      <IconBubble icon={BriefcaseBusinessIcon} />
      <div className="grid gap-1.5">
        <CardTitle>Działalność (PKD)</CardTitle>
        <CardDescription>
          Kody PKD z Twojego wpisu w CEIDG. Główny kod oznacza przeważającą działalność.
        </CardDescription>
      </div>
    </CardHeader>
    <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field
        label="Główny kod PKD (opcjonalnie)"
        htmlFor="prof-pkd-main"
        hint="Na przykład 62.01.Z. Możesz też wpisać 6201Z."
        error={fields.mainError}
      >
        <Input
          id="prof-pkd-main"
          className="font-mono"
          autoComplete="off"
          placeholder="62.01.Z"
          value={fields.mainCode}
          aria-invalid={fields.mainError !== undefined}
          onChange={(event) => fields.changeMainCode(event.target.value)}
          onBlur={fields.normaliseMainCode}
        />
      </Field>
      <Field
        className="lg:col-span-2"
        label="Pozostałe kody PKD (opcjonalnie)"
        htmlFor="prof-pkd-other"
        hint="Wpisz kod i naciśnij Enter albo przecinek. Możesz też wkleić całą listę."
        error={fields.otherError}
      >
        <ChipInput
          id="prof-pkd-other"
          className="font-mono"
          placeholder={fields.otherCodes.length === 0 ? "62.02.Z" : undefined}
          values={fields.otherCodes}
          draft={fields.otherDraft}
          aria-invalid={fields.otherError !== undefined}
          onDraftChange={fields.changeOtherDraft}
          onCommit={fields.enterOtherCodes}
          onRemove={fields.removeOtherCode}
          removeLabel={(code) => `Usuń kod ${code}`}
        />
      </Field>
    </CardContent>
  </Card>
);
