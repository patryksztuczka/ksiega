import { HealthRpcs } from "@ksiega/domain/system/health.rpcs";
import { Effect } from "effect";

export const HealthRpcLayer = HealthRpcs.toLayer({
  healthCheck: () => Effect.succeed({ status: "ok" as const }),
});
