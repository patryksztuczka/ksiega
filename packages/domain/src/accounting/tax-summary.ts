import { Schema } from "effect";

import { Grosze, IsoDate, LumpSumRate, NonNegativeGrosze } from "./money.ts";
import { SettlementPeriod, ZusRegime } from "./taxpayer-profile.ts";
import { CalendarMonth, TaxYear } from "./zus-payment.ts";

export const HealthBracket = Schema.Literals(["up_to_60k", "60k_to_300k", "over_300k"]);

export type HealthBracket = typeof HealthBracket.Type;

export class RateBreakdown extends Schema.Class<RateBreakdown, { readonly brand: unique symbol }>(
  "RateBreakdown",
)({
  rate: LumpSumRate,
  revenueGrosze: Grosze,
  deductionGrosze: NonNegativeGrosze,
  taxBasePln: Schema.Int,
  taxDuePln: Schema.Int,
}) {}

export class TaxPeriodSummary extends Schema.Class<
  TaxPeriodSummary,
  { readonly brand: unique symbol }
>("TaxPeriodSummary")({
  periodNumber: Schema.Int,
  label: Schema.String,
  monthFrom: CalendarMonth,
  monthTo: CalendarMonth,
  dueDate: IsoDate,
  totalRevenueGrosze: Grosze,
  socialPaidGrosze: NonNegativeGrosze,
  healthPaidGrosze: NonNegativeGrosze,
  healthDeductibleGrosze: NonNegativeGrosze,
  deductionAvailableGrosze: NonNegativeGrosze,
  deductionAppliedGrosze: NonNegativeGrosze,
  unusedDeductionCarryGrosze: NonNegativeGrosze,
  byRate: Schema.Array(RateBreakdown),
  totalTaxDuePln: Schema.Int,
}) {}

export class ExpectedZusMonth extends Schema.Class<
  ExpectedZusMonth,
  { readonly brand: unique symbol }
>("ExpectedZusMonth")({
  month: CalendarMonth,
  dueDate: IsoDate,
  ytdRevenueForHealthGrosze: Grosze,
  healthBracket: HealthBracket,
  pensionGrosze: NonNegativeGrosze,
  disabilityGrosze: NonNegativeGrosze,
  sicknessGrosze: NonNegativeGrosze,
  accidentGrosze: NonNegativeGrosze,
  socialTotalGrosze: NonNegativeGrosze,
  laborFundGrosze: NonNegativeGrosze,
  healthGrosze: NonNegativeGrosze,
  totalDueGrosze: NonNegativeGrosze,
  paidSocialGrosze: NonNegativeGrosze,
  paidHealthGrosze: NonNegativeGrosze,
  paidLaborFundGrosze: NonNegativeGrosze,
  isPaid: Schema.Boolean,
}) {}

export class HealthInsuranceSettlement extends Schema.Class<
  HealthInsuranceSettlement,
  { readonly brand: unique symbol }
>("HealthInsuranceSettlement")({
  ytdRevenueMinusSocialGrosze: Grosze,
  currentBracket: HealthBracket,
  nextThresholdGrosze: Schema.NullOr(NonNegativeGrosze),
  headroomToNextThresholdGrosze: Schema.NullOr(Grosze),
  expectedAnnualHealthGrosze: NonNegativeGrosze,
  paidHealthGrosze: NonNegativeGrosze,
  accruedMonthlyHealthGrosze: NonNegativeGrosze,
  projectedAnnualAdjustmentGrosze: Grosze,
}) {}

export class TaxYearSummary extends Schema.Class<TaxYearSummary, { readonly brand: unique symbol }>(
  "TaxYearSummary",
)({
  year: TaxYear,
  profileConfigured: Schema.Boolean,
  settlementPeriod: SettlementPeriod,
  zusRegime: ZusRegime,
  statutoryYearSupported: Schema.Boolean,
  periods: Schema.Array(TaxPeriodSummary),
  zusMonths: Schema.Array(ExpectedZusMonth),
  healthSettlement: HealthInsuranceSettlement,
  totalRevenueGrosze: Grosze,
  totalTaxDuePln: Schema.Int,
  totalSocialPaidGrosze: NonNegativeGrosze,
  totalHealthPaidGrosze: NonNegativeGrosze,
  totalLaborFundPaidGrosze: NonNegativeGrosze,
}) {}
