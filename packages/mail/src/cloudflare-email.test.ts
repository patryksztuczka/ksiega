import * as Cloudflare from "@alchemy.run/cloudflare";
import { assert, it, layer } from "@effect/vitest";
import { Mailer } from "@ksiega/core/mail";
import type { MailMessage } from "@ksiega/core/mail";
import { ConfigProvider, Context, Effect, Fiber, Layer, Ref } from "effect";
import { TestClock } from "effect/testing";

import { CloudflareEmailMailer } from "./cloudflare-email.ts";

const sender = { fromEmail: "noreply@taxos.example", fromName: "taxOS" };

const confirmation: MailMessage = {
  to: { email: "ana@example.com", name: "Ana" },
  subject: "Confirm your email",
  html: '<p>Confirm at <a href="https://taxos.example/verify?token=abc">this link</a></p>',
  text: "Confirm at https://taxos.example/verify?token=abc",
};

interface Delivery {
  readonly binding: string;
  readonly allowedSenderAddresses: ReadonlyArray<string> | undefined;
  readonly message: Cloudflare.Email.SendEmailMessage;
}

class Deliveries extends Context.Service<Deliveries, Ref.Ref<ReadonlyArray<Delivery>>>()(
  "ksiega/mail/Deliveries",
) {}

const bindingThat = (
  send: (
    descriptor: Cloudflare.Email.SendEmail,
    message: Cloudflare.Email.SendEmailMessage,
  ) => ReturnType<Cloudflare.Email.SendClient["send"]>,
) =>
  Layer.succeed(Cloudflare.Email.Send, (descriptor) =>
    Effect.succeed({
      raw: Effect.die("the test binding has no raw client"),
      send: (message) => send(descriptor, message),
      sendRaw: () => Effect.die("the test binding sends no raw message"),
    }),
  );

const Accepting = Layer.unwrap(
  Effect.map(Ref.make<ReadonlyArray<Delivery>>([]), (deliveries) =>
    Layer.merge(
      Layer.succeed(Deliveries, deliveries),
      bindingThat((descriptor, message) =>
        Ref.update(deliveries, (all) => [
          ...all,
          {
            binding: descriptor.name,
            allowedSenderAddresses: descriptor.allowedSenderAddresses,
            message,
          },
        ]).pipe(Effect.as({ messageId: "message-1" })),
      ),
    ),
  ),
);

const rejectingWith = (cause: Error) =>
  bindingThat(() =>
    Effect.fail(new Cloudflare.Email.SendEmailError({ message: cause.message, cause })),
  );

const SenderNotVerified = rejectingWith(
  Object.assign(new Error("sender domain is not verified"), { code: "E_SENDER_NOT_VERIFIED" }),
);

const BindingBroken = rejectingWith(new Error("the binding is not available"));

const Silent = bindingThat(() => Effect.never);

const mailerOn = (binding: Layer.Layer<Cloudflare.Email.Send>) =>
  CloudflareEmailMailer.layer(sender).pipe(Layer.provide(binding));

layer(CloudflareEmailMailer.layer(sender).pipe(Layer.provideMerge(Accepting)))(
  "CloudflareEmailMailer when Cloudflare accepts the message",
  (it) => {
    it.effect("sends the message from the configured sender through the Email binding", () =>
      Effect.gen(function* () {
        const mailer = yield* Mailer;
        const deliveries = yield* Deliveries;

        yield* mailer.send(confirmation);

        assert.deepStrictEqual(yield* Ref.get(deliveries), [
          {
            binding: "Email",
            allowedSenderAddresses: ["noreply@taxos.example"],
            message: {
              from: { email: "noreply@taxos.example", name: "taxOS" },
              to: "ana@example.com",
              subject: "Confirm your email",
              html: '<p>Confirm at <a href="https://taxos.example/verify?token=abc">this link</a></p>',
              text: "Confirm at https://taxos.example/verify?token=abc",
            },
          },
        ]);
      }),
    );
  },
);

layer(mailerOn(SenderNotVerified))(
  "CloudflareEmailMailer when Cloudflare rejects the message with a code",
  (it) => {
    it.effect("reports the recipient and Cloudflare's code", () =>
      Effect.gen(function* () {
        const mailer = yield* Mailer;

        const error = yield* mailer.send(confirmation).pipe(Effect.flip);

        assert.strictEqual(error._tag, "MailDeliveryError");
        assert.strictEqual(error.recipient, "ana@example.com");
        assert.strictEqual(error.reason, "E_SENDER_NOT_VERIFIED: sender domain is not verified");
      }),
    );
  },
);

layer(mailerOn(BindingBroken))("CloudflareEmailMailer when the send fails without a code", (it) => {
  it.effect("reports the recipient and the failure's message", () =>
    Effect.gen(function* () {
      const mailer = yield* Mailer;

      const error = yield* mailer.send(confirmation).pipe(Effect.flip);

      assert.strictEqual(error._tag, "MailDeliveryError");
      assert.strictEqual(error.recipient, "ana@example.com");
      assert.strictEqual(error.reason, "the binding is not available");
    }),
  );
});

layer(mailerOn(Silent))("CloudflareEmailMailer when Cloudflare does not answer", (it) => {
  it.effect("gives up after ten seconds with a delivery error", () =>
    Effect.gen(function* () {
      const mailer = yield* Mailer;

      const sending = yield* mailer.send(confirmation).pipe(Effect.flip, Effect.forkChild);

      yield* TestClock.adjust("10 seconds");

      const error = yield* Fiber.join(sending);

      assert.strictEqual(error._tag, "MailDeliveryError");
      assert.strictEqual(error.recipient, "ana@example.com");
    }),
  );
});

it.effect("CloudflareEmailMailer sends from the domain of the sender address", () =>
  Effect.gen(function* () {
    const domain = yield* CloudflareEmailMailer.sendingDomainConfig;

    assert.strictEqual(domain, "taxos.example");
  }).pipe(
    Effect.provide(
      ConfigProvider.layer(
        ConfigProvider.fromUnknown({ MAIL_FROM_EMAIL: "noreply@taxos.example" }),
      ),
    ),
  ),
);
