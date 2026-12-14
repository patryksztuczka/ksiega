# Accounting

A sole proprietor's Polish lump-sum revenue register (ewidencja przychodów), tax and ZUS calculations, sales invoices written in the app and sent to KSeF 2.0, KSeF 2.0 sales invoice import, and JPK_EWP(4) XML export. Every record belongs to one User, referenced by id.

## Language

**Taxpayer Profile**:
The sole proprietor's statutory identification and tax regime settings used for lump-sum calculations and JPK_EWP(4) headers, together with the seller's details an invoice prints: the Business Name, the Business Address, the Bank Accounts and the VAT Exemption Basis. See [Accounting](./accounting.md).
_Avoid_: Company, account, settings

**Business Name**:
The firm name under which the sole proprietor trades, as entered in CEIDG, printed as the seller on an invoice. When a Taxpayer Profile has none, the first and last name stand in.
_Avoid_: Company name, trade name, brand

**Business Address**:
The address of the place of business, printed as the seller's address on an invoice.
_Avoid_: Company address, home address, registered office

**Bank Account**:
An account the seller is paid into, printed on invoices issued in its currency. A Taxpayer Profile holds at most one Bank Account per currency.
_Avoid_: Payment method, IBAN, wallet

**VAT Exemption Basis**:
The provision that frees a seller who is not an active VAT payer from VAT, written on every invoice: art. 113 ust. 1 of the VAT act (sales under the yearly limit) or art. 113 ust. 9 (a business started during the year).
_Avoid_: VAT status, exemption reason, VAT rate

**PKD Code**:
A code of the Polish Classification of Activities (Polska Klasyfikacja Działalności) naming one kind of business activity, such as `62.01.Z`. A Taxpayer Profile carries one main PKD Code for the predominant activity and a list of other PKD Codes, as the CEIDG entry does.
_Avoid_: Industry code, activity code, PKWiU

**Revenue Entry**:
One line in the statutory revenue register (ewidencja przychodów) recording a single PLN amount under a single Lump-sum Rate for one source document. One invoice spanning multiple rates produces multiple Revenue Entries sharing the same Document Number and KSeF Number. See [Accounting](./accounting.md).
_Avoid_: Invoice, transaction, record, row

**Lump-sum Rate**:
One of the nine statutory Polish ryczałt percentage rates permitted by JPK_EWP(4): 17%, 15%, 14%, 12.5%, 12%, 10%, 8.5%, 5.5%, or 3%.
_Avoid_: Tax bracket, VAT rate, tariff

**Amount**:
A signed integer value in Polish grosze (1/100 PLN), allowing negative entries for credit notes (korekty) without floating-point rounding drift (Accounting ADR 0001).
_Avoid_: Price, float, decimal

**Entry Date**:
The calendar date on which a Revenue Entry is recorded in the register.
_Avoid_: Created at, booking timestamp

**Revenue Date**:
The calendar date on which taxable revenue arose, assigning a Revenue Entry to its tax period and tax year.
_Avoid_: Issue date, payment date

**Document Number**:
The identifier of the source accounting document, such as an invoice number or internal voucher.
_Avoid_: Invoice id, reference

**KSeF Number**:
The official identifier assigned to a structured invoice by Poland's National e-Invoice System (KSeF).
_Avoid_: Invoice hash, external id

**Foreign Currency Basis**:
Original currency code, original amount, NBP Table A average exchange rate from the last business day preceding the Revenue Date, and NBP table identifier stored alongside a PLN Revenue Entry for auditability.
_Avoid_: FX rate, conversion metadata

**ZUS Payment**:
An actual social security, health insurance, or Labor Fund transfer paid to ZUS on a specific payment date for a specific contribution month (Accounting ADR 0002).
_Avoid_: ZUS bill, social security expense

**ZUS Regime**:
One of the four social contribution schemes a sole proprietor can be on: Ulga na start, Preferential ZUS, Mały ZUS Plus, or Full ZUS. It decides the social contribution base and nothing else. The interface calls it "tytuł ubezpieczenia", the name ZUS and accountants use.
_Avoid_: ZUS plan, tier

