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

## Sending an Invoice to KSeF

An invoice that reached KSeF cannot be taken back, so the send flow is built to hand each invoice to KSeF once, whatever fails in between. Accounting ADR 0004 covers the aggregate; this section covers the flow.

- **Every step is one statement that names the status it expects.** `freeze` moves a Draft at the reviewed revision to Sending, `recordSubmission` moves Sending to Processing, `accept` moves Processing to Accepted, `reject` moves Sending or Processing back to Draft. A step that finds another status changes nothing and returns none, and the service reads the row again. No step needs a transaction.
- **The XML is built once.** `freeze` stores the FA(3) text with the row. Every submission, the first and every retry, sends those stored bytes, and `getInvoiceXml` returns them. Building the XML again would change `DataWytworzeniaFa` and with it the file hash that KSeF uses to recognise a repeat.
- **One request at a time may submit.** Before calling KSeF a request claims the Sending row by writing `submissionClaimedAt`. A second request finds the claim and returns the invoice as it is. A claim older than two minutes is stale: its request is taken for dead, and the next `checkInvoice` submits again. A failed call does not give the claim back, so an invoice of unknown fate also waits two minutes.
- **A submission has three answers.** Taken: the invoice becomes Processing with KSeF's references. Refused: KSeF certainly does not have the file (the token was refused, the session did not open, the send answered 4xx), so the draft reopens with the reason and its number is free again. Unknown: the call broke after the file may have left, so the invoice stays Sending with `lastFailure`.
- **A repeat is settled by KSeF's duplicate answer.** When a retry sends a file that did arrive the first time, KSeF reports a duplicate and names the session that took the original. `locateInvoice` reads that session's invoice list and compares file hashes. A match means the first attempt was accepted, and the Invoice takes that KSeF Number. No match, or a session this token has no access to, means another invoice holds the number in KSeF, and the draft reopens saying so. Any other failure to read the session leaves the Invoice Processing with `lastFailure`, because a draft reopened by mistake could be sent again under a new number.
- **The search by number is the fallback.** `locateInvoice` queries the invoice metadata by number and issue date only when KSeF's duplicate answer names no session. That index can lag behind an invoice KSeF already accepted, so it is not asked when the session list can answer.
- **Booking comes before acceptance.** On acceptance `bookInvoiceOnce` inserts the Revenue Entry, then `accept` moves the row. `bookInvoiceOnce` is one insert that does nothing when the invoice already has an entry or the register already holds that KSeF Number. A crash between the two leaves the row Processing, and the next check runs both again. Only a Planned Revenue Booking is booked.
- **The KSeF import skips what the app sent.** The Revenue Entry carries the KSeF Number, so `listExistingKsefNumbers` reports it and the import leaves that invoice out.
- **An invoice stays with the environment it went to.** The row keeps `ksefEnvironment`, and every later call for it uses that environment and the seller NIP printed on the document. When the KSeF Connection is gone or points at another environment, no call is made, `lastFailure` says why, and the invoice waits until a matching connection is saved.
- **Nothing moves in the background.** An invoice on its way advances when `sendInvoice` or `checkInvoice` is called for it. There is no scheduled job.
- **The Entry Date is today in `Europe/Warsaw`,** not the UTC date, so an invoice accepted after midnight local time is entered under the new day.

## FA(3) XML traps

The schema is `FA(3)` version `1-0E` (`http://crd.gov.pl/wzor/2025/06/25/13775/`), vendored in `tools/fa-xsd/` with the three shared schemas it imports.

- **The schema is checked on five golden files, not at run time.** The Worker has no XSD validator, so a file the schema refuses would only fail in KSeF. `packages/core/src/accounting/fa3-samples/` holds the builder's output for five documents; a unit test compares each file with the builder byte for byte, and `pnpm check:fa-xsd` validates the files with `xmllint --noout --nonet`. After a change to the builder, regenerate the files with `vp test -u` in `packages/core` and run `pnpm check:fa-xsd`.
- **Each VAT Treatment has its own total field and line marking.** Exempt: `P_13_7`, `P_12` = `zw`, `P_19` with the basis text in `P_19A`. Reverse charge in the EU: `P_13_9`, `np II`, `P_18` = 1, `PrefiksPodatnika` = `PL`, `P_19N`. Outside the EU: `P_13_8`, `np I`, `P_19N`. `vatMarkingOf` holds all of it.
- **`KodUE` takes only the schema's 28 codes.** `TKodyKrajowUE` lists the member states with Greece as `EL`, plus `XI` for Northern Ireland. `EuVatNumber` accepts exactly these prefixes from `EU_VAT_PREFIXES`, and a unit test reads the vendored schema and fails when the two lists differ. A company outside the Union is a Foreign identifier, which the file writes as `NrID`.
- **`NrRB` follows the currency.** A PLN invoice prints the 26-digit number without `PL`; a foreign-currency invoice prints the IBAN with `PL`.
- **A paid invoice has no payment term.** With `paidOn` the file says `Zaplacono` and `DataZaplaty` and leaves `TerminPlatnosci` out.
- **Text is cleaned, not rejected.** Characters XML 1.0 does not allow are dropped before escaping, so a pasted control character cannot make the file malformed.
- **The accountant has not confirmed the tax wording.** The exemption text (`EXEMPTION_BASIS_TEXT`), the VAT markings (`vatMarkingOf`), the sale date and the missing exchange rate fields (`saleDateWhenNotTheIssueDate`), the account number form (`accountNumberOnInvoice`) and the buyer identifier (`buyerIdentification`) each live in one named place in `fa3-invoice.ts`.

## KSeF 2.0 Web Crypto trap

KSeF API 2.0 `GET /security/public-key-certificates` returns base64-encoded DER X.509 certificates, whereas Web Crypto `crypto.subtle.importKey("spki", ...)` accepts only the inner `SubjectPublicKeyInfo`. The KSeF adapter parses the DER TLV envelope directly to extract SPKI, then encrypts `{ksefToken}|{timestampMs}` with `RSA-OAEP` (`SHA-256`) so the adapter runs on Cloudflare Workers without Node-only crypto bindings.
