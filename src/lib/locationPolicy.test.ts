import { describe, expect, it } from "vitest";
import { LOCATION_STALE_MS, decideLaunchLocation, readGeolocationPermission } from "./location";

const now = 1_800_000_000_000;
const base = {
  mode: "current" as const,
  hasSavedFix: true,
  savedAt: now - 60_000,
  askedBefore: true,
  permission: "granted" as const,
  now,
};

describe("decideLaunchLocation", () => {
  it("asks only on the very first run", () => {
    expect(decideLaunchLocation({ ...base, hasSavedFix: false, savedAt: null, askedBefore: false, permission: "prompt" })).toBe("ask-first-run");
  });

  it("does not ask again after a denial on the first run", () => {
    expect(decideLaunchLocation({ ...base, hasSavedFix: false, savedAt: null, askedBefore: true, permission: "prompt" })).toBe("use-saved");
    expect(decideLaunchLocation({ ...base, hasSavedFix: false, savedAt: null, askedBefore: true, permission: "denied" })).toBe("use-saved");
  });

  it("uses a fresh saved location without asking", () => {
    expect(decideLaunchLocation(base)).toBe("use-saved");
    expect(decideLaunchLocation({ ...base, permission: "unknown" })).toBe("use-saved");
  });

  it("refreshes quietly only when permission is granted and the fix is over 6 hours old", () => {
    const old = { ...base, savedAt: now - LOCATION_STALE_MS - 1 };
    expect(decideLaunchLocation(old)).toBe("quiet-refresh");
    expect(decideLaunchLocation({ ...old, savedAt: 0 })).toBe("quiet-refresh");
    expect(decideLaunchLocation({ ...old, permission: "prompt" })).toBe("use-saved");
    expect(decideLaunchLocation({ ...old, permission: "unknown" })).toBe("use-saved");
    expect(decideLaunchLocation({ ...old, permission: "denied" })).toBe("use-saved");
  });

  it("never asks when a city is pinned", () => {
    expect(decideLaunchLocation({ ...base, mode: "pinned", hasSavedFix: false, askedBefore: false })).toBe("use-saved");
  });
});

describe("readGeolocationPermission", () => {
  it("reports unknown when the Permissions API is missing or fails", async () => {
    await expect(readGeolocationPermission(undefined)).resolves.toBe("unknown");
    await expect(readGeolocationPermission({ query: () => Promise.reject(new Error("unsupported")) } as unknown as Permissions)).resolves.toBe("unknown");
  });

  it("passes through granted", async () => {
    await expect(readGeolocationPermission({ query: async () => ({ state: "granted" }) } as unknown as Permissions)).resolves.toBe("granted");
  });
});
