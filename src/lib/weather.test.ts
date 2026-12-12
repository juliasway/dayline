import { describe, expect, it } from "vitest";
import { isThunderstorm, rainTier, tempBand } from "./weather";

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

describe("rainTier", () => {
  it("keeps dry hours clear and steps the hatch up with the chance of rain", () => {
    expect(rainTier(null)).toBe("none");
    expect(rainTier(0)).toBe("none");
    expect(rainTier(15)).toBe("none");
    expect(rainTier(19)).toBe("none");
    expect(rainTier(20)).toBe("low");
    expect(rainTier(35)).toBe("low");
    expect(rainTier(39)).toBe("low");
    expect(rainTier(40)).toBe("moderate");
    expect(rainTier(55)).toBe("moderate");
    expect(rainTier(69)).toBe("moderate");
    expect(rainTier(70)).toBe("high");
    expect(rainTier(80)).toBe("high");
    expect(rainTier(95)).toBe("high");
  });
});

describe("isThunderstorm", () => {
  it("marks the thunderstorm weather codes", () => {
    expect(isThunderstorm(95)).toBe(true);
    expect(isThunderstorm(96)).toBe(true);
    expect(isThunderstorm(99)).toBe(true);
    expect(isThunderstorm(80)).toBe(false);
    expect(isThunderstorm(null)).toBe(false);
  });
});