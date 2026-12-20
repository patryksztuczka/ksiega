import { Clock, Duration, Effect, Schedule, Stream } from "effect";

import { clientRuntime } from "../atom-runtime/index.ts";

const secondsUntil = (deadline: number) =>
  Clock.currentTimeMillis.pipe(
    Effect.map((now) => Math.max(0, Math.ceil((deadline - now) / 1000))),
  );

export const signInCodeResendWait = clientRuntime.fn((seconds: number) =>
  Stream.unwrap(
    Clock.currentTimeMillis.pipe(
      Effect.map((startedAt) =>
        Stream.fromEffectSchedule(
          secondsUntil(startedAt + seconds * 1000),
          Schedule.spaced(Duration.seconds(1)),
        ).pipe(Stream.takeUntil((secondsLeft) => secondsLeft === 0)),
      ),
    ),
  ),
);
