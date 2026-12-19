import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vite-plus/test";

const reducedMotion = (query: string): MediaQueryList => ({
  matches: query.includes("prefers-reduced-motion"),
  media: query,
  onchange: null,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  addListener: () => undefined,
  removeListener: () => undefined,
  dispatchEvent: () => false,
});

window.matchMedia = reducedMotion;

class InertResizeObserver implements ResizeObserver {
  observe = () => undefined;
  unobserve = () => undefined;
  disconnect = () => undefined;
}

window.ResizeObserver = InertResizeObserver;

Element.prototype.hasPointerCapture = () => false;

Element.prototype.setPointerCapture = () => undefined;

Element.prototype.releasePointerCapture = () => undefined;

Element.prototype.scrollIntoView = () => undefined;

afterEach(cleanup);
