// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PartnerStrip } from "../partner-strip";

afterEach(cleanup);

describe("PartnerStrip", () => {
  it("reads 'Price data by CoinGecko API' even when the logo is not shown", () => {
    render(<PartnerStrip />);
    const link = screen.getByRole("link", { name: /Price data by/ });
    expect(link.getAttribute("href")).toBe("https://www.coingecko.com/en/api");
    expect(link.querySelector("img")?.getAttribute("alt")).toBe("CoinGecko API");
  });
});
