// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SlipwiseLogo } from "../logo";

afterEach(cleanup);

describe("SlipwiseLogo", () => {
  it("gives each instance its own gradient id, so a hidden copy cannot break a visible one", () => {
    const { container } = render(
      <>
        <SlipwiseLogo withWordmark={false} />
        <SlipwiseLogo />
      </>,
    );
    const ids = [...container.querySelectorAll("linearGradient")].map((g) => g.id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
    const [, second] = container.querySelectorAll("svg");
    expect(second.querySelector("rect")!.getAttribute("fill")).toBe(`url(#${ids[1]})`);
  });
});
