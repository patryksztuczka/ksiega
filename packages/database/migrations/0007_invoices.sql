create table "buyers" (
  "id" uuid primary key,
  "ownerId" text not null references "users" ("id") on delete cascade,
  "name" text not null check (char_length("name") between 1 and 512),
  "taxIdKind" text not null check ("taxIdKind" in ('polish_nip', 'eu_vat', 'foreign', 'none')),
  "taxIdValue" text,
  "countryCode" text not null check ("countryCode" ~ '^[A-Z]{2}$'),
  "street" text not null check (char_length("street") between 1 and 200),
  "postalCode" text not null check (char_length("postalCode") between 1 and 16),
  "city" text not null check (char_length("city") between 1 and 100),
  "email" text check ("email" is null or char_length("email") between 3 and 255),
  "updatedAt" timestamptz not null,
  constraint "buyers_tax_id_matches_kind" check (("taxIdKind" = 'none') = ("taxIdValue" is null)),
  constraint "buyers_polish_postal_code" check ("countryCode" <> 'PL' or "postalCode" ~ '^\d{2}-\d{3}$')
);

create index "buyers_ownerId_name_idx" on "buyers" ("ownerId", "name");

create table "invoices" (
  "id" uuid primary key,
  "ownerId" text not null references "users" ("id") on delete cascade,
  "status" text not null check ("status" in ('draft', 'sending', 'processing', 'accepted')),
  "revision" integer not null default 1 check ("revision" >= 1),
  "buyerId" uuid references "buyers" ("id") on delete set null,

  "draft" jsonb,
  "rejection" jsonb,

  "document" jsonb,
  "booking" jsonb,
  "xml" text,
  "ksefEnvironment" text check ("ksefEnvironment" is null or "ksefEnvironment" in ('test', 'demo', 'prod')),
  "frozenAt" timestamptz,

  "submissionClaimedAt" timestamptz,
  "lastFailure" text,
  "ksefSessionReference" text,
  "ksefInvoiceReference" text,
  "submittedAt" timestamptz,

  "ksefNumber" text,
  "acceptedAt" timestamptz,

  "createdAt" timestamptz not null,
  "updatedAt" timestamptz not null,

  constraint "invoices_draft_has_content" check (("status" = 'draft') = ("draft" is not null)),
  constraint "invoices_sent_is_frozen" check (
    "status" = 'draft' or (
      "document" is not null and "booking" is not null and "xml" is not null
      and "ksefEnvironment" is not null and "frozenAt" is not null
    )
  ),
  constraint "invoices_draft_has_nothing_frozen" check (
    "status" <> 'draft' or (
      "document" is null and "booking" is null and "xml" is null and "ksefEnvironment" is null
      and "frozenAt" is null and "submissionClaimedAt" is null and "lastFailure" is null
    )
  ),
  constraint "invoices_rejection_only_on_draft" check ("rejection" is null or "status" = 'draft'),
  constraint "invoices_unsubmitted_has_no_reference" check (
    "status" not in ('draft', 'sending') or (
      "ksefSessionReference" is null and "ksefInvoiceReference" is null and "submittedAt" is null
    )
  ),
  constraint "invoices_submitted_has_reference" check (
    "status" not in ('processing', 'accepted') or (
      "ksefSessionReference" is not null and "ksefInvoiceReference" is not null and "submittedAt" is not null
    )
  ),
  constraint "invoices_accepted_has_ksef_number" check (
    ("status" = 'accepted') = ("ksefNumber" is not null)
    and ("status" = 'accepted') = ("acceptedAt" is not null)
  )
);

create index "invoices_ownerId_status_idx" on "invoices" ("ownerId", "status");

create unique index "invoices_ownerId_number_sent_idx" on "invoices" ("ownerId", ("document" ->> 'number')) where "status" <> 'draft';

create unique index "invoices_ownerId_ksefNumber_idx" on "invoices" ("ownerId", "ksefNumber") where "ksefNumber" is not null;

create index "invoices_buyerId_idx" on "invoices" ("buyerId") where "buyerId" is not null;

alter table "revenue_entries" add column "invoiceId" uuid references "invoices" ("id") on delete set null;

create unique index "revenue_entries_invoiceId_idx" on "revenue_entries" ("invoiceId") where "invoiceId" is not null;
