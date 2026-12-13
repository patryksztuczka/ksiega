create table "zus_periods" (
  "ownerId" text not null references "users" ("id") on delete cascade,
  "regime" text not null check ("regime" in ('ulga_na_start', 'preferential', 'maly_zus_plus', 'full')),
  "startDate" text not null check ("startDate" ~ '^\d{4}-\d{2}-\d{2}$'),
  "endDate" text check ("endDate" is null or ("endDate" ~ '^\d{4}-\d{2}-\d{2}$' and "endDate" >= "startDate")),
  "voluntarySickness" boolean not null default false,
  "customSocialBaseGrosze" bigint check ("customSocialBaseGrosze" is null or "customSocialBaseGrosze" >= 0),
  primary key ("ownerId", "startDate")
);

insert into "zus_periods" ("ownerId", "regime", "startDate", "endDate", "voluntarySickness", "customSocialBaseGrosze")
select
  "ownerId",
  "zusRegime",
  lpad(extract(year from "updatedAt" at time zone 'UTC')::integer::text, 4, '0') || '-01-01',
  null,
  "voluntarySickness",
  "customSocialBaseGrosze"
from "taxpayer_profiles";

alter table "taxpayer_profiles"
  drop column "zusRegime",
  drop column "voluntarySickness",
  drop column "customSocialBaseGrosze";
