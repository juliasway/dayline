import { describe, expect, it } from "vitest";
import {
  CALENDAR_ICS_KEY,
  CALENDAR_META_KEY,
  CALENDARS_META_KEY,
  clearAllCalendars,
  hydrateCalendarsIcs,
  loadCalendarsFrom,
  persistCalendar,
  persistCalendars,
  type BlobStore,
  type KeyValueStore,
} from "./storage";

function memoryStore(): KeyValueStore & { dump: () => Map<string, string> } {
  const values = new Map<string, string>();
  return {
    dump: () => values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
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

const julia = "BEGIN:VCALENDAR\nX-WR-CALNAME:Julia\nEND:VCALENDAR";
const mark = "BEGIN:VCALENDAR\nX-WR-CALNAME:Mark shared\nEND:VCALENDAR";

describe("multiple calendars", () => {
  it("carries over a calendar saved by the one-calendar version", async () => {
    const storage = memoryStore();
    const blobs = memoryBlobs();
    await persistCalendar(
      { url: "https://p01-calendars.icloud.com/published/2/julia", pasted: false, ics: julia, name: "Julia", sourceLabel: "iCloud", viaRelay: true, fetchedAt: 5 },
      { storage, blobs },
    );
    expect(storage.getItem(CALENDAR_META_KEY)).toBeTruthy();
    const list = loadCalendarsFrom(storage, blobs);
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe("primary");
    expect(list[0].url).toContain("julia");
    const hydrated = await hydrateCalendarsIcs(list, { storage, blobs });
    expect(hydrated.get("primary")).toBe(julia);
  });

  it("adds a second calendar without losing the first, and keeps both after reload", async () => {
    const storage = memoryStore();
    const blobs = memoryBlobs();
    await persistCalendar(
      { url: "https://p01-calendars.icloud.com/published/2/julia", pasted: false, ics: julia, name: "Julia", sourceLabel: "iCloud", viaRelay: false, fetchedAt: 5 },
      { storage, blobs },
    );
    const first = loadCalendarsFrom(storage, blobs);
    const hydrated = await hydrateCalendarsIcs(first, { storage, blobs });
    const entries = [
      { ...first[0], ics: hydrated.get("primary")! },
      { id: "cal-mark", url: "https://p02-calendars.icloud.com/published/2/mark", pasted: false, ics: mark, name: "Mark shared", sourceLabel: "iCloud", viaRelay: false, fetchedAt: 6 },
    ];
    await persistCalendars(entries, { storage, blobs });
    const again = loadCalendarsFrom(storage, blobs);
    expect(again.map((e) => e.name)).toEqual(["Julia", "Mark shared"]);
    const both = await hydrateCalendarsIcs(again, { storage, blobs });
    expect(both.get("primary")).toBe(julia);
    expect(both.get("cal-mark")).toBe(mark);
    expect(blobs.values.get(CALENDAR_ICS_KEY)).toBe(julia);
  });

  it("does not bring back old calendars after all are removed", async () => {
    const storage = memoryStore();
    const blobs = memoryBlobs();
    await persistCalendar(
      { url: "https://example.com/a.ics", pasted: false, ics: julia, name: "A", sourceLabel: "x", viaRelay: false, fetchedAt: 1 },
      { storage, blobs },
    );
    await clearAllCalendars(["primary"], { storage, blobs });
    expect(storage.getItem(CALENDARS_META_KEY)).toBe("[]");
    expect(loadCalendarsFrom(storage, blobs)).toEqual([]);
  });
});
