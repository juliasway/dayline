import { describe, expect, it } from "vitest";
import { resolveTextSize } from "./storage";

describe("resolveTextSize", () => {
  it("keeps a saved size from the smaller scale", () => {
    expect(resolveTextSize("small", "2")).toBe("small");
    expect(resolveTextSize("medium", "2")).toBe("medium");
    expect(resolveTextSize("large", "2")).toBe("large");
    expect(resolveTextSize("huge", "2")).toBe("medium");
  });

  it("moves the old oversized sizes down", () => {
    expect(resolveTextSize("large", null)).toBe("medium");
    expect(resolveTextSize("larger", null)).toBe("medium");
    expect(resolveTextSize("largest", null)).toBe("large");
    expect(resolveTextSize(null, null)).toBe("medium");
  });
});