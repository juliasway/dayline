import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DayView, SpanCard } from "./DayView";
import type { EventSpan } from "../lib/view";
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
    const buttons = [...html.matchAll(/<button\b([^>]*)>/g)].map((match) => match[1] ?? "");
    const bands = buttons.filter((attrs) => attrs.includes('class="band'));
    expect(bands.length).toBe(16);
    expect(bands.every((attrs) => attrs.includes('type="button"'))).toBe(true);
  });

  it("makes the whole event card one button and keeps maps off the card", () => {
    const span: EventSpan = {
      key: "bridge",
      summary: "Bridge",
      location: "Club house",
      timeLabel: "2:00–3:00 PM",
      startIndex: 0,
      endIndex: 1,
      lane: 0,
      laneCount: 1,
    };
    const html = renderToStaticMarkup(
      createElement(SpanCard, {
        span,
        metrics: [{ top: 12, height: 80 }],
        onOpen: () => undefined,
      }),
    );
    expect(html).toMatch(/<button\b[^>]*type="button"[^>]*class="span-event"/);
    expect(html).toContain("Bridge");
    expect(html).toContain("Club house");
    expect(html).toContain('class="where"');
    expect(html).not.toContain("<a");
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
    expect(html).toContain('href="https://maps.apple.com/?q=The%20square"');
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
