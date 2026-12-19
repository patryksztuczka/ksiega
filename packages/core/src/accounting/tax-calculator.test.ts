import { assert, describe, it } from "@effect/vitest";
import { Grosze, IsoDate, NonNegativeGrosze } from "@ksiega/domain/accounting/money";
import {
  DocumentNumber,
  RevenueEntry,
  RevenueEntryId,
} from "@ksiega/domain/accounting/revenue-entry";
import { TaxOfficeCode } from "@ksiega/domain/accounting/tax-offices";
import {
  AccidentRateBps,
  FirstName,
  LastName,
  Nip,
  TaxpayerProfile,
} from "@ksiega/domain/accounting/taxpayer-profile";
import {
  CalendarMonth,
  TaxYear,
  ZusPayment,
  ZusPaymentId,
} from "@ksiega/domain/accounting/zus-payment";
import { ZusPeriod } from "@ksiega/domain/accounting/zus-period";
import type { ZusRegime } from "@ksiega/domain/accounting/zus-period";
import { DateTime } from "effect";

import { computeTaxYearSummary, convertForeignMinorToPlnGrosze } from "./tax-calculator.ts";
import {
  computeMonthlySocial,
  monthlyHealthGroszeForBracket,
  zusParametersForYear,
} from "./zus-tables.ts";

const NOW = DateTime.makeUnsafe("2026-06-15T10:00:00Z");

const makeProfile = (
  overrides: Partial<ConstructorParameters<typeof TaxpayerProfile>[0]> = {},
): TaxpayerProfile =>
  new TaxpayerProfile({
    nip: Nip.make("5261040828"),
    firstName: FirstName.make("Jan"),
    lastName: LastName.make("Kowalski"),
    birthDate: IsoDate.make("1990-05-15"),
    taxOfficeCode: TaxOfficeCode.make("1435"),
    email: null,
    phone: null,
    isVatPayer: true,
    cashBasisPit: false,
    settlementPeriod: "monthly",
    defaultRate: "12",
    accidentRateBps: AccidentRateBps.make(167),
    healthCalcMethod: "progressive",
    priorYearRevenueGrosze: null,
    mainPkdCode: null,
    otherPkdCodes: [],
    businessName: null,
    businessAddress: null,
    bankAccounts: [],
    vatExemptionBasis: "art113_1",
    updatedAt: NOW,
    ...overrides,
  });

const makeEntry = (
  index: number,
  revenueDate: string,
  amountGrosze: number,
  lumpSumRate: RevenueEntry["lumpSumRate"],
): RevenueEntry =>
  new RevenueEntry({
    id: RevenueEntryId.make(`00000000-0000-4000-8000-${String(index).padStart(12, "0")}`),
    entryDate: IsoDate.make(revenueDate),
    revenueDate: IsoDate.make(revenueDate),
    documentNumber: DocumentNumber.make(`FV/2026/${String(index)}`),
    ksefNumber: null,
    counterpartyCountryCode: null,
    counterpartyTaxId: null,
    amountGrosze: Grosze.make(amountGrosze),
    lumpSumRate,
    notes: null,
    foreignCurrency: null,
    createdAt: NOW,
  });

const makeZusPayment = (
  index: number,
  paymentDate: string,
  contributionMonth: number,
  socialGrosze: number,
  healthGrosze: number,
  laborFundGrosze: number,
  contributionYear = 2026,
): ZusPayment =>
  new ZusPayment({
    id: ZusPaymentId.make(`10000000-0000-4000-8000-${String(index).padStart(12, "0")}`),
    paymentDate: IsoDate.make(paymentDate),
    contributionYear: TaxYear.make(contributionYear),
    contributionMonth: CalendarMonth.make(contributionMonth),
    socialGrosze: NonNegativeGrosze.make(socialGrosze),
    healthGrosze: NonNegativeGrosze.make(healthGrosze),
    laborFundGrosze: NonNegativeGrosze.make(laborFundGrosze),
    notes: null,
    createdAt: NOW,
  });

const makePeriod = (
  regime: ZusRegime,
  startDate: string,
  endDate: string | null,
  voluntarySickness = false,
): ZusPeriod =>
  new ZusPeriod({
    regime,
    startDate: IsoDate.make(startDate),
    endDate: endDate === null ? null : IsoDate.make(endDate),
    voluntarySickness,
    customSocialBaseGrosze: null,
  });

