# Separate expected ZUS calculations from paid ZUS deductions

**Status:** accepted, 2026-12-13.

Under Poland's Lump-Sum Income Tax Act (art. 11), a taxpayer may deduct social security contributions (emerytalne, rentowe, wypadkowe, chorobowe) and 50% of health insurance contributions only once they are actually paid in the tax year, and may never deduct the Labor Fund (Fundusz Pracy). Treating calculated monthly ZUS dues as automatic tax deductions would misstate tax advances whenever a payment is delayed, skipped, or adjusted (for example, after a mid-year sickness benefit or annual health-insurance surcharge).

We separate the two concepts. Statutory annual parameters and the Taxpayer Profile's ZUS Regime produce expected monthly ZUS amounts and year-end health-insurance threshold projections. Actual transfers are recorded as ZUS Payments with a payment date, contribution month, social amount, health amount, and Labor Fund amount. Lump-sum tax advances deduct only recorded ZUS Payments whose payment date falls in the tax year, excluding the Labor Fund.

## Consequences

- The UI can pre-fill a one-click ZUS Payment form from the calculated monthly dues while keeping tax calculations legally accurate to actual cash outflow.
- Unused social and 50% health deductions from a low-revenue month carry forward automatically within the same tax year when computing subsequent periods.
- Statutory annual ZUS tables live in versioned pure data so adding 2027 figures requires adding one year entry without schema changes.

## Considered options

- **Auto-deduct calculated dues without a payment ledger:** rejected because unpaid or late ZUS transfers cannot legally reduce a period's tax base, and annual health surcharges paid in May would be impossible to deduct.
