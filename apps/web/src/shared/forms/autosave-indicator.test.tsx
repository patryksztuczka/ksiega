import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { AutosaveIndicator } from "./autosave-indicator.tsx";
import type { AutosaveIndicatorState } from "./autosave-indicator.tsx";

const noop = () => undefined;

const indicator = (state: AutosaveIndicatorState) => (
  <AutosaveIndicator state={state} onShowBlocked={noop} onRetry={noop} />
);

const runOutCountdown = () => {
  fireEvent.animationEnd(screen.getByTestId("autosave-countdown"));
  fireEvent.animationEnd(screen.getByTestId("autosave-saved"));
};

describe("AutosaveIndicator", () => {
  it("shows a countdown with the saved confirmation and takes both away when it runs out", () => {
    render(indicator("saved"));

    expect(screen.getByRole("status")).toHaveTextContent("Zapisano");

    runOutCountdown();

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("keeps the confirmation while the countdown is still running", () => {
    render(indicator("saved"));

    fireEvent.animationEnd(screen.getByTestId("autosave-countdown"));

    expect(screen.getByRole("status")).toHaveTextContent("Zapisano");
  });

  it("confirms the next save again after the previous confirmation has gone", () => {
    const view = render(indicator("saved"));

    runOutCountdown();
    view.rerender(indicator("saving"));
    view.rerender(indicator("saved"));

    expect(screen.getByRole("status")).toHaveTextContent("Zapisano");
  });

  it("does not take away a notice the user has to act on", () => {
    render(indicator("failed"));

    expect(screen.queryByTestId("autosave-countdown")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Spróbuj ponownie");
  });
});
