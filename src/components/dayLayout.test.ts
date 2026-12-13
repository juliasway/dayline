/**
 * @vitest-environment happy-dom
 */
import { StrictMode, act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DayView } from "./DayView";
import { measureHourRows } from "./measureRows";
import { dayStart, zonedToUtc } from "../lib/time";
import { addISODays } from "../lib/time";
import type { CalendarEvent } from "../lib/types";

const zone = "America/New_York";
const sunday = "2026-12-13";
const monday = "2026-12-14";
const tuesday = "2026-12-15";
const wednesday = "2026-12-16";

function timed(id: string, summary: string, iso: string, startHour: number, endHour: number): CalendarEvent {
  const { y, m, d } = { y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)), d: Number(iso.slice(8, 10)) };
  return {
    id,
    summary,
    location: "Club house",
    start: zonedToUtc(y, m, d, startHour, 0, 0, zone),
    end: zonedToUtc(y, m, d, endHour, 0, 0, zone),
    allDay: false,
    point: false,
    source: "synced",
  };
}

const brunch = timed("brunch", "Brunch", sunday, 10, 11);
const bridge = timed("bridge", "Bridge", monday, 14, 16);
const golf = timed("golf", "Golf", tuesday, 9, 10);
const market: CalendarEvent = {
  id: "market",
  summary: "Town market",
  location: "The square",
  start: dayStart(monday, zone),
  end: dayStart(addISODays(monday, 1), zone),
  allDay: true,
  point: false,
  source: "synced",
};

const byDay: Record<string, CalendarEvent[]> = {
  [sunday]: [brunch],
  [monday]: [market, bridge],
  [tuesday]: [golf],
  [wednesday]: [],
};

function box(top: number, height: number): DOMRect {
  return {
    x: 0,
    y: top,
    top,
    left: 0,
    right: 390,
    bottom: top + height,
    width: 390,
    height,
    toJSON() {
      return {};
    },
  } as DOMRect;
}

let rowHeight = 72;
const originalRect = Element.prototype.getBoundingClientRect;

function installRects() {
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const el = this as HTMLElement;
    if (el.classList.contains("timeline")) {
      const count = Array.from(el.children).filter((node) => (node as HTMLElement).classList?.contains("band")).length;
      return box(0, count * rowHeight);
    }
    if (el.classList.contains("band") && el.parentElement) {
      const bands = Array.from(el.parentElement.children).filter((node) =>
        (node as HTMLElement).classList.contains("band"),
      );
      const index = Math.max(0, bands.indexOf(el));
      return box(index * rowHeight, rowHeight);
    }
    return box(0, 0);
  };
}

describe("day timeline layout", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    rowHeight = 72;
    installRects();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
    Element.prototype.getBoundingClientRect = originalRect;
  });

  async function show(iso: string) {
    await act(async () => {
      root.render(
        createElement(
          StrictMode,
          null,
          createElement(DayView, {
            iso,
            zone,
            hours: [],
            events: byDay[iso] ?? [],
            connected: true,
            now: new Date("2026-12-16T16:00:00Z"),
            onAddHour: () => undefined,
            onOpenEvent: () => undefined,
          }),
        ),
      );
    });
  }

  function card(summary: string): HTMLElement | undefined {
    return [...host.querySelectorAll<HTMLElement>(".span-event")].find((node) => node.textContent?.includes(summary));
  }

  it("measures the live hour rows and ignores a timeline that is not ready", () => {
    const timeline = document.createElement("div");
    timeline.className = "timeline";
    const band = document.createElement("button");
    band.className = "band";
    timeline.append(band);
    expect(measureHourRows(timeline, 1)).toEqual([{ top: 0, height: 72 }]);
    rowHeight = 0;
    expect(measureHourRows(timeline, 1)).toBeNull();
    rowHeight = 72;
    expect(measureHourRows(timeline, 2)).toBeNull();
  });

  it("keeps timed cards visible across day changes, including days with and without all-day plans", async () => {
    await show(sunday);
    expect(host.querySelector(".all-day")).toBeNull();
    expect(card("Brunch")?.style.top).toBe("292px");
    expect(card("Brunch")?.style.height).toBe("64px");

    await show(monday);
    expect(host.querySelector(".all-day-open")?.textContent).toContain("Town market");
    expect(card("Brunch")).toBeUndefined();
    expect(card("Bridge")?.style.top).toBe("580px");
    expect(card("Bridge")?.style.height).toBe("136px");

    await show(tuesday);
    expect(host.querySelector(".all-day")).toBeNull();
    expect(card("Golf")?.textContent).toContain("Golf");
    expect(card("Bridge")).toBeUndefined();

    await show(wednesday);
    expect(host.querySelector(".span-event")).toBeNull();
    expect(host.textContent).toContain("Nothing scheduled this day.");

    await show(tuesday);
    expect(card("Golf")).toBeTruthy();

    await show(monday);
    expect(card("Bridge")?.getAttribute("type")).toBe("button");
    expect(card("Bridge")?.querySelector("a")).toBeNull();
    expect(host.querySelectorAll(".band").length).toBe(16);
  });

  it("shows timed cards on a fresh visit to a day that already has plans", async () => {
    await show(monday);
    expect(card("Bridge")?.textContent).toContain("Club house");
    expect(host.querySelector(".all-day-open")?.textContent).toContain("Town market");
  });

  it("remeasures when the viewport changes and keeps the last good layout if rows have no height yet", async () => {
    await show(sunday);
    const before = card("Brunch")?.getAttribute("style");
    rowHeight = 0;
    await act(async () => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(card("Brunch")?.getAttribute("style")).toBe(before);

    rowHeight = 90;
    await act(async () => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(card("Brunch")?.style.top).toBe("364px");
    expect(card("Brunch")?.style.height).toBe("82px");
  });

  it("repositions cards when early and late hours are shown", async () => {
    await show(sunday);
    expect(card("Brunch")?.style.top).toBe("292px");
    const toggle = [...host.querySelectorAll("button")].find((node) =>
      node.textContent?.includes("Show early morning and late night"),
    );
    await act(async () => {
      toggle?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host.querySelectorAll(".band").length).toBe(24);
    expect(card("Brunch")?.style.top).toBe("724px");
    expect(card("Brunch")?.textContent).toContain("Brunch");
  });
});
