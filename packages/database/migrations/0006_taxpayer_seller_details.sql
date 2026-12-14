alter table "taxpayer_profiles"
  add column "businessName" text check ("businessName" is null or char_length("businessName") between 1 and 256),
  add column "businessCountryCode" text check ("businessCountryCode" is null or "businessCountryCode" ~ '^[A-Z]{2}$'),
  add column "businessStreet" text check ("businessStreet" is null or char_length("businessStreet") between 1 and 200),
  add column "businessPostalCode" text check ("businessPostalCode" is null or char_length("businessPostalCode") between 1 and 16),
  add column "businessCity" text check ("businessCity" is null or char_length("businessCity") between 1 and 100),
  add column "vatExemptionBasis" text not null default 'art113_1' check ("vatExemptionBasis" in ('art113_1', 'art113_9')),
  add check (num_nulls("businessCountryCode", "businessStreet", "businessPostalCode", "businessCity") in (0, 4)),
  add check ("businessCountryCode" is distinct from 'PL' or "businessPostalCode" ~ '^\d{2}-\d{3}$');

create table "taxpayer_bank_accounts" (
  "ownerId" text not null references "taxpayer_profiles" ("ownerId") on delete cascade,
  "currency" text not null check ("currency" ~ '^[A-Z]{3}$'),
  "position" smallint not null check ("position" between 0 and 9),
  "accountNumber" text not null check ("accountNumber" ~ '^(\d{26}|[A-Z]{2}\d{2}[A-Z0-9]{11,30})$'),
  "swift" text check ("swift" is null or "swift" ~ '^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$'),
  "bankName" text check ("bankName" is null or char_length("bankName") between 1 and 100),
  primary key ("ownerId", "currency"),
  unique ("ownerId", "position")
);
