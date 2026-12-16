import { describe, expect, it } from "vitest";
import { eventsBetween } from "./ics";
import { dayStart, formatTime } from "./time";
import sample from "../test-fixtures/timezone-sample.ics?raw";

const ZONE = "America/New_York";
const clock = (d: Date, zone = ZONE) => formatTime(d, zone).replace(/\u00a0/g, " ");
const day = (ics: string, iso: string, zone = ZONE) => {
  const next = new Date(Date.parse(`${iso}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
  return eventsBetween(ics, dayStart(iso, zone), dayStart(next, zone), zone).events;
};
const wrap = (body: string) => `BEGIN:VCALENDAR\nVERSION:2.0\n${body}\nEND:VCALENDAR`;

describe("time zones render on the device's local clock", () => {
  it("shows a TZID 3 PM ET event and a 20:00Z event both at 3 PM", () => {
    const events = day(sample, "2026-12-16");
    const tzid = events.find((e) => e.uid === "tzid-massage");
    const utc = events.find((e) => e.uid === "utc-3pm");
    expect(tzid && clock(tzid.start)).toBe("3:00 PM");
    expect(utc && clock(utc.start)).toBe("3:00 PM");
    expect(tzid?.start.toISOString()).toBe("2026-12-16T20:00:00.000Z");
    expect(utc?.start.toISOString()).toBe("2026-12-16T20:00:00.000Z");
  });

  it("shows a floating 3 PM time at 3 PM, not 10 AM", () => {
    const floating = day(sample, "2026-12-16").find((e) => e.uid === "floating-3pm");
    expect(floating && clock(floating.start)).toBe("3:00 PM");
    expect(floating && clock(floating.end)).toBe("4:00 PM");
  });

  it("keeps an all-day event on its date", () => {
    const allDay = day(sample, "2026-12-16").find((e) => e.uid === "allday");
    expect(allDay?.allDay).toBe(true);
    expect(day(sample, "2026-12-17").some((e) => e.uid === "allday")).toBe(false);
  });

  it("keeps floating weekly repeats at 3 PM and honors a floating EXDATE", () => {
    expect(day(sample, "2026-12-16").find((e) => e.uid === "weekly-floating" && clock(e.start) === "3:00 PM")).toBeTruthy();
    expect(day(sample, "2026-12-23").some((e) => e.uid === "weekly-floating")).toBe(false);
    expect(day(sample, "2026-12-30").some((e) => e.uid === "weekly-floating")).toBe(true);
  });

  it("applies a RECURRENCE-ID override and a UTC EXDATE on a TZID series", () => {
    const on16 = day(sample, "2026-12-16").filter((e) => e.uid === "weekly-tzid");
    expect(on16.map((e) => clock(e.start))).toEqual(["5:00 PM"]);
    expect(day(sample, "2026-12-09").some((e) => e.uid === "weekly-tzid")).toBe(false);
    expect(day(sample, "2026-12-23").filter((e) => e.uid === "weekly-tzid").map((e) => clock(e.start))).toEqual(["1:00 PM"]);
  });

  it("reads a custom TZID defined by VTIMEZONE, in winter and summer", () => {
    const vtz = `BEGIN:VTIMEZONE\nTZID:Eastern Time\nBEGIN:STANDARD\nDTSTART:19701101T020000\nTZOFFSETFROM:-0400\nTZOFFSETTO:-0500\nRRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU\nEND:STANDARD\nBEGIN:DAYLIGHT\nDTSTART:19700308T020000\nTZOFFSETFROM:-0500\nTZOFFSETTO:-0400\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU\nEND:DAYLIGHT\nEND:VTIMEZONE`;
    const winter = wrap(`${vtz}\nBEGIN:VEVENT\nUID:c\nSUMMARY:Custom\nDTSTART;TZID=Eastern Time:20261216T150000\nDTEND;TZID=Eastern Time:20261216T160000\nEND:VEVENT`);
    const summer = wrap(`${vtz}\nBEGIN:VEVENT\nUID:c\nSUMMARY:Custom\nDTSTART;TZID=Eastern Time:20260716T150000\nDTEND;TZID=Eastern Time:20260716T160000\nEND:VEVENT`);
    expect(clock(day(winter, "2026-12-16")[0].start)).toBe("3:00 PM");
    expect(day(winter, "2026-12-16")[0].start.toISOString()).toBe("2026-12-16T20:00:00.000Z");
    expect(day(summer, "2026-07-16")[0].start.toISOString()).toBe("2026-07-16T19:00:00.000Z");
  });

  it("treats path-style, Windows, and unknown TZID names as Eastern or local, never UTC", () => {
    for (const tzid of ["/freeassociation.sourceforge.net/America/New_York", "Eastern Standard Time", "No/Such_Zone"]) {
      const ics = wrap(`BEGIN:VEVENT\nUID:x\nSUMMARY:X\nDTSTART;TZID=${tzid}:20261216T150000\nDTEND;TZID=${tzid}:20261216T160000\nEND:VEVENT`);
      expect(clock(day(ics, "2026-12-16")[0].start), tzid).toBe("3:00 PM");
    }
  });

  it("follows the device zone: the same file in Los Angeles shows noon", () => {
    const la = "America/Los_Angeles";
    const events = day(sample, "2026-12-16", la);
    expect(clock(events.find((e) => e.uid === "utc-3pm")!.start, la)).toBe("12:00 PM");
    expect(clock(events.find((e) => e.uid === "tzid-massage")!.start, la)).toBe("12:00 PM");
    expect(clock(events.find((e) => e.uid === "floating-3pm")!.start, la)).toBe("3:00 PM");
  });
});
