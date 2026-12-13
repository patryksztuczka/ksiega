# Accounting

Decisions and legal traps in the [Accounting](./GLOSSARY.md) context that a maintainer could break by reading code alone.

## JPK_EWP(4) XML traps

The official Ministry of Finance schema `Schemat_JPK_EWP(4)_v1-0.xsd` (`http://jpk.mf.gov.pl/wzor/2024/10/30/10301/`) has four non-obvious rules that cause Klient JPK WEB rejection if changed:

- **Namespace split inside `Podmiot1/OsobaFizyczna`.** The four base fields (`NIP`, `ImiePierwsze`, `Nazwisko`, `DataUrodzenia`) come from `etd:TIdentyfikatorOsobyFizycznej2` and must carry the `etd:` prefix (`http://crd.gov.pl/xml/schematy/dziedzinowe/mf/2022/01/05/eD/DefinicjeTypy/`). The extension elements `Email`, `Telefon`, and sibling `Kasowy_PIT` belong to the default `tns` namespace.
- **No zero-row export.** Even though `EWPWiersz` has `minOccurs="0"`, `EWPCtrl/LiczbaWierszy` uses `TNaturalnyJPK` with `minExclusive="0"`. Exporting an empty range is invalid XSD, so the exporter refuses an empty entry list before building XML.
- **Nine rates only.** `TStawkaPodatku` allows `17`, `15`, `14`, `12.5`, `12`, `10`, `8.5`, `5.5`, and `3`. There is no `2%` rate in `JPK_EWP(4)`.
- **One rate per row, individual documents only.** Unlike `JPK_EWP(3)`, version 4 stores one amount (`K_8`) and one rate (`K_9`) per `EWPWiersz`. An invoice split across multiple rates becomes multiple rows sharing `K_4` and `K_5`, numbered sequentially (`K_1` starting at 1 per exported file). Aggregate daily invoice summaries are forbidden by the 6 September 2025 regulation (Dz.U. z 2025 r. poz. 1294).

Offline XSD validation runs against the vendored Ministry of Finance schemas using `xmllint --noout --nonet`.

## Lump-sum tax and ZUS math traps

- **Proportional deductions across rates (art. 11 ust. 3).** When a period has revenue under more than one Lump-sum Rate, deductible social contributions and 50% of paid health contributions are allocated across rates in proportion to each rate's share of total positive revenue. Deductions reduce the tax base (never below zero), then each rate's rounded base (whole PLN, half-up per art. 63 Ordynacji podatkowej) is multiplied by its rate and rounded to whole PLN.
- **Expected dues come from ZUS Periods, month by month.** Each month owes what the ZUS Periods covering it owe. A month no period touches owes nothing, so months before the business started show zero. When a regime changes mid-month (Ulga na start ends on the 14th, Preferential ZUS starts on the 15th), each part of the month is computed on its own and the components are summed.
- **Social contributions are prorated, health never is.** For a part month, the social base becomes `round_half_up(base × days covered / days in month)` and the rates apply to that prorated base. The health contribution is the full monthly amount for the bracket in any month with at least one covered day, Ulga na start included, because Ulga na start waives social contributions only.
- **Labor Fund threshold uses the whole-month base.** Fundusz Pracy is due only when the regime's whole-month base reaches the minimum wage, which in practice means Full ZUS. In a part month it is then charged on the prorated base, even when that prorated base is below the minimum wage.
- **Reconciliation goes by contribution month, deductions by payment date.** A ZUS Reconciliation matches ZUS Payments to the contribution year and month they were paid for. Tax advances deduct ZUS Payments by the date they were paid (Accounting ADR 0002). A December contribution paid in January counts toward the old year's reconciliation and the new year's deductions.
- **Annual health settlement counts covered months only.** Expected annual health is the annual bracket's monthly amount times the number of months a ZUS Period covers, so a business that started in March is not charged for January and February.
- **Migrated periods start on 1 January.** Before ZUS Periods existed, the Taxpayer Profile held a single regime. Migration `0004_zus_periods` turned each profile's regime into one open-ended period starting on 1 January of the year the profile was last saved. Earlier history and mid-year starts have to be entered by the owner.
- **Labor Fund never reduces tax.** Fundusz Pracy (2.45% on Full ZUS) is tracked on ZUS Payments for cash-flow accuracy, never included in deductible social contributions.
- **Health-insurance revenue thresholds.** Thresholds (60 000 PLN and 300 000 PLN) compare year-to-date revenue minus deducted social contributions. Crossing a threshold in December triggers a retroactive surcharge for all months of the year in the annual ZUS settlement.
- **Foreign currency conversion (art. 11a ust. 1 PIT).** Foreign revenue converts to PLN using the NBP Table A mid-rate from the last business day strictly before the Revenue Date. The NBP adapter queries a 14-day range ending on `revenueDate - 1 day` in a single request and picks the latest published business day.

## KSeF 2.0 Web Crypto trap

KSeF API 2.0 `GET /security/public-key-certificates` returns base64-encoded DER X.509 certificates, whereas Web Crypto `crypto.subtle.importKey("spki", ...)` accepts only the inner `SubjectPublicKeyInfo`. The KSeF adapter parses the DER TLV envelope directly to extract SPKI, then encrypts `{ksefToken}|{timestampMs}` with `RSA-OAEP` (`SHA-256`) so the adapter runs on Cloudflare Workers without Node-only crypto bindings.
