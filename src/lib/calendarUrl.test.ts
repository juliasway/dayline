import { describe, expect, it } from "vitest";
import { assertPublicCalendarUrl, extractCalendarInput, normalizeCalendarUrl, relayUrls } from "./calendarUrl";

describe("calendar links", () => {
  it("turns a webcal link into https", () => {
    expect(normalizeCalendarUrl("webcal://p01-caldav.icloud.com/published/2/abc")).toBe(
      "https://p01-caldav.icloud.com/published/2/abc",
    );
    expect(normalizeCalendarUrl("webcals://calendar.google.com/calendar/ical/x/public/basic.ics")).toBe(
      "https://calendar.google.com/calendar/ical/x/public/basic.ics",
    );
  });

  it("finds a link pasted with extra words", () => {
    const found = extractCalendarInput("Here is my calendar webcal://p02-caldav.icloud.com/published/2/token");
    expect(found).toEqual({ kind: "url", url: "https://p02-caldav.icloud.com/published/2/token" });
  });

  it("recognizes pasted calendar text", () => {
    const found = extractCalendarInput("BEGIN:VCALENDAR\nEND:VCALENDAR");
    expect(found.kind).toBe("ics");
  });

  it("rejects private and non-https addresses", () => {
    expect(() => assertPublicCalendarUrl("http://calendar.google.com/x.ics")).toThrow(/https/);
    expect(() => assertPublicCalendarUrl("https://127.0.0.1/secret.ics")).toThrow(/private/);
    expect(() => assertPublicCalendarUrl("https://192.168.1.5/cal.ics")).toThrow(/private/);
    expect(() => assertPublicCalendarUrl("javascript:alert(1)")).toThrow();
    expect(assertPublicCalendarUrl("https://calendar.google.com/calendar/ical/abc/public/basic.ics").hostname).toBe(
      "calendar.google.com",
    );
  });

  it("builds relay urls without dropping the calendar address", () => {
    const target = "https://calendar.google.com/calendar/ical/en.usa%23holiday/public/basic.ics";
    const relays = relayUrls(target);
    expect(relays[0]).toBe(`https://proxy.cors.dev/${target}`);
    expect(relays[1]).toContain(encodeURIComponent(target));
  });
});
