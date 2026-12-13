import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";

export const Health = Schema.Struct({
  status: Schema.Literal("ok"),
});

export class HealthRpcs extends RpcGroup.make(
  Rpc.make("healthCheck", {
    success: Health,
  }),
) {}
