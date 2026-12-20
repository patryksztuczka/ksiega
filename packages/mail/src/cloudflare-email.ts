import * as Cloudflare from "@alchemy.run/cloudflare";
import { MailDeliveryError, Mailer } from "@ksiega/core/mail";
import type { MailMessage } from "@ksiega/core/mail";
import { RuntimeContext } from "alchemy";
import { Config, Duration, Effect, Layer, Option, Schema } from "effect";

import { SenderAddressConfig } from "./sender-address.ts";
import type { SenderAddress } from "./sender-address.ts";

export type CloudflareEmailBinding = Cloudflare.Email.Send;

const BINDING = "Email";

const SEND_TIMEOUT = Duration.seconds(10);

const decodeRejection = Schema.decodeUnknownOption(Schema.Struct({ code: Schema.String }));

const reasonOf = (error: Cloudflare.Email.SendEmailError) =>
  Option.match(decodeRejection(error.cause), {
    onNone: () => error.message,
    onSome: ({ code }) => `${code}: ${error.message}`,
  });

const layer = (sender: SenderAddress) =>
  Layer.effect(
    Mailer,
    Effect.gen(function* () {
      const binding = yield* Cloudflare.Email.SendEmail(BINDING, {
        allowedSenderAddresses: [sender.fromEmail],
      });

      const email = yield* Cloudflare.Email.Send(binding);

      return {
        send: Effect.fn("CloudflareEmail.send")(
          function* (message: MailMessage) {
            yield* email.send({
              from: { email: sender.fromEmail, name: sender.fromName },
              to: message.to.email,
              subject: message.subject,
              html: message.html,
              text: message.text,
            });
          },
          (effect, message) =>
            effect.pipe(
              Effect.mapError(
                (error) =>
                  new MailDeliveryError({ recipient: message.to.email, reason: reasonOf(error) }),
              ),
              Effect.timeoutOrElse({
                duration: SEND_TIMEOUT,
                orElse: () =>
                  Effect.fail(
                    new MailDeliveryError({
                      recipient: message.to.email,
                      reason: `Cloudflare Email Service did not answer within ${Duration.format(SEND_TIMEOUT)}`,
                    }),
                  ),
              }),
              Effect.provide(RuntimeContext.phantom),
            ),
        ),
      };
    }),
  );

const layerConfig = Layer.unwrap(Effect.map(SenderAddressConfig, (sender) => layer(sender)));

const sendingDomainConfig = Config.map(SenderAddressConfig, ({ fromEmail }) =>
  fromEmail.slice(fromEmail.lastIndexOf("@") + 1),
);

export const CloudflareEmailMailer = { layer, layerConfig, sendingDomainConfig };
