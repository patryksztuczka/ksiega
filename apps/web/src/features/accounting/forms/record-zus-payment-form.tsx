import {
  formatGroszeDecimal,
  IsoDate,
  NonNegativeGrosze,
  parseDecimalToGrosze,
} from "@ksiega/domain/accounting/money";
import { EntryNotes } from "@ksiega/domain/accounting/revenue-entry";
import { CalendarMonth } from "@ksiega/domain/accounting/zus-payment";
import type { NewZusPayment, TaxYear } from "@ksiega/domain/accounting/zus-payment";
import { Button } from "@ksiega/ui/components/button";
import { Field } from "@ksiega/ui/components/field";
import { Input } from "@ksiega/ui/components/input";
import { Select } from "@ksiega/ui/components/select";
import { SheetBody, SheetClose, SheetFooter } from "@ksiega/ui/components/sheet";
import { Option } from "effect";
import { useState } from "react";
import type { FormEvent } from "react";

import { Notice } from "../../../shared/feedback/notice.tsx";
import { monthNamePl, todayIsoDate } from "../components/accounting-format.ts";

export interface ZusPrefill {
  readonly month: number;
  readonly socialGrosze: number;
  readonly healthGrosze: number;
  readonly laborFundGrosze: number;
}

interface RecordZusPaymentFormProps {
  readonly year: TaxYear;
  readonly prefill: ZusPrefill | undefined;
  readonly failure?: string | undefined;
  readonly onRecord: (input: NewZusPayment) => Promise<boolean>;
  readonly onDone?: () => void;
}

const groszeToInput = (grosze: number): string => formatGroszeDecimal(grosze).replace(".", ",");

export const RecordZusPaymentForm = ({
  year,
  prefill,
  failure,
  onRecord,
  onDone,
}: RecordZusPaymentFormProps) => {
  const [paymentDate, setPaymentDate] = useState<string>(todayIsoDate());
  const [contributionMonth, setContributionMonth] = useState<number>(prefill?.month ?? 1);

  const [social, setSocial] = useState<string>(
    prefill === undefined ? "" : groszeToInput(prefill.socialGrosze),
  );

  const [health, setHealth] = useState<string>(
    prefill === undefined ? "" : groszeToInput(prefill.healthGrosze),
  );

  const [laborFund, setLaborFund] = useState<string>(
    prefill === undefined ? "0,00" : groszeToInput(prefill.laborFundGrosze),
  );

  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(undefined);

    if (!/^\d{4}-\d{2}-\d{2}$/u.test(paymentDate)) {
      setError("Podaj datę zapłaty w formacie RRRR-MM-DD.");

      return;
    }

    const socialGrosze = parseDecimalToGrosze(social === "" ? "0" : social);
    const healthGrosze = parseDecimalToGrosze(health === "" ? "0" : health);
    const laborFundGrosze = parseDecimalToGrosze(laborFund === "" ? "0" : laborFund);

    if (
      Option.isNone(socialGrosze) ||
      socialGrosze.value < 0 ||
      Option.isNone(healthGrosze) ||
      healthGrosze.value < 0 ||
      Option.isNone(laborFundGrosze) ||
      laborFundGrosze.value < 0
    ) {
      setError("Kwoty składek muszą być nieujemne (np. 1788,29).");

      return;
    }

    const trimmedNotes = notes.trim();

    setSaving(true);

    const ok = await onRecord({
      paymentDate: IsoDate.make(paymentDate),
      contributionYear: year,
      contributionMonth: CalendarMonth.make(contributionMonth),
      socialGrosze: NonNegativeGrosze.make(socialGrosze.value),
      healthGrosze: NonNegativeGrosze.make(healthGrosze.value),
      laborFundGrosze: NonNegativeGrosze.make(laborFundGrosze.value),
      notes: trimmedNotes === "" ? null : EntryNotes.make(trimmedNotes.slice(0, 256)),
    });

    setSaving(false);

    if (ok) {
      setNotes("");
      onDone?.();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
      <SheetBody className="grid content-start gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Data zapłaty (przelewu)" htmlFor="zus-pay-date">
            <Input
              id="zus-pay-date"
              type="date"
              value={paymentDate}
              onChange={(event) => setPaymentDate(event.target.value)}
              required
            />
          </Field>
          <Field label={`Za miesiąc (${String(year)})`} htmlFor="zus-month">
            <Select
              id="zus-month"
              value={contributionMonth}
              onChange={(event) => setContributionMonth(Number(event.target.value))}
            >
              {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
                <option key={month} value={month}>
                  {monthNamePl(month)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Społeczne (odliczane)" htmlFor="zus-social">
            <Input
              id="zus-social"
              className="figure"
              inputMode="decimal"
              placeholder="0,00"
              value={social}
              onChange={(event) => setSocial(event.target.value)}
            />
          </Field>
          <Field label="Zdrowotna (50% odl.)" htmlFor="zus-health">
            <Input
              id="zus-health"
              className="figure"
              inputMode="decimal"
              placeholder="0,00"
              value={health}
              onChange={(event) => setHealth(event.target.value)}
            />
          </Field>
          <Field label="Fundusz Pracy (nieodl.)" htmlFor="zus-fp">
            <Input
              id="zus-fp"
              className="figure"
              inputMode="decimal"
              placeholder="0,00"
              value={laborFund}
              onChange={(event) => setLaborFund(event.target.value)}
            />
          </Field>
        </div>
        <Field label="Uwagi (opcjonalnie, np. dopłata roczna zdrowotnej)" htmlFor="zus-notes">
          <Input id="zus-notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>

        {error === undefined ? undefined : <Notice tone="error">{error}</Notice>}
        {failure === undefined ? undefined : <Notice tone="error">{failure}</Notice>}
      </SheetBody>

      <SheetFooter>
        <SheetClose asChild>
          <Button type="button" variant="secondary">
            Anuluj
          </Button>
        </SheetClose>
        <Button type="submit" disabled={saving}>
          {saving ? "Zapisywanie…" : "Zaksięguj przelew ZUS"}
        </Button>
      </SheetFooter>
    </form>
  );
};
