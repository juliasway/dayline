import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DayView } from "./DayView";
import { EventDetailSheet } from "./EventSheets";
import { dayStart, zonedToUtc } from "../lib/time";
import { addISODays } from "../lib/time";
import type { CalendarEvent } from "../lib/types";

const zone = "America/New_York";

const market: CalendarEvent = {
  id: "market",
  summary: "Town market",
  location: "The square",
  notes: "Bring a bag",
  start: dayStart("2026-12-25", zone),
  end: dayStart(addISODays("2026-12-25", 1), zone),
  allDay: true,
  point: false,
  source: "synced",
};

describe("event taps", () => {
  it("renders an all-day plan and empty hours as real buttons", () => {
    const html = renderToStaticMarkup(
      createElement(DayView, {
        iso: "2026-12-25",
        zone,
        hours: [],
        events: [market],
        connected: true,
        now: new Date("2026-12-25T16:00:00Z"),
        onAddHour: () => undefined,
        onOpenEvent: () => undefined,
      }),
    );
    expect(html).toContain('class="all-day-open"');
    expect(html).toContain("Town market");
    expect(html).toContain("Add an event at");
    expect(html).toMatch(/<button[^>]*class="all-day-open"[^>]*>/);
    expect(html).toMatch(/<button[^>]*class="band[^"]*"[^>]*>/);
  });

  it("opens event details with a same-window Apple Calendar link", () => {
    const html = renderToStaticMarkup(
      createElement(EventDetailSheet, {
        event: market,
        zone,
        onClose: () => undefined,
        onDownload: () => undefined,
        onRemove: () => undefined,
      }),
    );
    expect(html).toContain("Town market");
    expect(html).toContain("Bring a bag");
    expect(html).toContain("Open in Apple Calendar");
    expect(html).toContain('href="calshow:');
    expect(html).not.toContain("target=");
    expect(html).toContain("Edit or delete in Apple Calendar");
  });

  it("offers to download or remove a plan that lives only on this phone", () => {
    const html = renderToStaticMarkup(
      createElement(EventDetailSheet, {
        event: {
          ...market,
          allDay: false,
          source: "local",
          start: zonedToUtc(2026, 12, 25, 14, 0, 0, zone),
          end: zonedToUtc(2026, 12, 25, 15, 0, 0, zone),
        },
        zone,
        onClose: () => undefined,
        onDownload: () => undefined,
        onRemove: () => undefined,
      }),
    );
    expect(html).toContain("Download .ics again");
    expect(html).toContain("Remove from Dayline");
    expect(html).not.toContain("Edit or delete in Apple Calendar");
  });
});
