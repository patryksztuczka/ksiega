# Store monetary amounts as signed integer grosze

**Status:** accepted, 2026-12-13.

Polish lump-sum accounting requires exact two-decimal arithmetic for every Revenue Entry, `EWPCtrl` checksum, proportional ZUS deduction across multiple Lump-sum Rates, and whole-PLN tax rounding under art. 63 of the Tax Ordinance. Using IEEE 754 floats causes silent penny drift in sums, while arbitrary-precision decimal libraries add runtime dependencies across Worker and browser bundles.

We store and transport every PLN monetary value (and foreign-currency original amount in minor units) as a signed safe integer representing grosze (1/100 of the currency unit). Signed values are allowed on Revenue Entries so credit-note reductions (faktury korygujące in minus) subtract directly from period revenue and `EWPCtrl` totals. Conversions to decimal strings happen only at the XML, UI, and input boundaries.

## Consequences

- Every sum, proportion, and checksum in `packages/core` uses integer arithmetic with explicit half-up rounding, so `EWPCtrl/SumaPrzychodow` always equals the exact sum of `K_8` rows.
- Exchange rates (NBP Table A mid-rates with four decimal places) are stored as integer units scaled by 10 000 (`rateMicros` / `1e4` or exact `rateScaled` integer with 4 decimal places), avoiding float drift when converting foreign invoices into grosze.

## Considered options

- **JavaScript `number` in PLN:** rejected because `0.1 + 0.2` rounding drift breaks `EWPCtrl` checksums and tax rounding.
- **`decimal.js` or `big.js`:** rejected because integer grosze covers all Polish accounting precision with zero external dependencies and native JSON/Postgres integer storage.
