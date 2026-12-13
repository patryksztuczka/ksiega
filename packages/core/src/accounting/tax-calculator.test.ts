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
    zusRegime: "full",
    voluntarySickness: true,
    accidentRateBps: AccidentRateBps.make(167),
    customSocialBaseGrosze: null,
    healthCalcMethod: "progressive",
    priorYearRevenueGrosze: null,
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
): ZusPayment =>
  new ZusPayment({
    id: ZusPaymentId.make(`10000000-0000-4000-8000-${String(index).padStart(12, "0")}`),
    paymentDate: IsoDate.make(paymentDate),
    contributionYear: TaxYear.make(2026),
    contributionMonth: CalendarMonth.make(contributionMonth),
    socialGrosze: NonNegativeGrosze.make(socialGrosze),
    healthGrosze: NonNegativeGrosze.make(healthGrosze),
    laborFundGrosze: NonNegativeGrosze.make(laborFundGrosze),
    notes: null,
    createdAt: NOW,
  });

describe("ZUS 2026 statutory tables", () => {
  it("matches exact 2026 Full ZUS and Preferential ZUS grosze figures", () => {
    const { parameters, exact } = zusParametersForYear(2026);

    assert.strictEqual(exact, true);

    const fullWithSickness = computeMonthlySocial("full", true, 167, null, parameters);

    assert.strictEqual(fullWithSickness.pensionGrosze, 110_327);
    assert.strictEqual(fullWithSickness.disabilityGrosze, 45_216);
    assert.strictEqual(fullWithSickness.sicknessGrosze, 13_847);
    assert.strictEqual(fullWithSickness.accidentGrosze, 9_439);
    assert.strictEqual(fullWithSickness.laborFundGrosze, 13_847);
    assert.strictEqual(
      fullWithSickness.socialTotalGrosze + fullWithSickness.laborFundGrosze,
      192_676,
    );

    const fullWithoutSickness = computeMonthlySocial("full", false, 167, null, parameters);

    assert.strictEqual(
      fullWithoutSickness.socialTotalGrosze + fullWithoutSickness.laborFundGrosze,
      178_829,
    );

    const preferentialWithSickness = computeMonthlySocial(
      "preferential",
      true,
      167,
      null,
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

    const summary = computeTaxYearSummary(TaxYear.make(2026), profile, entries, payments);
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

    const summary = computeTaxYearSummary(TaxYear.make(2026), profile, entries, payments);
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

    const summary = computeTaxYearSummary(TaxYear.make(2026), profile, entries, []);

    assert.strictEqual(summary.periods.length, 4);
    assert.strictEqual(summary.periods[0]?.totalRevenueGrosze, 800_000);
    assert.strictEqual(summary.periods[0]?.dueDate, "2026-04-20");
    assert.strictEqual(summary.periods[0]?.totalTaxDuePln, 960);

    assert.strictEqual(convertForeignMinorToPlnGrosze(100_000, 44_788), 447_880);
  });
});
