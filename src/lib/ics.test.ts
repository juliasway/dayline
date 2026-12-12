import { describe, expect, it } from "vitest";
import { eventsBetween, unfoldIcs } from "./ics";
import { dayStart, formatTime, zonedToUtc } from "./time";
import { addISODays } from "./time";

const ZONE = "America/New_York";

function range(startIso: string, endIso: string): [Date, Date] {
  return [dayStart(startIso, ZONE), dayStart(endIso, ZONE)];
}

describe("ics", () => {
  it("unfolds folded lines", () => {
    expect(unfoldIcs("SUMMARY:Folded long\r\n title\r\n")).toBe("SUMMARY:Folded longtitle\n");
    expect(unfoldIcs("SUMMARY:Folded long \r\n title\r\n")).toBe("SUMMARY:Folded long title\n");
  });

  it("places a timed event on the clock time in its zone", () => {
    const ics = `BEGIN:VCALENDAR
X-WR-CALNAME:Test Cal
BEGIN:VEVENT
UID:walk
SUMMARY:Folded long
  title
DTSTART;TZID=America/New_York:20261212T090000
DTEND;TZID=America/New_York:20261212T110000
BEGIN:VALARM
ACTION:DISPLAY
DESCRIPTION:Reminder
TRIGGER:-PT30M
END:VALARM
END:VEVENT
END:VCALENDAR`;
    const [start, end] = range("2026-12-12", "2026-12-13");
    const parsed = eventsBetween(ics, start, end, ZONE);
    expect(parsed.name).toBe("Test Cal");
    expect(parsed.events).toHaveLength(1);
    expect(parsed.events[0].summary).toBe("Folded long title");
    expect(parsed.events[0].start.toISOString()).toBe("2026-12-12T14:00:00.000Z");
    expect(parsed.events[0].end.toISOString()).toBe("2026-12-12T16:00:00.000Z");
  });

  it("expands a weekly rule and honors EXDATE", () => {
    const ics = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:sat
SUMMARY:Pickleball
DTSTART;TZID=America/New_York:20261212T090000
DTEND;TZID=America/New_York:20261212T110000
RRULE:FREQ=WEEKLY;BYDAY=SA
EXDATE;TZID=America/New_York:20261219T090000
END:VEVENT
END:VCALENDAR`;
    const [start, end] = range("2026-12-12", "2026-12-27");
    const dates = eventsBetween(ics, start, end, ZONE).events.map((event) => event.start.toISOString());
    expect(dates).toEqual(["2026-12-12T14:00:00.000Z", "2026-12-26T14:00:00.000Z"]);
  });

  it("stops a weekly rule at COUNT", () => {
    const ics = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:count
SUMMARY:Twice
DTSTART;TZID=America/New_York:20261212T090000
DTEND;TZID=America/New_York:20261212T100000
RRULE:FREQ=WEEKLY;COUNT=2
END:VEVENT
END:VCALENDAR`;
    const [start, end] = range("2026-12-01", "2027-02-01");
    const events = eventsBetween(ics, start, end, ZONE).events;
    expect(events).toHaveLength(2);
    expect(events[1].start.toISOString()).toBe("2026-12-19T14:00:00.000Z");
  });

  it("keeps an all-day event on its own date only", () => {
    const ics = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:xmas
SUMMARY:Christmas Day
DTSTART;VALUE=DATE:20261225
DTEND;VALUE=DATE:20261226
END:VEVENT
END:VCALENDAR`;
    const onDay = eventsBetween(ics, ...range("2026-12-25", "2026-12-26"), ZONE).events;
    const next = eventsBetween(ics, ...range("2026-12-26", "2026-12-27"), ZONE).events;
    expect(onDay.map((event) => event.summary)).toEqual(["Christmas Day"]);
    expect(onDay[0].allDay).toBe(true);
    expect(next).toHaveLength(0);
  });

  it("converts UTC times onto the local clock", () => {
    const ics = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:z
SUMMARY:Call
DTSTART:20261212T150000Z
DTEND:20261212T160000Z
END:VEVENT
END:VCALENDAR`;
    const [start, end] = range("2026-12-12", "2026-12-13");
    const event = eventsBetween(ics, start, end, ZONE).events[0];
    expect(formatTime(event.start, ZONE).replace("\u00a0", " ")).toBe("10:00 AM");
  });

  it("keeps the local hour across daylight saving", () => {
    const ics = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:dst
SUMMARY:Morning
DTSTART;TZID=America/New_York:20260301T090000
DTEND;TZID=America/New_York:20260301T100000
RRULE:FREQ=WEEKLY
END:VEVENT
END:VCALENDAR`;
    const before = zonedToUtc(2026, 3, 1, 9, 0, 0, ZONE);
    const after = zonedToUtc(2026, 3, 8, 9, 0, 0, ZONE);
    const events = eventsBetween(ics, before, new Date(after.getTime() + 3600_000), ZONE).events;
    const match = events.find((event) => event.start.getTime() === after.getTime());
    expect(match).toBeTruthy();
    expect(formatTime(after, ZONE).replace("\u00a0", " ")).toBe("9:00 AM");
    expect(after.toISOString()).toBe("2026-03-08T13:00:00.000Z");
  });

  it("repeats the last Friday of the month", () => {
    const ics = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:last
SUMMARY:Last Friday
DTSTART;TZID=America/New_York:20260130T120000
DTEND;TZID=America/New_York:20260130T130000
RRULE:FREQ=MONTHLY;BYDAY=-1FR
END:VEVENT
END:VCALENDAR`;
    const events = eventsBetween(ics, ...range("2026-02-01", "2026-03-01"), ZONE).events;
    expect(events).toHaveLength(1);
    expect(events[0].start.toISOString()).toBe(zonedToUtc(2026, 2, 27, 12, 0, 0, ZONE).toISOString());
  });

  it("skips a cancelled instance", () => {
    const ics = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:series
SUMMARY:Class
DTSTART;TZID=America/New_York:20261212T150000
DTEND;TZID=America/New_York:20261212T160000
RRULE:FREQ=DAILY;COUNT=3
END:VEVENT
BEGIN:VEVENT
UID:series
SUMMARY:Class
RECURRENCE-ID;TZID=America/New_York:20261213T150000
DTSTART;TZID=America/New_York:20261213T150000
DTEND;TZID=America/New_York:20261213T160000
STATUS:CANCELLED
END:VEVENT
END:VCALENDAR`;
    const events = eventsBetween(ics, ...range("2026-12-12", "2026-12-16"), ZONE).events;
    expect(events.map((event) => event.start.toISOString())).toEqual([
      "2026-12-12T20:00:00.000Z",
      "2026-12-14T20:00:00.000Z",
    ]);
  });

  it("reads a Google-style folded all-day line", () => {
    const ics = `BEGIN:VCALENDAR
X-WR-CALNAME:Holidays in United States
BEGIN:VEVENT
DTSTART;VALUE=DATE:20261225
DTEND;VALUE=DATE:20261226
SUMMARY:Christmas Day
DESCRIPTION:Public holiday\\, observed
END:VEVENT
END:VCALENDAR`;
    const parsed = eventsBetween(ics, dayStart("2026-12-25", ZONE), dayStart("2026-12-26", ZONE), ZONE);
    expect(parsed.name).toBe("Holidays in United States");
    expect(parsed.events[0].summary).toBe("Christmas Day");
    expect(addISODays("2026-12-25", 0)).toBe("2026-12-25");
  });
});
