import { NonNegativeGrosze } from "@ksiega/domain/accounting/money";
import type { HealthBracket } from "@ksiega/domain/accounting/tax-summary";
import type { ZusRegime } from "@ksiega/domain/accounting/taxpayer-profile";
import { Match } from "effect";

export interface AnnualZusParameters {
  readonly year: number;
  readonly forecastAvgWageGrosze: number;
  readonly minWageGrosze: number;
  readonly priorQ4AvgWageGrosze: number;
  readonly pensionRateBps: number;
  readonly disabilityRateBps: number;
  readonly sicknessRateBps: number;
  readonly laborFundRateBps: number;
  readonly healthRateBps: number;
  readonly healthTier1LimitGrosze: number;
  readonly healthTier2LimitGrosze: number;
}

const ZUS_2025: AnnualZusParameters = {
  year: 2025,
  forecastAvgWageGrosze: 867_300,
  minWageGrosze: 466_600,
  priorQ4AvgWageGrosze: 854_918,
  pensionRateBps: 1952,
  disabilityRateBps: 800,
  sicknessRateBps: 245,
  laborFundRateBps: 245,
  healthRateBps: 900,
  healthTier1LimitGrosze: 6_000_000,
  healthTier2LimitGrosze: 30_000_000,
};

const ZUS_2026: AnnualZusParameters = {
  year: 2026,
  forecastAvgWageGrosze: 942_000,
  minWageGrosze: 480_600,
  priorQ4AvgWageGrosze: 922_864,
  pensionRateBps: 1952,
  disabilityRateBps: 800,
  sicknessRateBps: 245,
  laborFundRateBps: 245,
  healthRateBps: 900,
  healthTier1LimitGrosze: 6_000_000,
  healthTier2LimitGrosze: 30_000_000,
};

const STATUTORY_ZUS_PARAMETERS = new Map<number, AnnualZusParameters>([
  [2025, ZUS_2025],
  [2026, ZUS_2026],
]);

export interface ResolvedZusParameters {
  readonly parameters: AnnualZusParameters;
  readonly exact: boolean;
}

export const zusParametersForYear = (year: number): ResolvedZusParameters => {
  const exact = STATUTORY_ZUS_PARAMETERS.get(year);

  if (exact !== undefined) return { parameters: exact, exact: true };

  return { parameters: ZUS_2026, exact: false };
};

export const roundHalfUp = (numerator: number, denominator: number): number => {
  if (numerator >= 0) {
    return Math.floor((numerator * 2 + denominator) / (denominator * 2));
  }

  return -Math.floor((-numerator * 2 + denominator) / (denominator * 2));
};

export const applyRateBps = (baseGrosze: number, rateBps: number): number =>
  roundHalfUp(baseGrosze * rateBps, 10_000);

export const healthBracketForRevenue = (
  revenueMinusSocialGrosze: number,
  parameters: AnnualZusParameters,
): HealthBracket => {
  if (revenueMinusSocialGrosze <= parameters.healthTier1LimitGrosze) return "up_to_60k";

  if (revenueMinusSocialGrosze <= parameters.healthTier2LimitGrosze) return "60k_to_300k";

  return "over_300k";
};

export const monthlyHealthGroszeForBracket = (
  bracket: HealthBracket,
  parameters: AnnualZusParameters,
): number => {
  const baseMultiplierPercent = Match.value(bracket).pipe(
    Match.when("up_to_60k", () => 60),
    Match.when("60k_to_300k", () => 100),
    Match.when("over_300k", () => 180),
    Match.exhaustive,
  );

  const healthBaseGrosze = roundHalfUp(
    parameters.priorQ4AvgWageGrosze * baseMultiplierPercent,
    100,
  );

  return applyRateBps(healthBaseGrosze, parameters.healthRateBps);
};

export interface MonthlySocialBreakdown {
  readonly pensionGrosze: NonNegativeGrosze;
  readonly disabilityGrosze: NonNegativeGrosze;
  readonly sicknessGrosze: NonNegativeGrosze;
  readonly accidentGrosze: NonNegativeGrosze;
  readonly socialTotalGrosze: NonNegativeGrosze;
  readonly laborFundGrosze: NonNegativeGrosze;
}

export const computeMonthlySocial = (
  regime: ZusRegime,
  voluntarySickness: boolean,
  accidentRateBps: number,
  customSocialBaseGrosze: number | null,
  parameters: AnnualZusParameters,
): MonthlySocialBreakdown => {
  const socialBaseGrosze = Match.value(regime).pipe(
    Match.when("ulga_na_start", () => 0),
    Match.when("preferential", () => roundHalfUp(parameters.minWageGrosze * 30, 100)),
    Match.when(
      "maly_zus_plus",
      () => customSocialBaseGrosze ?? roundHalfUp(parameters.minWageGrosze * 30, 100),
    ),
    Match.when("full", () => roundHalfUp(parameters.forecastAvgWageGrosze * 60, 100)),
    Match.exhaustive,
  );

  if (socialBaseGrosze <= 0) {
    const zero = NonNegativeGrosze.make(0);

    return {
      pensionGrosze: zero,
      disabilityGrosze: zero,
      sicknessGrosze: zero,
      accidentGrosze: zero,
      socialTotalGrosze: zero,
      laborFundGrosze: zero,
    };
  }

  const pension = applyRateBps(socialBaseGrosze, parameters.pensionRateBps);
  const disability = applyRateBps(socialBaseGrosze, parameters.disabilityRateBps);

  const sickness = voluntarySickness
    ? applyRateBps(socialBaseGrosze, parameters.sicknessRateBps)
    : 0;

  const accident = applyRateBps(socialBaseGrosze, accidentRateBps);

  const laborFund =
    socialBaseGrosze >= parameters.minWageGrosze
      ? applyRateBps(socialBaseGrosze, parameters.laborFundRateBps)
      : 0;

  return {
    pensionGrosze: NonNegativeGrosze.make(pension),
    disabilityGrosze: NonNegativeGrosze.make(disability),
    sicknessGrosze: NonNegativeGrosze.make(sickness),
    accidentGrosze: NonNegativeGrosze.make(accident),
    socialTotalGrosze: NonNegativeGrosze.make(pension + disability + sickness + accident),
    laborFundGrosze: NonNegativeGrosze.make(laborFund),
  };
};
