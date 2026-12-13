import { describe, expect, it } from "vitest";
import {
  CALENDAR_ICS_FALLBACK_KEY,
  CALENDAR_ICS_KEY,
  CALENDAR_LEGACY_KEY,
  CALENDAR_META_KEY,
  clearCalendarStore,
  loadCalendarFrom,
  persistCalendar,
  resolveTextSize,
  shouldRefreshCalendar,
  type BlobStore,
  type KeyValueStore,
  type SavedCalendar,
} from "./storage";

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

function memoryStore(quota?: number): KeyValueStore & { dump: () => Map<string, string> } {
  const values = new Map<string, string>();
  return {
    dump: () => values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      const nextSize = [...values.entries()].reduce((sum, [name, saved]) => sum + (name === key ? 0 : saved.length), 0) + value.length;
      if (quota != null && nextSize > quota) {
        const error = new Error("QuotaExceededError");
        error.name = "QuotaExceededError";
        throw error;
      }
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

function memoryBlobs(): BlobStore & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    async get(key) {
      return values.get(key) ?? null;
    },
    async set(key, value) {
      values.set(key, value);
    },
    async delete(key) {
      values.delete(key);
    },
  };
}

function sampleCalendar(ics: string, url = "https://p01-caldav.icloud.com/published/2/example"): SavedCalendar {
  return {
    url,
    pasted: false,
    ics,
    name: "Home",
    sourceLabel: "iCloud",
    viaRelay: true,
    fetchedAt: 100,
  };
}

describe("calendar persistence", () => {
  it("saves the calendar link even when the ics text is huge or localStorage refuses large writes", async () => {
    const storage = memoryStore(800);
    const blobs = memoryBlobs();
    const ics = `BEGIN:VCALENDAR\n${"X".repeat(20_000)}\nEND:VCALENDAR`;
    await persistCalendar(sampleCalendar(ics), { storage, blobs });
    const meta = JSON.parse(storage.getItem(CALENDAR_META_KEY) || "{}") as { url?: string; ics?: string };
    expect(meta.url).toBe("https://p01-caldav.icloud.com/published/2/example");
    expect(meta.ics).toBeUndefined();
    expect(storage.getItem(CALENDAR_LEGACY_KEY)).toBeNull();
    expect(blobs.values.get(CALENDAR_ICS_KEY)).toBe(ics);
    expect(storage.getItem(CALENDAR_META_KEY)!.length).toBeLessThan(800);
  });

  it("keeps a linked calendar connected and ready to refresh when the cached file is missing", () => {
    const storage = memoryStore();
    storage.setItem(
      CALENDAR_META_KEY,
      JSON.stringify({
        url: "webcal-turned-https://calendar.example/julia.ics",
        pasted: false,
        name: "Julia",
        sourceLabel: "iCloud",
        viaRelay: false,
        fetchedAt: 50,
      }),
    );
    const loaded = loadCalendarFrom(storage, memoryBlobs());
    expect(loaded?.url).toContain("julia.ics");
    expect(loaded?.ics).toBe("");
    expect(shouldRefreshCalendar(loaded)).toBe(true);
  });

  it("moves an older localStorage calendar into metadata and drops the bulky copy", () => {
    const storage = memoryStore();
    const ics = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:Bridge\nEND:VEVENT\nEND:VCALENDAR";
    storage.setItem(
      CALENDAR_LEGACY_KEY,
      JSON.stringify({
        url: "https://calendar.google.com/calendar/ical/abc/public/basic.ics",
        pasted: false,
        ics,
        name: "Google",
        sourceLabel: "Google Calendar",
        viaRelay: true,
        fetchedAt: 7,
      }),
    );
    const blobs = memoryBlobs();
    const loaded = loadCalendarFrom(storage, blobs);
    expect(loaded?.name).toBe("Google");
    expect(loaded?.url).toContain("calendar.google.com");
    expect(loaded?.ics).toBe(ics);
    expect(storage.getItem(CALENDAR_LEGACY_KEY)).toBeNull();
    expect(JSON.parse(storage.getItem(CALENDAR_META_KEY) || "{}").url).toContain("calendar.google.com");
    expect(blobs.values.get(CALENDAR_ICS_KEY)).toBe(ics);
  });

  it("clears metadata, the legacy key, and the stored calendar file", async () => {
    const storage = memoryStore();
    const blobs = memoryBlobs();
    await persistCalendar(sampleCalendar("BEGIN:VCALENDAR\nEND:VCALENDAR"), { storage, blobs });
    storage.setItem(CALENDAR_LEGACY_KEY, "{\"ics\":\"BEGIN:VCALENDAR\"}");
    await clearCalendarStore({ storage, blobs });
    expect(storage.getItem(CALENDAR_META_KEY)).toBeNull();
    expect(storage.getItem(CALENDAR_LEGACY_KEY)).toBeNull();
    expect(storage.getItem(CALENDAR_ICS_FALLBACK_KEY)).toBeNull();
    expect(blobs.values.has(CALENDAR_ICS_KEY)).toBe(false);
  });
});