**ZUS Period**:
A date range, open-ended or closed, during which one ZUS Regime applied, with its voluntary sickness choice and, for Mały ZUS Plus, its own social base. Periods never overlap, and the months they cover decide which ZUS dues a year owes. See [Accounting](./accounting.md).
_Avoid_: ZUS history entry, regime change

**ZUS Reconciliation**:
Expected ZUS dues for a tax year compared with the ZUS Payments recorded for the same contribution months: the balance per month and component, the year total, and which months are underpaid or overpaid.
_Avoid_: ZUS balance, ZUS arrears report

**Tax Settlement Period**:
One monthly or quarterly window in a tax year for which lump-sum tax advances are computed from Revenue Entries and paid ZUS Payments.
_Avoid_: Billing cycle, interval

**Health Insurance Settlement**:
Year-to-date and annual reconciliation across the three ryczałt health-insurance revenue thresholds (60 000 PLN and 300 000 PLN), showing the active bracket, remaining headroom, and projected year-end adjustment.
_Avoid_: Health report, ZUS balance

**JPK_EWP(4) Export**:
An XML document conforming to the Ministry of Finance `JPK_EWP (4)` schema version `1-0`, prepared for local XSD verification and manual submission through Klient JPK WEB (Accounting ADR 0003).
_Avoid_: Tax return, XML dump, JPK file

**KSeF Connection**:
A User's link to a KSeF API 2.0 environment (`test`, `demo`, or `prod`) backed by an encrypted authorization token. It is used to retrieve sales invoices and to send Invoices. An Invoice remembers the environment it was sent to and is followed only through a KSeF Connection to that environment (Accounting ADR 0003). See [Accounting](./accounting.md).
_Avoid_: KSeF session, API key

**KSeF Invoice**:
A sales invoice retrieved from KSeF 2.0 together with its metadata and optional FA(3) line details, staged for rate assignment before booking into Revenue Entries. It was issued somewhere else; an invoice written in the app is an Invoice.
_Avoid_: Remote invoice, e-invoice

**Buyer**:
A customer (nabywca) saved for reuse: a name, one tax identifier (a Polish NIP, an EU VAT number, another foreign identifier, or none for a consumer), a postal address and an optional e-mail. An Invoice copies the Buyer's data when the Buyer is picked and never reads it again.
_Avoid_: Customer, client, counterparty, contractor

**Invoice**:
A sales invoice written in the app. It is an Invoice Draft until it is sent, then Sending while it is handed to KSeF, Processing while KSeF checks it, and Accepted once KSeF assigns its KSeF Number. When KSeF refuses or rejects it, it becomes an Invoice Draft again and carries KSeF's reason (Accounting ADR 0004).
_Avoid_: Issued invoice, sales document, KSeF Invoice

**Invoice Draft**:
An Invoice in the Draft status. It may be incomplete, can be edited and removed, and is the only status the User can change.
_Avoid_: Unsent invoice, proforma, template

**Invoice Document**:
The content of an Invoice as it is sent: seller, buyer, lines, total, payment, VAT Treatment and Lump-sum Rate. It is frozen at the moment of sending, together with its exact FA(3) XML, and holds its own copy of the seller's and the buyer's data.
_Avoid_: Snapshot, payload, invoice body

**VAT Treatment**:
How VAT applies to a whole Invoice: exempt under the seller's VAT Exemption Basis, reverse charge for a business in another EU member state, or outside Polish VAT for a buyer outside the EU.
_Avoid_: VAT rate, tax code

**Revenue Booking**:
What sending an Invoice means for the revenue register, fixed when the Invoice is sent. Either the Revenue Date, Lump-sum Rate, PLN Amount and Foreign Currency Basis of the Revenue Entry that acceptance will record, or the reason no Revenue Entry will be recorded: the invoice went to a KSeF test environment, or the seller settles on a cash basis and the buyer has not paid yet.
_Avoid_: Posting, booking entry

**User**:
Owned by Identity. For Accounting, the sole proprietor who owns a Taxpayer Profile, Revenue Entries, ZUS Periods, ZUS Payments, Buyers, Invoices, and KSeF Connection, referenced by id. See [Identity](../identity/GLOSSARY.md).
