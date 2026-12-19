alter table "taxpayer_profiles"
  add column "mainPkdCode" text check ("mainPkdCode" is null or "mainPkdCode" ~ '^\d{2}\.\d{2}\.[A-Z]$'),
  add column "otherPkdCodes" text[] not null default '{}' check (
    cardinality("otherPkdCodes") <= 100
    and array_to_string("otherPkdCodes", ',') ~ '^(\d{2}\.\d{2}\.[A-Z](,|$))*$'
  ),
  add check ("mainPkdCode" is not null or cardinality("otherPkdCodes") = 0);
