import type { NbpRateUnavailableError } from "@ksiega/domain/accounting/accounting.errors";
import type { CurrencyCode, IsoDate } from "@ksiega/domain/accounting/money";
import type { NbpRateQuote } from "@ksiega/domain/accounting/revenue-entry";
import { Context } from "effect";
import type { Effect } from "effect";

export interface NbpRateProviderApi {
  readonly getPrecedingBusinessDayRate: (
    currency: CurrencyCode,
    revenueDate: IsoDate,
  ) => Effect.Effect<NbpRateQuote, NbpRateUnavailableError>;
}

export class NbpRateProvider extends Context.Service<NbpRateProvider, NbpRateProviderApi>()(
  "ksiega/core/accounting/NbpRateProvider",
) {}
