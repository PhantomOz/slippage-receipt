// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TokenPicker } from "../token-picker";

afterEach(cleanup);

const PUNCH = "DYxN4rtm6pdVpW523M2Pn9Ero3Rm6Wu3ciN49BcRpump";

describe("TokenPicker", () => {
  it("passes a pasted mint that is not in the list through unchanged", () => {
    const onChange = vi.fn();
    render(<TokenPicker value="SOL" onChange={onChange} label="Token you sell" />);
    fireEvent.click(screen.getByRole("button", { name: /Token you sell/ }));
    const field = screen.getByPlaceholderText("Paste a mint address");
    fireEvent.change(field, { target: { value: ` ${PUNCH} ` } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith(PUNCH);
  });

  it("emits the symbol when a listed token is chosen", () => {
    const onChange = vi.fn();
    render(<TokenPicker value="SOL" onChange={onChange} label="Token you buy" />);
    fireEvent.click(screen.getByRole("button", { name: /Token you buy/ }));
    fireEvent.click(screen.getByRole("option", { name: /JUP/ }));
    expect(onChange).toHaveBeenLastCalledWith("JUP");
  });

  it("shows a shortened mint for a token it does not know", () => {
    render(<TokenPicker value={PUNCH} onChange={() => {}} label="Token you buy" />);
    expect(screen.getByRole("button", { name: /Token you buy/ }).textContent).toContain("DYxN…pump");
  });

  it("names a pasted mint once the page has resolved it", () => {
    const known = [{ address: PUNCH, symbol: "Punch", imageUrl: "https://example.invalid/punch.png" }];
    render(<TokenPicker value={PUNCH} onChange={() => {}} label="Token you buy" known={known} />);
    const btn = screen.getByRole("button", { name: /Token you buy/ });
    expect(btn.textContent).toContain("Punch");
    expect(btn.querySelector("img")?.getAttribute("src")).toBe("https://example.invalid/punch.png");
  });
});
