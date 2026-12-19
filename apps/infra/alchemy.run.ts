import * as Cloudflare from "@alchemy.run/cloudflare";
import { MailSendingDomain } from "@ksiega/api/app";
import * as Alchemy from "alchemy";
import { Effect, Layer, Option } from "effect";

import Api from "./src/worker.ts";

const StateLayer = Layer.unwrap(
  Effect.gen(function* () {
    const dev = yield* Alchemy.ALCHEMY_DEV;

    return dev ? Alchemy.localState() : Cloudflare.state({ name: "ksiega" });
  }).pipe(Effect.orDie),
);

const MailSendingSubdomain = Effect.gen(function* () {
  if (yield* Alchemy.ALCHEMY_DEV) return;

  const domain = yield* MailSendingDomain;

  if (Option.isNone(domain)) return;

  const { accountId } = yield* yield* Cloudflare.CloudflareEnvironment;

  const zoneId = yield* Cloudflare.Zone.resolveZoneId({
    accountId,
    zone: undefined,
    hostname: domain.value,
  }).pipe(Effect.orDie);

  yield* Cloudflare.Email.SendingSubdomain("MailSendingSubdomain", {
    zoneId,
    name: domain.value,
  });
});

export default Alchemy.Stack(
  "Ksiega",
  {
    providers: Cloudflare.providers(),
    state: StateLayer,
  },
  Effect.gen(function* () {
    const api = yield* Api;

    yield* MailSendingSubdomain;

    return { url: api.url };
  }),
);
