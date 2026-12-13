import {
  Grosze,
  IsoDate,
  LUMP_SUM_RATES,
  NonNegativeGrosze,
} from "@ksiega/domain/accounting/money";
import type { LumpSumRate } from "@ksiega/domain/accounting/money";
import type { RevenueEntry } from "@ksiega/domain/accounting/revenue-entry";
import {
  ExpectedZusMonth,
  HealthInsuranceSettlement,
  RateBreakdown,
  TaxPeriodSummary,
  TaxYearSummary,
  ZusReconciliation,
} from "@ksiega/domain/accounting/tax-summary";
import type { TaxpayerProfile } from "@ksiega/domain/accounting/taxpayer-profile";
import { CalendarMonth } from "@ksiega/domain/accounting/zus-payment";
import type { TaxYear, ZusPayment } from "@ksiega/domain/accounting/zus-payment";
import type { ZusPeriod } from "@ksiega/domain/accounting/zus-period";
import { Match } from "effect";

import { zusCoverageOfMonth } from "./zus-period-rules.ts";
import {
  computeSocialForSegments,
  healthBracketForRevenue,
  monthlyHealthGroszeForBracket,
  roundHalfUp,
  zusParametersForYear,
} from "./zus-tables.ts";

const RATE_TENTHS: Readonly<Record<LumpSumRate, number>> = {
  "17": 170,
  "15": 150,
  "14": 140,
  "12.5": 125,
  "12": 120,
  "10": 100,
  "8.5": 85,
  "5.5": 55,
  "3": 30,
};

const pad2 = (value: number): string => String(value).padStart(2, "0");

const monthOfIsoDate = (isoDate: string): number => Number(isoDate.slice(5, 7));

const yearOfIsoDate = (isoDate: string): number => Number(isoDate.slice(0, 4));

const dueDateForMonth = (year: number, month: number): IsoDate =>
  month === 12
    ? IsoDate.make(`${String(year + 1)}-01-20`)
    : IsoDate.make(`${String(year)}-${pad2(month + 1)}-20`);

export const convertForeignMinorToPlnGrosze = (
  originalAmountMinor: number,
  exchangeRateScaled: number,
): Grosze => Grosze.make(roundHalfUp(originalAmountMinor * exchangeRateScaled, 10_000));

interface DeductionAllocation {
  readonly allocations: ReadonlyMap<LumpSumRate, number>;
  readonly appliedGrosze: number;
}

const allocateProportionalDeduction = (
  revenueByRate: ReadonlyArray<{ readonly rate: LumpSumRate; readonly revenueGrosze: number }>,
  deductionAvailableGrosze: number,
): DeductionAllocation => {
  const positive = revenueByRate.filter((item) => item.revenueGrosze > 0);
  const totalPositive = positive.reduce((sum, item) => sum + item.revenueGrosze, 0);

  if (deductionAvailableGrosze <= 0 || totalPositive <= 0) {
    return { allocations: new Map(), appliedGrosze: 0 };
  }

  const toApply = Math.min(deductionAvailableGrosze, totalPositive);
  const allocations = new Map<LumpSumRate, number>();
  let allocated = 0;

  for (let index = 0; index < positive.length; index += 1) {
    const item = positive[index];

    if (item === undefined) continue;

    const isLast = index === positive.length - 1;

    const rawShare = isLast
      ? toApply - allocated
      : roundHalfUp(toApply * item.revenueGrosze, totalPositive);

    const bounded = Math.max(0, Math.min(rawShare, item.revenueGrosze, toApply - allocated));

    allocations.set(item.rate, bounded);
    allocated += bounded;
  }

  return { allocations, appliedGrosze: allocated };
};

interface PeriodDefinition {
  readonly periodNumber: number;
  readonly label: string;
  readonly monthFrom: CalendarMonth;
  readonly monthTo: CalendarMonth;
  readonly dueDate: IsoDate;
}

