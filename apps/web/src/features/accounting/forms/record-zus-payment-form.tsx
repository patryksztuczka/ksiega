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
import { Input } from "@ksiega/ui/components/input";
import { Label } from "@ksiega/ui/components/label";
import { Option } from "effect";
import { useState } from "react";
import type { FormEvent } from "react";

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
  readonly onRecord: (input: NewZusPayment) => Promise<boolean>;
}

const groszeToInput = (grosze: number): string => formatGroszeDecimal(grosze).replace(".", ",");

export const RecordZusPaymentForm = ({ year, prefill, onRecord }: RecordZusPaymentFormProps) => {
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
    }
  };

  return (
    <form onSubmit={handleSubmit} className="grid gap-3 rounded-lg border bg-card p-4">
      <div className="grid gap-3 sm:grid-cols-5">
        <div className="grid gap-1.5">
          <Label htmlFor="zus-pay-date">Data zapłaty (przelewu)</Label>
          <Input
            id="zus-pay-date"
            type="date"
            value={paymentDate}
            onChange={(event) => setPaymentDate(event.target.value)}
            required
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="zus-month">Za miesiąc ({year})</Label>
          <select
            id="zus-month"
            value={contributionMonth}
            onChange={(event) => setContributionMonth(Number(event.target.value))}
            className="h-9 rounded-md border bg-background px-2.5 text-sm"
          >
            {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
              <option key={month} value={month}>
                {monthNamePl(month)}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="zus-social">Społeczne (odliczane)</Label>
          <Input
            id="zus-social"
            className="font-mono"
            placeholder="1788,29"
            value={social}
            onChange={(event) => setSocial(event.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="zus-health">Zdrowotna (50% odl.)</Label>
          <Input
            id="zus-health"
            className="font-mono"
            placeholder="498,35"
            value={health}
            onChange={(event) => setHealth(event.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="zus-fp">Fundusz Pracy (nieodl.)</Label>
          <Input
            id="zus-fp"
            className="font-mono"
            placeholder="138,47"
            value={laborFund}
            onChange={(event) => setLaborFund(event.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4 sm:items-end">
        <div className="grid gap-1.5 sm:col-span-3">
          <Label htmlFor="zus-notes">Uwagi (opcjonalnie, np. dopłata roczna zdrowotnej)</Label>
          <Input id="zus-notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </div>
        <Button type="submit" disabled={saving}>
          {saving ? "Zapisywanie…" : "Zaksięguj przelew ZUS"}
        </Button>
      </div>

      {error === undefined ? undefined : (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
};
