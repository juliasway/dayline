import { describe, expect, it } from "vitest";
import { zonedToUtc } from "./time";
import type { CalendarEvent } from "./types";
import {
  addStoredEvent,
  buildIcs,
  calshowUrl,
  deleteStoredEvent,
  isSameEvent,
  mergeEvents,
  type StoredEvent,
} from "./eventFile";

const zone = "America/New_York";
const stamp = new Date(Date.UTC(2026, 11, 12, 18, 0, 0));

function plan(partial: Partial<CalendarEvent> & Pick<CalendarEvent, "summary" | "start">): CalendarEvent {
  return {
    id: partial.uid || partial.summary,
    location: "",
    end: new Date(partial.start.getTime() + 3600_000),
    allDay: false,
    point: false,
    ...partial,
  };
}

describe("buildIcs", () => {
  it("writes a timed event with RFC 5545 escaping and CRLF lines", () => {
    const ics = buildIcs({
      uid: "dayline-test@dayline",
      summary: "Meet, friends; tonight",
      location: "Lake Sumter, Landing",
      notes: "Line 1\nBring cake",
      allDay: false,
      start: zonedToUtc(2026, 12, 12, 14, 0, 0, zone),
      end: zonedToUtc(2026, 12, 12, 15, 30, 0, zone),
      timeZone: zone,
      stamp,
    });
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Dayline//EN\r\n")).toBe(true);
    expect(ics).toContain("BEGIN:VEVENT\r\n");
    expect(ics).toContain("UID:dayline-test@dayline\r\n");
    expect(ics).toContain("DTSTAMP:20261212T180000Z\r\n");
    expect(ics).toContain("DTSTART;TZID=America/New_York:20261212T140000\r\n");
    expect(ics).toContain("DTEND;TZID=America/New_York:20261212T153000\r\n");
    expect(ics).toContain("SUMMARY:Meet\\, friends\\; tonight\r\n");
    expect(ics).toContain("LOCATION:Lake Sumter\\, Landing\r\n");
    expect(ics).toContain("DESCRIPTION:Line 1\\nBring cake\r\n");
    expect(ics.endsWith("END:VEVENT\r\nEND:VCALENDAR\r\n")).toBe(true);
    expect(ics).not.toMatch(/[^\r]\n/);
  });

  it("writes an all-day event with an exclusive end date", () => {
    const ics = buildIcs({
      uid: "dayline-day@dayline",
      summary: "Market",
      allDay: true,
      start: zonedToUtc(2026, 12, 25, 0, 0, 0, zone),
      end: zonedToUtc(2026, 12, 26, 0, 0, 0, zone),
      timeZone: zone,
      stamp,
    });
    expect(ics).toContain("DTSTART;VALUE=DATE:20261225\r\n");
    expect(ics).toContain("DTEND;VALUE=DATE:20261226\r\n");
    expect(ics).not.toContain("LOCATION:");
    expect(ics).not.toContain("DESCRIPTION:");
  });
});

describe("calshowUrl", () => {
  it("counts seconds from the Apple epoch of 2001-01-01", () => {
    expect(calshowUrl(Date.UTC(2001, 0, 1))).toBe("calshow:0");
    expect(calshowUrl(Date.UTC(2001, 0, 1, 0, 0, 5))).toBe("calshow:5");
    expect(calshowUrl(Date.UTC(2001, 0, 1) - 1000)).toBe("calshow:-1");
  });
});

describe("local events", () => {
  const stored: StoredEvent = {
    uid: "dayline-1@dayline",
    summary: "Bridge",
    location: "Club",
    notes: "Bring cards",
    allDay: false,
    start: "2026-12-12T19:00:00.000Z",
    end: "2026-12-12T20:00:00.000Z",
    timeZone: zone,
  };

  it("adds and removes a saved event by uid", () => {
    const added = addStoredEvent([], stored);
    expect(added).toEqual([stored]);
    expect(addStoredEvent(added, { ...stored, summary: "Bridge game" })).toEqual([{ ...stored, summary: "Bridge game" }]);
    expect(deleteStoredEvent(added, stored.uid)).toEqual([]);
  });

  it("hides a local event once the synced feed has the same uid or the same title and start", () => {
    const local = plan({ uid: "dayline-1@dayline", summary: "Bridge", start: new Date("2026-12-12T19:00:00.000Z"), source: "local" });
    const byUid = plan({ uid: "dayline-1@dayline", summary: "Renamed", start: new Date("2026-12-12T21:00:00.000Z"), source: "synced" });
    expect(isSameEvent(local, byUid)).toBe(true);
    expect(mergeEvents([byUid], [local]).map((event) => event.summary)).toEqual(["Renamed"]);

    const close = plan({
      uid: "apple-2",
      summary: "  bridge ",
      start: new Date("2026-12-12T19:04:00.000Z"),
      source: "synced",
    });
    expect(mergeEvents([close], [local])).toEqual([close]);

    const later = plan({
      uid: "apple-3",
      summary: "Bridge",
      start: new Date("2026-12-12T19:06:00.000Z"),
      source: "synced",
    });
    expect(mergeEvents([later], [local])).toHaveLength(2);
  });
});