const buildPeriods = (
  year: number,
  settlementPeriod: "monthly" | "quarterly",
): ReadonlyArray<PeriodDefinition> =>
  Match.value(settlementPeriod).pipe(
    Match.when("monthly", () =>
      Array.from({ length: 12 }, (_, index) => {
        const month = index + 1;

        return {
          periodNumber: month,
          label: `${String(year)}-${pad2(month)}`,
          monthFrom: CalendarMonth.make(month),
          monthTo: CalendarMonth.make(month),
          dueDate: dueDateForMonth(year, month),
        };
      }),
    ),
    Match.when("quarterly", () =>
      Array.from({ length: 4 }, (_, index) => {
        const quarter = index + 1;
        const monthFrom = index * 3 + 1;
        const monthTo = monthFrom + 2;

        return {
          periodNumber: quarter,
          label: `Q${String(quarter)} ${String(year)}`,
          monthFrom: CalendarMonth.make(monthFrom),
          monthTo: CalendarMonth.make(monthTo),
          dueDate: dueDateForMonth(year, monthTo),
        };
      }),
    ),
    Match.exhaustive,
  );

export const computeTaxYearSummary = (
  year: TaxYear,
  profile: TaxpayerProfile | null,
  entries: ReadonlyArray<RevenueEntry>,
  payments: ReadonlyArray<ZusPayment>,
  zusPeriods: ReadonlyArray<ZusPeriod>,
): TaxYearSummary => {
  const settlementPeriod = profile?.settlementPeriod ?? "monthly";
  const accidentRateBps = profile?.accidentRateBps ?? 167;
  const healthCalcMethod = profile?.healthCalcMethod ?? "progressive";
  const priorYearRevenueGrosze = profile?.priorYearRevenueGrosze ?? 0;

  const { parameters, exact: statutoryYearSupported } = zusParametersForYear(year);

  const yearEntries = entries.filter((entry) => yearOfIsoDate(entry.revenueDate) === year);

  const paymentsPaidInYear = payments.filter(
    (payment) => yearOfIsoDate(payment.paymentDate) === year,
  );

  const paymentsForContributionYear = payments.filter(
    (payment) => payment.contributionYear === year,
  );

  const periodDefs = buildPeriods(year, settlementPeriod);
  const periods: Array<TaxPeriodSummary> = [];
  let carryDeductionGrosze = 0;

  for (const period of periodDefs) {
    const periodEntries = yearEntries.filter((entry) => {
      const month = monthOfIsoDate(entry.revenueDate);

      return month >= period.monthFrom && month <= period.monthTo;
    });

    const periodPayments = paymentsPaidInYear.filter((payment) => {
      const month = monthOfIsoDate(payment.paymentDate);

      return month >= period.monthFrom && month <= period.monthTo;
    });

    const rateSums = new Map<LumpSumRate, number>();

    for (const entry of periodEntries) {
      rateSums.set(entry.lumpSumRate, (rateSums.get(entry.lumpSumRate) ?? 0) + entry.amountGrosze);
    }

    const orderedRates = LUMP_SUM_RATES.flatMap((rate) => {
      const revenue = rateSums.get(rate);

      return revenue === undefined ? [] : [{ rate, revenueGrosze: revenue }];
    });

    const totalRevenueGrosze = orderedRates.reduce((sum, item) => sum + item.revenueGrosze, 0);
    const socialPaidGrosze = periodPayments.reduce((sum, item) => sum + item.socialGrosze, 0);
    const healthPaidGrosze = periodPayments.reduce((sum, item) => sum + item.healthGrosze, 0);
    const healthDeductibleGrosze = roundHalfUp(healthPaidGrosze, 2);

    const deductionAvailableGrosze =
      carryDeductionGrosze + socialPaidGrosze + healthDeductibleGrosze;

    const { allocations, appliedGrosze } = allocateProportionalDeduction(
      orderedRates,
      deductionAvailableGrosze,
    );

    carryDeductionGrosze = Math.max(0, deductionAvailableGrosze - appliedGrosze);

    const byRate = orderedRates.map(({ rate, revenueGrosze }) => {
      const deductionGrosze = allocations.get(rate) ?? 0;
      const netBaseGrosze = Math.max(0, revenueGrosze - deductionGrosze);
      const taxBasePln = roundHalfUp(netBaseGrosze, 100);
      const taxDuePln = roundHalfUp(taxBasePln * RATE_TENTHS[rate], 1000);

      return new RateBreakdown({
        rate,
        revenueGrosze: Grosze.make(revenueGrosze),
        deductionGrosze: NonNegativeGrosze.make(deductionGrosze),
        taxBasePln,
        taxDuePln,
      });
    });

    const totalTaxDuePln = byRate.reduce((sum, item) => sum + item.taxDuePln, 0);

    periods.push(
      new TaxPeriodSummary({
        periodNumber: period.periodNumber,
        label: period.label,
        monthFrom: period.monthFrom,
        monthTo: period.monthTo,
        dueDate: period.dueDate,
        totalRevenueGrosze: Grosze.make(totalRevenueGrosze),
        socialPaidGrosze: NonNegativeGrosze.make(socialPaidGrosze),
        healthPaidGrosze: NonNegativeGrosze.make(healthPaidGrosze),
        healthDeductibleGrosze: NonNegativeGrosze.make(healthDeductibleGrosze),
        deductionAvailableGrosze: NonNegativeGrosze.make(deductionAvailableGrosze),
        deductionAppliedGrosze: NonNegativeGrosze.make(appliedGrosze),
        unusedDeductionCarryGrosze: NonNegativeGrosze.make(carryDeductionGrosze),
        byRate,
        totalTaxDuePln,
      }),
    );
  }

  const zusMonths: Array<ExpectedZusMonth> = [];
  let ytdRevenueGrosze = 0;
  let ytdSocialPaidGrosze = 0;
  let accruedMonthlyHealthGrosze = 0;
  let coveredMonths = 0;

  for (let month = 1; month <= 12; month += 1) {
    const monthRevenue = yearEntries
      .filter((entry) => monthOfIsoDate(entry.revenueDate) === month)
      .reduce((sum, entry) => sum + entry.amountGrosze, 0);

    const monthPaidInCalendar = paymentsPaidInYear
      .filter((payment) => monthOfIsoDate(payment.paymentDate) === month)
      .reduce((sum, payment) => sum + payment.socialGrosze, 0);

    ytdRevenueGrosze += monthRevenue;
    ytdSocialPaidGrosze += monthPaidInCalendar;

    const ytdRevenueForHealth = Math.max(0, ytdRevenueGrosze - ytdSocialPaidGrosze);

    const bracketBasis =
      healthCalcMethod === "simplified" ? priorYearRevenueGrosze : ytdRevenueForHealth;

    const healthBracket = healthBracketForRevenue(bracketBasis, parameters);
    const { regimes, segments } = zusCoverageOfMonth(zusPeriods, year, month);
    const covered = segments.length > 0;
    const monthlySocial = computeSocialForSegments(segments, accidentRateBps, parameters);
    const healthGrosze = covered ? monthlyHealthGroszeForBracket(healthBracket, parameters) : 0;

    accruedMonthlyHealthGrosze += healthGrosze;
    coveredMonths += covered ? 1 : 0;

    const paidForMonth = paymentsForContributionYear.filter(
      (payment) => payment.contributionMonth === month,
    );

    const paidSocial = paidForMonth.reduce((sum, payment) => sum + payment.socialGrosze, 0);
    const paidHealth = paidForMonth.reduce((sum, payment) => sum + payment.healthGrosze, 0);
    const paidLaborFund = paidForMonth.reduce((sum, payment) => sum + payment.laborFundGrosze, 0);

    const totalDue = monthlySocial.socialTotalGrosze + monthlySocial.laborFundGrosze + healthGrosze;

    const socialBalance = paidSocial - monthlySocial.socialTotalGrosze;
    const healthBalance = paidHealth - healthGrosze;
    const laborFundBalance = paidLaborFund - monthlySocial.laborFundGrosze;
    const isPaid = socialBalance >= 0 && healthBalance >= 0 && laborFundBalance >= 0;

    zusMonths.push(
      new ExpectedZusMonth({
        month: CalendarMonth.make(month),
        dueDate: dueDateForMonth(year, month),
        regimes,
        ytdRevenueForHealthGrosze: Grosze.make(ytdRevenueForHealth),
        healthBracket,
        pensionGrosze: monthlySocial.pensionGrosze,
        disabilityGrosze: monthlySocial.disabilityGrosze,
        sicknessGrosze: monthlySocial.sicknessGrosze,
        accidentGrosze: monthlySocial.accidentGrosze,
        socialTotalGrosze: monthlySocial.socialTotalGrosze,
        laborFundGrosze: monthlySocial.laborFundGrosze,
        healthGrosze: NonNegativeGrosze.make(healthGrosze),
        totalDueGrosze: NonNegativeGrosze.make(totalDue),
        paidSocialGrosze: NonNegativeGrosze.make(paidSocial),
        paidHealthGrosze: NonNegativeGrosze.make(paidHealth),
        paidLaborFundGrosze: NonNegativeGrosze.make(paidLaborFund),
        socialBalanceGrosze: Grosze.make(socialBalance),
        healthBalanceGrosze: Grosze.make(healthBalance),
        laborFundBalanceGrosze: Grosze.make(laborFundBalance),
        isPaid,
      }),
    );
  }

  const totalRevenueGrosze = yearEntries.reduce((sum, entry) => sum + entry.amountGrosze, 0);
  const totalTaxDuePln = periods.reduce((sum, period) => sum + period.totalTaxDuePln, 0);

  const totalSocialPaidGrosze = paymentsPaidInYear.reduce(
    (sum, payment) => sum + payment.socialGrosze,
    0,
  );

  const totalHealthPaidGrosze = paymentsPaidInYear.reduce(
    (sum, payment) => sum + payment.healthGrosze,
    0,
  );

  const totalLaborFundPaidGrosze = paymentsPaidInYear.reduce(
    (sum, payment) => sum + payment.laborFundGrosze,
    0,
  );

  const annualRevenueForHealth = Math.max(0, totalRevenueGrosze - totalSocialPaidGrosze);
  const annualBracket = healthBracketForRevenue(annualRevenueForHealth, parameters);
  const annualMonthlyHealth = monthlyHealthGroszeForBracket(annualBracket, parameters);
  const expectedAnnualHealthGrosze = annualMonthlyHealth * coveredMonths;

  const nextThresholdGrosze = Match.value(annualBracket).pipe(
    Match.when("up_to_60k", () => NonNegativeGrosze.make(parameters.healthTier1LimitGrosze)),
    Match.when("60k_to_300k", () => NonNegativeGrosze.make(parameters.healthTier2LimitGrosze)),
    Match.when("over_300k", () => null),
    Match.exhaustive,
  );

  const headroomToNextThresholdGrosze =
    nextThresholdGrosze === null ? null : Grosze.make(nextThresholdGrosze - annualRevenueForHealth);

  const healthSettlement = new HealthInsuranceSettlement({
    ytdRevenueMinusSocialGrosze: Grosze.make(annualRevenueForHealth),
    currentBracket: annualBracket,
    nextThresholdGrosze,
    headroomToNextThresholdGrosze,
    expectedAnnualHealthGrosze: NonNegativeGrosze.make(expectedAnnualHealthGrosze),
    paidHealthGrosze: NonNegativeGrosze.make(totalHealthPaidGrosze),
    accruedMonthlyHealthGrosze: NonNegativeGrosze.make(accruedMonthlyHealthGrosze),
    projectedAnnualAdjustmentGrosze: Grosze.make(
      expectedAnnualHealthGrosze - accruedMonthlyHealthGrosze,
    ),
  });

  const zusDueGrosze = zusMonths.reduce((sum, month) => sum + month.totalDueGrosze, 0);

  const zusPaidGrosze = paymentsForContributionYear.reduce(
    (sum, payment) => sum + payment.socialGrosze + payment.healthGrosze + payment.laborFundGrosze,
    0,
  );

  const monthBalance = (month: ExpectedZusMonth): number =>
    month.socialBalanceGrosze + month.healthBalanceGrosze + month.laborFundBalanceGrosze;

  const zusReconciliation = new ZusReconciliation({
    dueGrosze: NonNegativeGrosze.make(zusDueGrosze),
    paidGrosze: NonNegativeGrosze.make(zusPaidGrosze),
    balanceGrosze: Grosze.make(zusPaidGrosze - zusDueGrosze),
    underpaidMonths: zusMonths.flatMap((month) => (month.isPaid ? [] : [month.month])),
    overpaidMonths: zusMonths.flatMap((month) =>
      month.isPaid && monthBalance(month) > 0 ? [month.month] : [],
    ),
  });

  return new TaxYearSummary({
    year,
    profileConfigured: profile !== null,
    settlementPeriod,
    statutoryYearSupported,
    periods,
    zusMonths,
    zusReconciliation,
    healthSettlement,
    totalRevenueGrosze: Grosze.make(totalRevenueGrosze),
    totalTaxDuePln,
    totalSocialPaidGrosze: NonNegativeGrosze.make(totalSocialPaidGrosze),
    totalHealthPaidGrosze: NonNegativeGrosze.make(totalHealthPaidGrosze),
    totalLaborFundPaidGrosze: NonNegativeGrosze.make(totalLaborFundPaidGrosze),
  });
};
