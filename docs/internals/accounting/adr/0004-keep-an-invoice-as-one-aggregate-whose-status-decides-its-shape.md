# Keep an Invoice as one aggregate whose status decides its shape

**Status:** accepted, 2026-12-14.

An Invoice starts as a half-empty Invoice Draft and ends as a document KSeF accepted, which the law then forbids changing. Sending cannot be undone, KSeF answers later, and the api can stop between any two steps. The obvious model is two things, a draft that is edited and an issued invoice that is not. That model needs a move from one to the other at the one step that must not fail halfway.

We keep one Invoice with one id from the first autosave to acceptance. Its status (Draft, Sending, Processing, Accepted) decides which data it holds. A Draft holds loose content in which any field may be missing. From Sending on it holds an Invoice Document, a Revenue Booking and the exact FA(3) XML, all written once when the User sends it. Every step forward is a single write that names the status it expects, so a repeated or interrupted step finds nothing to do. A rejection by KSeF turns the same Invoice back into a Draft with KSeF's reason.

A sent Invoice keeps its own copy of the seller and the buyer. It never reads the Taxpayer Profile or the saved Buyer again, so editing or removing either later cannot change an Invoice that exists. The link from an Invoice to its saved Buyer only feeds the Buyer list's count and last date, and removing the Buyer clears it. The XML is stored as sent, byte for byte, because a retry after a lost answer must send the same bytes for KSeF's duplicate rule to recognise them, and because the User may be asked for the file years later.

## Consequences

- One row has columns that are empty or set depending on its status. Database CHECK constraints tie them to the status, and the store decodes a row as a union keyed on it, so a row in an impossible state fails at the store and never reaches a service.
- The content is stored as documents, not as a column per field. A new draft field needs no migration. The price is that every later change to the Invoice Document must still decode Invoices accepted years earlier: add fields as optional, or version the document.
- Nothing in the database stops an update of an accepted Invoice. The store's writes each name the status they expect, and only those writes exist.
- Showing an old Invoice needs nothing but its own row. It does not parse the XML.

## Considered options

- **A table of drafts and a table of issued invoices.** The issued table could be insert-only with every column required. It lost because sending would move a row across two stores in one transaction, a rejection would move it back, the list would read both, and the id would either change at sending or be shared across tables.
- **Reference the saved Buyer and the Taxpayer Profile from a sent Invoice.** Rejected: an edit to either would rewrite invoices already delivered to KSeF.
- **Rebuild the XML from the Invoice Document when it is needed.** Rejected: a later change to the builder would produce different bytes for an invoice KSeF already holds.
