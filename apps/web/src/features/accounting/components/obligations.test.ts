import { Grosze, IsoDate, NonNegativeGrosze } from "@ksiega/domain/accounting/money";
import {
  DocumentNumber,
  RevenueEntry,
  RevenueEntryId,
} from "@ksiega/domain/accounting/revenue-entry";
import {
  ExpectedZusMonth,
  HealthInsuranceSettlement,
  TaxPeriodSummary,
  TaxYearSummary,
  ZusReconciliation,
} from "@ksiega/domain/accounting/tax-summary";
import { CalendarMonth, TaxYear } from "@ksiega/domain/accounting/zus-payment";
import { DateTime } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { monthlyRevenueGrosze, openObligations, zusMonthStatus } from "./obligations.ts";

const zero = NonNegativeGrosze.make(0);

const zusMonth = (
  month: number,
  dueDate: string,
  paidSocialGrosze: number,
  covered = true,
): ExpectedZusMonth =>
  new ExpectedZusMonth({
    month: CalendarMonth.make(month),
    dueDate: IsoDate.make(dueDate),
    regimes: covered ? ["full"] : [],
    ytdRevenueForHealthGrosze: Grosze.make(0),
    healthBracket: "up_to_60k",
    pensionGrosze: zero,
    disabilityGrosze: zero,
    sicknessGrosze: zero,
    accidentGrosze: zero,
    socialTotalGrosze: NonNegativeGrosze.make(covered ? 100_000 : 0),
    laborFundGrosze: zero,
    healthGrosze: zero,
    totalDueGrosze: NonNegativeGrosze.make(covered ? 100_000 : 0),
    paidSocialGrosze: NonNegativeGrosze.make(paidSocialGrosze),
    paidHealthGrosze: zero,
    paidLaborFundGrosze: zero,
    socialBalanceGrosze: Grosze.make(paidSocialGrosze - (covered ? 100_000 : 0)),
    healthBalanceGrosze: Grosze.make(0),
    laborFundBalanceGrosze: Grosze.make(0),
    isPaid: covered && paidSocialGrosze >= 100_000,
  });

const taxPeriod = (periodNumber: number, dueDate: string, totalTaxDuePln: number) =>
  new TaxPeriodSummary({
    periodNumber,
    label: `2026-${String(periodNumber).padStart(2, "0")}`,
    monthFrom: CalendarMonth.make(periodNumber),
    monthTo: CalendarMonth.make(periodNumber),
    dueDate: IsoDate.make(dueDate),
    totalRevenueGrosze: Grosze.make(0),
    socialPaidGrosze: zero,
    healthPaidGrosze: zero,
    healthDeductibleGrosze: zero,
    deductionAvailableGrosze: zero,
    deductionAppliedGrosze: zero,
    unusedDeductionCarryGrosze: zero,
    byRate: [],
    totalTaxDuePln,
  });

const summaryOf = (
  zusMonths: ReadonlyArray<ExpectedZusMonth>,
  periods: ReadonlyArray<TaxPeriodSummary>,
) =>
  new TaxYearSummary({
    year: TaxYear.make(2026),
    profileConfigured: true,
    settlementPeriod: "monthly",
    statutoryYearSupported: true,
    periods,
    zusMonths,
    zusReconciliation: new ZusReconciliation({
      dueGrosze: zero,
      paidGrosze: zero,
      balanceGrosze: Grosze.make(0),
      underpaidMonths: [],
      overpaidMonths: [],
    }),
    healthSettlement: new HealthInsuranceSettlement({
      ytdRevenueMinusSocialGrosze: Grosze.make(0),
      currentBracket: "up_to_60k",
      nextThresholdGrosze: NonNegativeGrosze.make(6_000_000),
      headroomToNextThresholdGrosze: Grosze.make(6_000_000),
      expectedAnnualHealthGrosze: zero,
      paidHealthGrosze: zero,
      accruedMonthlyHealthGrosze: zero,
      projectedAnnualAdjustmentGrosze: Grosze.make(0),
    }),
    totalRevenueGrosze: Grosze.make(0),
    totalTaxDuePln: 0,
    totalSocialPaidGrosze: zero,
    totalHealthPaidGrosze: zero,
    totalLaborFundPaidGrosze: zero,
  });

const today = IsoDate.make("2026-06-10");

describe("zusMonthStatus", () => {
  it("tells a paid, an upcoming, an overdue and an uncovered month apart", () => {
    expect(zusMonthStatus(zusMonth(4, "2026-05-20", 100_000), today)).toBe("paid");
    expect(zusMonthStatus(zusMonth(5, "2026-06-20", 0), today)).toBe("due");
    expect(zusMonthStatus(zusMonth(3, "2026-04-20", 40_000), today)).toBe("overdue");
    expect(zusMonthStatus(zusMonth(1, "2026-02-20", 0, false), today)).toBe("outside");
  });
});

describe("openObligations", () => {
  it("lists unpaid ZUS months and upcoming tax advances by due date, oldest first", () => {
    const summary = summaryOf(
      [
        zusMonth(3, "2026-04-20", 40_000),
        zusMonth(4, "2026-05-20", 100_000),
        zusMonth(5, "2026-06-20", 0),
      ],
      [
        taxPeriod(4, "2026-05-20", 1200),
        taxPeriod(5, "2026-06-20", 900),
        taxPeriod(6, "2026-07-20", 0),
      ],
    );

    expect(
      openObligations(summary, today).map((item) => [item.key, item.amountGrosze, item.overdue]),
    ).toEqual([
      ["zus-3", 60_000, true],
      ["zus-5", 100_000, false],
      ["tax-5", 90_000, false],
    ]);
  });
});

describe("monthlyRevenueGrosze", () => {
  it("sums revenue by the month of the revenue date, corrections included", () => {
    const entry = (sequence: number, revenueDate: string, amountGrosze: number) =>
      new RevenueEntry({
        id: RevenueEntryId.make(`00000000-0000-4000-8000-${String(sequence).padStart(12, "0")}`),
        entryDate: IsoDate.make("2026-12-31"),
        revenueDate: IsoDate.make(revenueDate),
        documentNumber: DocumentNumber.make(`FV/${String(sequence)}`),
        ksefNumber: null,
        counterpartyCountryCode: null,
        counterpartyTaxId: null,
        amountGrosze: Grosze.make(amountGrosze),
        lumpSumRate: "12",
        notes: null,
        foreignCurrency: null,
        createdAt: DateTime.makeUnsafe("2026-12-31T10:00:00Z"),
      });

    const months = monthlyRevenueGrosze([
      entry(1, "2026-01-05", 100_000),
      entry(2, "2026-01-31", -20_000),
      entry(3, "2026-12-01", 50_000),
    ]);

    expect(months).toHaveLength(12);
    expect(months[0]).toBe(80_000);
    expect(months[11]).toBe(50_000);
    expect(months[5]).toBe(0);
  });
});
