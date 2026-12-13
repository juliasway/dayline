import { describe, expect, it } from "vitest";
import { canStartPull, pullLabel, pullMove, pullRelease } from "./pullRefresh";

describe("pull to refresh", () => {
  it("does not refresh a pull that stays under the threshold", () => {
    const move = pullMove({ scrollY: 0, sheetOpen: false, dx: 0, dy: 40 });
    expect(move).toEqual({ action: "pull", distance: 40, armed: false });
    expect(pullRelease(false)).toBe("cancel");
    expect(pullLabel("pull")).toBe("Pull to refresh");
  });

  it("arms a refresh once the pull passes the threshold", () => {
    const move = pullMove({ scrollY: 0, sheetOpen: false, dx: 2, dy: 80 });
    expect(move).toEqual({ action: "pull", distance: 80, armed: true });
    expect(pullRelease(true)).toBe("refresh");
    expect(pullLabel("ready")).toBe("Release to refresh");
    expect(pullLabel("refreshing")).toBe("Refreshing…");
  });

  it("ignores a pull when the page is scrolled or a dialog is open", () => {
    expect(canStartPull(24, false)).toBe(false);
    expect(canStartPull(0, true)).toBe(false);
    expect(pullMove({ scrollY: 24, sheetOpen: false, dx: 0, dy: 90 })).toEqual({ action: "ignore" });
    expect(pullMove({ scrollY: 0, sheetOpen: true, dx: 0, dy: 90 })).toEqual({ action: "ignore" });
  });

  it("ignores a sideways swipe and an upward drag", () => {
    expect(pullMove({ scrollY: 0, sheetOpen: false, dx: 70, dy: 8 })).toEqual({ action: "ignore" });
    expect(pullMove({ scrollY: 0, sheetOpen: false, dx: 0, dy: -30 })).toEqual({ action: "idle" });
  });
});