const fullZusWithSickness2026 = [makePeriod("full", "2026-01-01", null, true)];

describe("ZUS 2026 statutory tables", () => {
  it("matches exact 2026 Full ZUS and Preferential ZUS grosze figures", () => {
    const { parameters, exact } = zusParametersForYear(2026);

    assert.strictEqual(exact, true);

    const fullWithSickness = computeMonthlySocial(
      { regime: "full", voluntarySickness: true, customSocialBaseGrosze: null },
      167,
      parameters,
    );

    assert.strictEqual(fullWithSickness.pensionGrosze, 110_327);
    assert.strictEqual(fullWithSickness.disabilityGrosze, 45_216);
    assert.strictEqual(fullWithSickness.sicknessGrosze, 13_847);
    assert.strictEqual(fullWithSickness.accidentGrosze, 9_439);
    assert.strictEqual(fullWithSickness.laborFundGrosze, 13_847);
    assert.strictEqual(
      fullWithSickness.socialTotalGrosze + fullWithSickness.laborFundGrosze,
      192_676,
    );

    const fullWithoutSickness = computeMonthlySocial(
      { regime: "full", voluntarySickness: false, customSocialBaseGrosze: null },
      167,
      parameters,
    );

    assert.strictEqual(
      fullWithoutSickness.socialTotalGrosze + fullWithoutSickness.laborFundGrosze,
      178_829,
    );

    const preferentialWithSickness = computeMonthlySocial(
      { regime: "preferential", voluntarySickness: true, customSocialBaseGrosze: null },
      167,
      parameters,
    );

    assert.strictEqual(preferentialWithSickness.pensionGrosze, 28_144);
    assert.strictEqual(preferentialWithSickness.disabilityGrosze, 11_534);
    assert.strictEqual(preferentialWithSickness.sicknessGrosze, 3_532);
    assert.strictEqual(preferentialWithSickness.accidentGrosze, 2_408);
    assert.strictEqual(preferentialWithSickness.laborFundGrosze, 0);
    assert.strictEqual(preferentialWithSickness.socialTotalGrosze, 45_618);

    assert.strictEqual(monthlyHealthGroszeForBracket("up_to_60k", parameters), 49_835);
    assert.strictEqual(monthlyHealthGroszeForBracket("60k_to_300k", parameters), 83_058);
    assert.strictEqual(monthlyHealthGroszeForBracket("over_300k", parameters), 149_504);
  });
});

