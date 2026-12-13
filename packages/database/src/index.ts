import { Layer } from "effect";

import { KsefConnectionRepositoryLayer } from "./ksef-connection.repository.ts";
import { RevenueEntryRepositoryLayer } from "./revenue-entry.repository.ts";
import { TaxpayerProfileRepositoryLayer } from "./taxpayer-profile.repository.ts";
import { ZusPaymentRepositoryLayer } from "./zus-payment.repository.ts";
import { ZusPeriodRepositoryLayer } from "./zus-period.repository.ts";

export { KsefConnectionRepositoryLayer } from "./ksef-connection.repository.ts";

export { RevenueEntryRepositoryLayer } from "./revenue-entry.repository.ts";

export { TaxpayerProfileRepositoryLayer } from "./taxpayer-profile.repository.ts";

export { ZusPaymentRepositoryLayer } from "./zus-payment.repository.ts";

export { ZusPeriodRepositoryLayer } from "./zus-period.repository.ts";

export const AccountingRepositoryLayer = Layer.mergeAll(
  TaxpayerProfileRepositoryLayer,
  RevenueEntryRepositoryLayer,
  ZusPaymentRepositoryLayer,
  ZusPeriodRepositoryLayer,
  KsefConnectionRepositoryLayer,
);
