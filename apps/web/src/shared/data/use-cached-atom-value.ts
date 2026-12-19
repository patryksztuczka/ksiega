import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { DateTime } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Atom } from "effect/reactivity";
import { useContext, useEffect } from "react";

const FRESH_FOR_MS = 5000;

export const useCachedAtomValue = <A, E>(
  atom: Atom.Atom<AsyncResult.AsyncResult<A, E>>,
): AsyncResult.AsyncResult<A, E> => {
  const registry = useContext(RegistryContext);

  useEffect(() => {
    const cached = registry.get(atom);

    if (cached.waiting || AsyncResult.isInitial(cached)) return;

    const stale =
      AsyncResult.isFailure(cached) ||
      DateTime.toEpochMillis(DateTime.nowUnsafe()) - cached.timestamp > FRESH_FOR_MS;

    if (stale) registry.refresh(atom);
  }, [registry, atom]);

  return useAtomValue(atom);
};
