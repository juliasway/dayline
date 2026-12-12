import { describe, expect, it } from "vitest";
import { tempBand } from "./weather";

describe("tempBand", () => {
  it("colors hours from the rounded temperature", () => {
    expect(tempBand(54.4)).toBe("#d4ebf8");
    expect(tempBand(54.6)).toBe("#f8e7a4");
    expect(tempBand(55)).toBe("#f8e7a4");
    expect(tempBand(64.4)).toBe("#f8e7a4");
    expect(tempBand(64.6)).toBe("#f6c98a");
    expect(tempBand(65)).toBe("#f6c98a");
    expect(tempBand(84.4)).toBe("#f6c98a");
    expect(tempBand(84.6)).toBe("#f4b0a8");
    expect(tempBand(85)).toBe("#f4b0a8");
    expect(tempBand(null)).toBe("#f3eee4");
  });
});