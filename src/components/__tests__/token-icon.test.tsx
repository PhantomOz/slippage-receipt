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