describe("computeTaxYearSummary", () => {
  it("applies art. 11 ust. 3 proportional social and 50% health deductions and excludes Labor Fund", () => {
    const profile = makeProfile({ settlementPeriod: "monthly" });

    const entries = [
      makeEntry(1, "2026-01-15", 600_000, "8.5"),
      makeEntry(2, "2026-01-20", 400_000, "12"),
    ];

    const payments = [makeZusPayment(1, "2026-01-20", 1, 100_000, 49_835, 13_847)];

    const summary = computeTaxYearSummary(
      TaxYear.make(2026),
      profile,
      entries,
      payments,
      fullZusWithSickness2026,
    );

    const jan = summary.periods[0];

    assert.isDefined(jan);
    assert.strictEqual(jan.totalRevenueGrosze, 1_000_000);
    assert.strictEqual(jan.socialPaidGrosze, 100_000);
    assert.strictEqual(jan.healthDeductibleGrosze, 24_918);
    assert.strictEqual(jan.deductionAvailableGrosze, 124_918);
    assert.strictEqual(jan.deductionAppliedGrosze, 124_918);

    const rate12 = jan.byRate.find((item) => item.rate === "12");
    const rate85 = jan.byRate.find((item) => item.rate === "8.5");

    assert.isDefined(rate12);
    assert.isDefined(rate85);
    assert.strictEqual(rate12.deductionGrosze + rate85.deductionGrosze, 124_918);
    assert.strictEqual(rate12.deductionGrosze, 49_967);
    assert.strictEqual(rate85.deductionGrosze, 74_951);
    assert.strictEqual(rate12.taxBasePln, 3_500);
    assert.strictEqual(rate12.taxDuePln, 420);
    assert.strictEqual(rate85.taxBasePln, 5_250);
    assert.strictEqual(rate85.taxDuePln, 446);
    assert.strictEqual(jan.totalTaxDuePln, 866);
  });

  it("carries forward unused ZUS deductions from a zero-revenue month and tracks 60k health cliff", () => {
    const profile = makeProfile({ settlementPeriod: "monthly" });

    const entries = [
      makeEntry(1, "2026-02-28", 500_000, "12"),
      makeEntry(2, "2026-12-10", 6_500_000, "12"),
    ];

    const payments = [makeZusPayment(1, "2026-01-19", 1, 178_829, 49_835, 13_847)];

    const summary = computeTaxYearSummary(
      TaxYear.make(2026),
      profile,
      entries,
      payments,
      fullZusWithSickness2026,
    );

    const jan = summary.periods[0];
    const feb = summary.periods[1];

    assert.isDefined(jan);
    assert.isDefined(feb);
    assert.strictEqual(jan.deductionAppliedGrosze, 0);
    assert.strictEqual(jan.unusedDeductionCarryGrosze, 203_747);
    assert.strictEqual(feb.deductionAvailableGrosze, 203_747);
    assert.strictEqual(feb.deductionAppliedGrosze, 203_747);
    assert.strictEqual(feb.unusedDeductionCarryGrosze, 0);

    assert.strictEqual(summary.healthSettlement.currentBracket, "60k_to_300k");
    assert.strictEqual(summary.healthSettlement.expectedAnnualHealthGrosze, 83_058 * 12);
    assert.strictEqual(summary.healthSettlement.accruedMonthlyHealthGrosze, 49_835 * 11 + 83_058);
    assert.strictEqual(
      summary.healthSettlement.projectedAnnualAdjustmentGrosze,
      (83_058 - 49_835) * 11,
    );
  });

  it("supports quarterly settlement periods and foreign currency conversion", () => {
    const profile = makeProfile({ settlementPeriod: "quarterly" });

    const entries = [
      makeEntry(1, "2026-01-10", 1_000_000, "12"),
      makeEntry(2, "2026-03-20", -200_000, "12"),
    ];

    const summary = computeTaxYearSummary(
      TaxYear.make(2026),
      profile,
      entries,
      [],
      fullZusWithSickness2026,
    );

    assert.strictEqual(summary.periods.length, 4);
    assert.strictEqual(summary.periods[0]?.totalRevenueGrosze, 800_000);
    assert.strictEqual(summary.periods[0]?.dueDate, "2026-04-20");
    assert.strictEqual(summary.periods[0]?.totalTaxDuePln, 960);

    assert.strictEqual(convertForeignMinorToPlnGrosze(100_000, 44_788), 447_880);
  });
});

