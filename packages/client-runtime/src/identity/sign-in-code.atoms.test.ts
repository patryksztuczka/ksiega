import { assert, describe, it } from "@effect/vitest";
import { Clock, Duration, Effect, Layer, Option } from "effect";
import { AsyncResult, Atom, AtomRegistry } from "effect/reactivity";
import { TestClock } from "effect/testing";

import { AccountingClient } from "../accounting/index.ts";
import { clientLayer } from "../atom-runtime/index.ts";
import { McpClientDirectory } from "./mcp-client-directory.ts";
import { signInCodeResendWait } from "./sign-in-code.atoms.ts";
import { SignInMethodsClient } from "./sign-in-methods-client.ts";

const waiting = Effect.gen(function* () {
  const clock = yield* Clock.Clock;

  const layer = Layer.mergeAll(
    Layer.mock(AccountingClient, {}),
    Layer.mock(SignInMethodsClient, {}),
    Layer.mock(McpClientDirectory, {}),
    Layer.succeed(Clock.Clock, clock),
  );

  const registry = AtomRegistry.make({
    initialValues: [Atom.initialValue(clientLayer, layer)],
  });

  yield* AtomRegistry.mount(registry, signInCodeResendWait);

  const shown = Effect.sync(() => {
    const wait = registry.get(signInCodeResendWait);

    return { secondsLeft: Option.getOrUndefined(AsyncResult.value(wait)), counting: wait.waiting };
  });

  return { shown, waitFor: (seconds: number) => registry.set(signInCodeResendWait, seconds) };
});

describe("signInCodeResendWait", () => {
  it.effect("counts the seconds down to zero and then stops", () =>
    Effect.gen(function* () {
      const { shown, waitFor } = yield* waiting;

      waitFor(30);
      yield* TestClock.adjust(Duration.zero);

      assert.deepStrictEqual(yield* shown, { secondsLeft: 30, counting: true });

      yield* TestClock.adjust(Duration.seconds(1));

      assert.deepStrictEqual(yield* shown, { secondsLeft: 29, counting: true });

      yield* TestClock.adjust(Duration.seconds(29));

      assert.deepStrictEqual(yield* shown, { secondsLeft: 0, counting: false });
    }),
  );

  it.effect("starts over when the code is sent again", () =>
    Effect.gen(function* () {
      const { shown, waitFor } = yield* waiting;

      waitFor(30);
      yield* TestClock.adjust(Duration.seconds(30));

      assert.deepStrictEqual(yield* shown, { secondsLeft: 0, counting: false });

      waitFor(60);
      yield* TestClock.adjust(Duration.seconds(20));

      assert.deepStrictEqual(yield* shown, { secondsLeft: 40, counting: true });
    }),
  );

  it.effect("ends at once when there is nothing to wait for", () =>
    Effect.gen(function* () {
      const { shown, waitFor } = yield* waiting;

      waitFor(30);
      yield* TestClock.adjust(Duration.seconds(5));
      waitFor(0);
      yield* TestClock.adjust(Duration.zero);

      assert.deepStrictEqual(yield* shown, { secondsLeft: 0, counting: false });
    }),
  );
});
