import { assert, describe, layer } from "@effect/vitest";
import { Mailer, signInCode } from "@ksiega/core/mail";
import { Effect } from "effect";

import { MailpitInbox, MailpitTestLayer } from "./testing/mailpit-test.ts";

describe("Mailer on Mailpit", () => {
  layer(MailpitTestLayer)((it) => {
    it.effect("delivers the sign-in code mail with the code in the subject and both parts", () =>
      Effect.gen(function* () {
        const mailer = yield* Mailer;
        const inbox = yield* MailpitInbox;
        const mail = signInCode({ code: "048213", validMinutes: 10 });

        yield* mailer.send({ to: { email: "ana@example.com", name: "" }, ...mail });

        const delivered = yield* inbox.latestTo("ana@example.com");

        assert.strictEqual(delivered.Subject, "048213 to Twój kod logowania do taxOS");
        assert.deepStrictEqual(delivered.To, [{ Name: "", Address: "ana@example.com" }]);
        assert.strictEqual(delivered.From.Address, "noreply@ksiega.test");
        assert.include(delivered.Text, "Twój kod logowania do taxOS: 048213");
        assert.include(delivered.HTML, ">048213</td>");
      }),
    );

    it.effect("reports a typed error when Mailpit refuses the message", () =>
      Effect.gen(function* () {
        const mailer = yield* Mailer;

        const error = yield* mailer
          .send({ to: { email: "not an address", name: "" }, subject: "", html: "", text: "" })
          .pipe(Effect.flip);

        assert.strictEqual(error._tag, "MailDeliveryError");
        assert.strictEqual(error.recipient, "not an address");
      }),
    );
  });
});