describe("computeTaxYearSummary with ZUS Periods", () => {
  const year2025 = TaxYear.make(2025);
  const healthUpTo60k2025 = 46_166;
  const preferentialSocial2025 = 40_860;

  it("owes nothing before the business starts, only health under ulga na start, then preferential social", () => {
    const summary = computeTaxYearSummary(
      year2025,
      makeProfile(),
      [],
      [],
      [
        makePeriod("ulga_na_start", "2025-03-15", "2025-09-30"),
        makePeriod("preferential", "2025-10-01", null),
      ],
    );

    const dues: ReadonlyArray<{
      readonly month: number;
      readonly regimes: ReadonlyArray<string>;
      readonly social: number;
      readonly laborFund: number;
      readonly health: number;
    }> = summary.zusMonths.map((month) => ({
      month: month.month,
      regimes: month.regimes,
      social: month.socialTotalGrosze,
      laborFund: month.laborFundGrosze,
      health: month.healthGrosze,
    }));

    const expected = [
      ...[1, 2].map((month) => ({ month, regimes: [], social: 0, laborFund: 0, health: 0 })),
      ...[3, 4, 5, 6, 7, 8, 9].map((month) => ({
        month,
        regimes: ["ulga_na_start"],
        social: 0,
        laborFund: 0,
        health: healthUpTo60k2025,
      })),
      ...[10, 11, 12].map((month) => ({
        month,
        regimes: ["preferential"],
        social: preferentialSocial2025,
        laborFund: 0,
        health: healthUpTo60k2025,
      })),
    ];

    assert.deepStrictEqual(dues, expected);

    const october = summary.zusMonths[9];

    assert.isDefined(october);
    assert.strictEqual(october.pensionGrosze, 27_324);
    assert.strictEqual(october.disabilityGrosze, 11_198);
    assert.strictEqual(october.sicknessGrosze, 0);
    assert.strictEqual(october.accidentGrosze, 2_338);
    assert.strictEqual(october.totalDueGrosze, 87_026);

    assert.strictEqual(summary.healthSettlement.expectedAnnualHealthGrosze, healthUpTo60k2025 * 10);
    assert.strictEqual(summary.healthSettlement.accruedMonthlyHealthGrosze, healthUpTo60k2025 * 10);
    assert.strictEqual(summary.zusReconciliation.dueGrosze, healthUpTo60k2025 * 10 + 40_860 * 3);
  });

  it("prorates social contributions for a period starting mid-month but charges full health", () => {
    const summary = computeTaxYearSummary(
      year2025,
      makeProfile(),
      [],
      [],
      [makePeriod("preferential", "2025-03-15", null)],
    );

    const march = summary.zusMonths[2];

    assert.isDefined(march);
    assert.deepStrictEqual(march.regimes, ["preferential"]);
    assert.strictEqual(march.pensionGrosze, 14_984);
    assert.strictEqual(march.disabilityGrosze, 6_141);
    assert.strictEqual(march.accidentGrosze, 1_282);
    assert.strictEqual(march.socialTotalGrosze, 22_407);
    assert.strictEqual(march.laborFundGrosze, 0);
    assert.strictEqual(march.healthGrosze, healthUpTo60k2025);
    assert.strictEqual(summary.zusMonths[1]?.totalDueGrosze, 0);
    assert.strictEqual(summary.zusMonths[3]?.socialTotalGrosze, preferentialSocial2025);
  });

  it("sums both periods of a month that switches regime mid-month", () => {
    const summary = computeTaxYearSummary(
      year2025,
      makeProfile(),
      [],
      [],
      [
        makePeriod("preferential", "2025-03-15", null),
        makePeriod("ulga_na_start", "2025-01-01", "2025-03-14"),
      ],
    );

    const march = summary.zusMonths[2];

    assert.isDefined(march);
    assert.deepStrictEqual(march.regimes, ["ulga_na_start", "preferential"]);
    assert.strictEqual(march.socialTotalGrosze, 22_407);
    assert.strictEqual(march.healthGrosze, healthUpTo60k2025);
  });

  it("charges the Labor Fund on a prorated Full ZUS base", () => {
    const summary = computeTaxYearSummary(
      year2025,
      makeProfile(),
      [],
      [],
      [makePeriod("full", "2025-06-16", null)],
    );

    const june = summary.zusMonths[5];

    assert.isDefined(june);
    assert.strictEqual(june.pensionGrosze, 50_789);
    assert.strictEqual(june.laborFundGrosze, 6_375);
  });

  it("reconciles expected dues against ZUS Payments per contribution month", () => {
    const summary = computeTaxYearSummary(
      year2025,
      makeProfile(),
      [],
      [
        makeZusPayment(1, "2025-01-10", 12, 99_999, 99_999, 0, 2024),
        makeZusPayment(2, "2025-02-20", 1, 40_860, 46_166, 0, 2025),
        makeZusPayment(3, "2025-03-20", 2, 40_000, 46_166, 0, 2025),
        makeZusPayment(4, "2025-04-20", 3, 41_000, 46_166, 0, 2025),
      ],
      [makePeriod("preferential", "2025-01-01", null)],
    );

    const balances = summary.zusMonths.slice(0, 4).map((month) => ({
      social: month.socialBalanceGrosze,
      health: month.healthBalanceGrosze,
      laborFund: month.laborFundBalanceGrosze,
      isPaid: month.isPaid,
    }));

    assert.deepStrictEqual(balances, [
      { social: 0, health: 0, laborFund: 0, isPaid: true },
      { social: -860, health: 0, laborFund: 0, isPaid: false },
      { social: 140, health: 0, laborFund: 0, isPaid: true },
      { social: -40_860, health: -46_166, laborFund: 0, isPaid: false },
    ]);

    const { dueGrosze, paidGrosze, balanceGrosze, underpaidMonths, overpaidMonths } =
      summary.zusReconciliation;

    assert.deepStrictEqual(
      { dueGrosze, paidGrosze, balanceGrosze, underpaidMonths, overpaidMonths },
      {
        dueGrosze: 87_026 * 12,
        paidGrosze: 87_026 + 86_166 + 87_166,
        balanceGrosze: 87_026 + 86_166 + 87_166 - 87_026 * 12,
        underpaidMonths: [2, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        overpaidMonths: [3],
      },
    );
  });
});
