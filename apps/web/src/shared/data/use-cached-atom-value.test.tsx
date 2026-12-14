import { RegistryProvider } from "@effect/atom-react";
import { render, screen } from "@testing-library/react";
import { Option } from "effect";
import { AsyncResult, Atom } from "effect/reactivity";
import { describe, expect, it } from "vite-plus/test";

import { useCachedAtomValue } from "./use-cached-atom-value.ts";

const LONG_AGO = 0;

const JUST_NOW = Number.MAX_SAFE_INTEGER;

const loadedAt = (timestamp: number) => {
  let loads = 0;

  return Atom.make(() => {
    loads += 1;

    return AsyncResult.success(loads, { timestamp });
  });
};

type LoadsAtom = ReturnType<typeof loadedAt>;

const Reader = ({ atom }: { readonly atom: LoadsAtom }) => {
  const result = useCachedAtomValue(atom);

  return <p>load {Option.getOrElse(AsyncResult.value(result), () => 0)}</p>;
};

const renderScreens = (atom: LoadsAtom) => {
  const screenOf = (open: boolean) => (
    <RegistryProvider defaultIdleTTL={60_000}>
      {open ? <Reader atom={atom} /> : undefined}
    </RegistryProvider>
  );

  const view = render(screenOf(true));

  return {
    leave: () => {
      view.rerender(screenOf(false));
    },
    comeBack: () => {
      view.rerender(screenOf(true));
    },
  };
};

describe("useCachedAtomValue", () => {
  it("keeps what was just loaded when the screen opens again", () => {
    const screens = renderScreens(loadedAt(JUST_NOW));

    expect(screen.getByText("load 1")).toBeInTheDocument();

    screens.leave();
    screens.comeBack();

    expect(screen.getByText("load 1")).toBeInTheDocument();
  });

  it("loads again when what it holds was loaded long ago", async () => {
    const screens = renderScreens(loadedAt(LONG_AGO));

    expect(await screen.findByText("load 2")).toBeInTheDocument();

    screens.leave();
    screens.comeBack();

    expect(await screen.findByText("load 3")).toBeInTheDocument();
  });
});
