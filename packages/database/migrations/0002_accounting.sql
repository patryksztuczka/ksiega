create table "taxpayer_profiles" (
  "ownerId" text primary key references "users" ("id") on delete cascade,
  "nip" text not null check (char_length("nip") = 10),
  "firstName" text not null check (char_length("firstName") between 1 and 30),
  "lastName" text not null check (char_length("lastName") between 1 and 81),
  "birthDate" text not null check ("birthDate" ~ '^\d{4}-\d{2}-\d{2}$'),
  "taxOfficeCode" text not null check ("taxOfficeCode" ~ '^\d{4}$'),
  "email" text,
  "phone" text,
  "isVatPayer" boolean not null default true,
  "cashBasisPit" boolean not null default false,
  "settlementPeriod" text not null check ("settlementPeriod" in ('monthly', 'quarterly')),
  "defaultRate" text not null check ("defaultRate" in ('17', '15', '14', '12.5', '12', '10', '8.5', '5.5', '3')),
  "zusRegime" text not null check ("zusRegime" in ('ulga_na_start', 'preferential', 'maly_zus_plus', 'full')),
  "voluntarySickness" boolean not null default false,
  "accidentRateBps" integer not null default 167 check ("accidentRateBps" between 67 and 333),
  "customSocialBaseGrosze" bigint check ("customSocialBaseGrosze" is null or "customSocialBaseGrosze" >= 0),
  "healthCalcMethod" text not null default 'progressive' check ("healthCalcMethod" in ('progressive', 'simplified')),
  "priorYearRevenueGrosze" bigint check ("priorYearRevenueGrosze" is null or "priorYearRevenueGrosze" >= 0),
  "updatedAt" timestamptz not null
);

create table "revenue_entries" (
  "id" uuid primary key default gen_random_uuid(),
  "ownerId" text not null references "users" ("id") on delete cascade,
  "entryDate" text not null check ("entryDate" ~ '^\d{4}-\d{2}-\d{2}$'),
  "revenueDate" text not null check ("revenueDate" ~ '^\d{4}-\d{2}-\d{2}$'),
  "documentNumber" text not null check (char_length("documentNumber") between 1 and 256),
  "ksefNumber" text,
  "counterpartyCountryCode" text check ("counterpartyCountryCode" is null or "counterpartyCountryCode" ~ '^[A-Z]{2}$'),
  "counterpartyTaxId" text check ("counterpartyTaxId" is null or char_length("counterpartyTaxId") between 1 and 50),
  "amountGrosze" bigint not null,
  "lumpSumRate" text not null check ("lumpSumRate" in ('17', '15', '14', '12.5', '12', '10', '8.5', '5.5', '3')),
  "notes" text check ("notes" is null or char_length("notes") between 1 and 256),
  "originalCurrency" text check ("originalCurrency" is null or "originalCurrency" ~ '^[A-Z]{3}$'),
  "originalAmountMinor" bigint,
  "exchangeRateScaled" integer check ("exchangeRateScaled" is null or "exchangeRateScaled" > 0),
  "exchangeRateTable" text,
  "exchangeRateDate" text check ("exchangeRateDate" is null or "exchangeRateDate" ~ '^\d{4}-\d{2}-\d{2}$'),
  "createdAt" timestamptz not null
);

create index "revenue_entries_ownerId_revenueDate_idx" on "revenue_entries" ("ownerId", "revenueDate", "entryDate", "createdAt", "id");

create index "revenue_entries_ownerId_ksefNumber_idx" on "revenue_entries" ("ownerId", "ksefNumber") where "ksefNumber" is not null;

create table "zus_payments" (
  "id" uuid primary key default gen_random_uuid(),
  "ownerId" text not null references "users" ("id") on delete cascade,
  "paymentDate" text not null check ("paymentDate" ~ '^\d{4}-\d{2}-\d{2}$'),
  "contributionYear" integer not null check ("contributionYear" between 2020 and 2050),
  "contributionMonth" integer not null check ("contributionMonth" between 1 and 12),
  "socialGrosze" bigint not null check ("socialGrosze" >= 0),
  "healthGrosze" bigint not null check ("healthGrosze" >= 0),
  "laborFundGrosze" bigint not null check ("laborFundGrosze" >= 0),
  "notes" text check ("notes" is null or char_length("notes") between 1 and 256),
  "createdAt" timestamptz not null
);

create index "zus_payments_ownerId_paymentDate_idx" on "zus_payments" ("ownerId", "paymentDate", "createdAt", "id");

create table "ksef_connections" (
  "ownerId" text primary key references "users" ("id") on delete cascade,
  "environment" text not null check ("environment" in ('test', 'demo', 'prod')),
  "encryptedToken" text not null,
  "tokenIv" text not null,
  "tokenHint" text not null,
  "updatedAt" timestamptz not null
);
