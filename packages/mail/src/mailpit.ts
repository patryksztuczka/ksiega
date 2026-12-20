import { MailDeliveryError, Mailer } from "@ksiega/core/mail";
import type { MailMessage } from "@ksiega/core/mail";
import { Config, Effect, Layer } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";

import { SenderAddressConfig } from "./sender-address.ts";
import type { SenderAddress } from "./sender-address.ts";

export interface MailpitOptions extends SenderAddress {
  readonly url: URL;
}

const payload = (options: MailpitOptions, message: MailMessage) => ({
  From: { Email: options.fromEmail, Name: options.fromName },
  To: [{ Email: message.to.email, Name: message.to.name }],
  Subject: message.subject,
  HTML: message.html,
  Text: message.text,
});

const layer = (options: MailpitOptions) =>
  Layer.effect(
    Mailer,
    Effect.gen(function* () {
      const client = HttpClient.filterStatusOk(yield* HttpClient.HttpClient);
      const endpoint = new URL("/api/v1/send", options.url);

      return {
        send: Effect.fn("Mailpit.send")(
          function* (message: MailMessage) {
            const request = yield* HttpClientRequest.post(endpoint).pipe(
              HttpClientRequest.bodyJson(payload(options, message)),
            );

            yield* client.execute(request);
          },
          (effect, message) =>
            effect.pipe(
              Effect.mapError(
                (error) =>
                  new MailDeliveryError({ recipient: message.to.email, reason: error.message }),
              ),
            ),
        ),
      };
    }),
  ).pipe(Layer.provide(FetchHttpClient.layer));

const layerConfig = Layer.unwrap(
  Effect.gen(function* () {
    const url = yield* Config.URL("MAILPIT_URL");
    const sender = yield* SenderAddressConfig;

    return layer({ url, ...sender });
  }),
);

export const MailpitMailer = { layer, layerConfig };
