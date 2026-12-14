// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TokenIcon, TokenLabel, tokenInitial } from "../token-icon";

afterEach(cleanup);

describe("tokenInitial", () => {
  it("uses the first letter or digit, uppercased", () => {
    expect(tokenInitial("usdc")).toBe("U");
    expect(tokenInitial("$WIF")).toBe("W");
    expect(tokenInitial("…")).toBe("?");
  });
});

describe("TokenIcon", () => {
  it("shows the initial when there is no image", () => {
    const { container } = render(<TokenIcon symbol="Punch" />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("P");
  });

  it("falls back to the initial when the image fails to load", () => {
    const { container } = render(<TokenIcon symbol="Bonk" src="https://example.invalid/x.png" />);
    const img = container.querySelector("img")!;
    expect(img).not.toBeNull();
    fireEvent.error(img);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("B");
  });
});

describe("TokenLabel", () => {
  it("shows the icon and the symbol in bold", () => {
    const { container } = render(<TokenLabel symbol="SOL" src="https://example.invalid/sol.png" />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("https://example.invalid/sol.png");
    expect(container.querySelector("b")?.textContent).toBe("SOL");
  });
});

describe("TokenIcon recovery", () => {
  it("tries the new image when src changes after a failure", () => {
    const { container, rerender } = render(<TokenIcon symbol="Bonk" src="https://example.invalid/bad.png" />);
    fireEvent.error(container.querySelector("img")!);
    rerender(<TokenIcon symbol="JUP" src="https://example.invalid/jup.png" />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("https://example.invalid/jup.png");
  });

  it("falls back when the image already failed before React attached its handler", () => {
    const complete = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "complete");
    const natural = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "naturalWidth");
    Object.defineProperty(HTMLImageElement.prototype, "complete", { configurable: true, get: () => true });
    Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", { configurable: true, get: () => 0 });
    try {
      const { container } = render(<TokenIcon symbol="Punch" src="https://example.invalid/404.png" />);
      expect(container.querySelector("img")).toBeNull();
      expect(container.textContent).toBe("P");
    } finally {
      if (complete) Object.defineProperty(HTMLImageElement.prototype, "complete", complete);
      if (natural) Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", natural);
    }
  });
});
