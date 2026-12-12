import { describe, expect, it } from "vitest";
import { describeDay } from "./story";
import type { HourPoint } from "./types";
import { buildDay, scheduleEvents } from "./view";
import { zonedToUtc } from "./time";

function hour(h: number, temperature: number, pop = 0, inches = 0): HourPoint {
  return {
    iso: "2026-12-12",
    hour: h,
    temperature,
    precipProbability: pop,
    precipInches: inches,
    weatherCode: pop >= 40 ? 63 : 0,
  };
}

describe("describeDay", () => {
  it("tells the temperature shift and when rain falls", () => {
    const hours = [
      hour(8, 39),
      hour(15, 67),
      hour(13, 64, 80, 0.1),
      hour(14, 63, 90, 0.12),
      hour(15, 67, 70, 0.08),
      hour(16, 66, 60, 0.1),
    ];
    const story = describeDay(hours);
    expect(story.temp).toBe("About 39° at 8 AM, rising to 67° by 3 PM.");
    expect(story.rain).toBe("Rain likely from 1 PM until 5 PM, about 0.40 inches.");
    expect(story.rainy).toBe(true);
  });

  it("says when no rain is expected", () => {
    const story = describeDay([hour(8, 70), hour(15, 72)]);
    expect(story.temp).toBe("Holding near 70–72° through the day.");
    expect(story.rain).toBe("No rain expected.");
  });

  it("describes rain that lasts all day", () => {
    const hours = Array.from({ length: 24 }, (_, index) => hour(index, 70, 80, 0.02));
    expect(describeDay(hours).rain).toContain("through the day and night");
  });

  it("names a single rainy hour", () => {
    const story = describeDay([hour(8, 80), hour(15, 70, 50, 0.1)]);
    expect(story.temp).toContain("falling");
    expect(story.rain).toBe("Rain likely around 3 PM, about 0.10 inches.");
  });
});

describe("scheduleEvents", () => {
  const plan = {
    id: "real",
    summary: "Bridge",
    location: "",
    start: new Date("2026-12-12T19:00:00Z"),
    end: new Date("2026-12-12T20:00:00Z"),
    allDay: false,
    point: false,
  };

  it("shows only a connected calendar and never fills in sample plans", () => {
    expect(scheduleEvents(false, false, [plan])).toEqual([]);
    expect(scheduleEvents(false, true, [plan])).toEqual([]);
    expect(scheduleEvents(true, true, [plan])).toEqual([]);
    expect(scheduleEvents(true, false, [plan])).toEqual([plan]);
    expect(scheduleEvents(true, false, [])).toEqual([]);
  });
});

describe("buildDay", () => {
  const zone = "America/New_York";
  const event = (
    id: string,
    summary: string,
    start: [number, number],
    end: [number, number],
  ) => ({
    id,
    summary,
    location: "Spanish Springs",
    start: zonedToUtc(2026, 12, 12, start[0], start[1], 0, zone),
    end: zonedToUtc(2026, 12, 12, end[0], end[1], 0, zone),
    allDay: false,
    point: false,
  });

  it("draws one block across every hour a plan covers", () => {
    const built = buildDay({
      iso: "2026-12-12",
      zone,
      hours: [hour(9, 51), hour(10, 57), hour(11, 62)],
      events: [event("game", "Pickleball", [9, 0], [11, 0])],
      showOvernight: false,
      now: zonedToUtc(2026, 12, 12, 10, 15, 0, zone),
    });
    expect(built.spans).toHaveLength(1);
    const span = built.spans[0];
    expect(span.summary).toBe("Pickleball");
    expect(span.lane).toBe(0);
    expect(span.laneCount).toBe(1);
    expect(span.startIndex).toBe(built.rows.findIndex((row) => row.hour === 9));
    expect(span.endIndex).toBe(built.rows.findIndex((row) => row.hour === 11));
    expect(span.timeLabel.replace("\u00a0", " ")).toBe("9:00–11:00 AM");
    expect(built.rows.find((row) => row.hour === 10)?.isNow).toBe(true);
    expect(built.rows.find((row) => row.hour === 9)?.band).toBe("#d4ebf8");
    expect(built.rows.find((row) => row.hour === 9)?.rainTier).toBe("none");
    expect(built.rows.find((row) => row.hour === 10)?.band).toBe("#f8e7a4");
    expect(built.rows.find((row) => row.hour === 9)?.rainLine).toContain("%");
  });

  it("puts overlapping plans in side-by-side lanes", () => {
    const built = buildDay({
      iso: "2026-12-12",
      zone,
      hours: [],
      events: [
        event("game", "Pickleball", [9, 0], [11, 0]),
        event("lunch", "Lunch", [10, 0], [11, 0]),
        event("walk", "Morning walk", [7, 30], [8, 30]),
      ],
      showOvernight: false,
      now: zonedToUtc(2026, 12, 12, 8, 0, 0, zone),
    });
    const walk = built.spans.find((span) => span.summary === "Morning walk");
    const game = built.spans.find((span) => span.summary === "Pickleball");
    const lunch = built.spans.find((span) => span.summary === "Lunch");
    expect(walk?.laneCount).toBe(1);
    expect(game?.lane).toBe(0);
    expect(lunch?.lane).toBe(1);
    expect(game?.laneCount).toBe(2);
    expect(lunch?.laneCount).toBe(2);
    expect(game?.endIndex).toBe(lunch?.endIndex);
  });

  it("flags a thunderstorm hour for dense rain lines and a lightning mark", () => {
    const built = buildDay({
      iso: "2026-12-12",
      zone,
      hours: [
        {
          iso: "2026-12-12",
          hour: 15,
          temperature: 82,
          precipProbability: 95,
          precipInches: 0.4,
          weatherCode: 99,
        },
        {
          iso: "2026-12-12",
          hour: 8,
          temperature: 50,
          precipProbability: 15,
          precipInches: 0,
          weatherCode: 1,
        },
      ],
      events: [],
      showOvernight: false,
      now: zonedToUtc(2026, 12, 12, 8, 0, 0, zone),
    });
    const storm = built.rows.find((row) => row.hour === 15);
    const dry = built.rows.find((row) => row.hour === 8);
    expect(storm?.rainTier).toBe("high");
    expect(storm?.storm).toBe(true);
    expect(storm?.band).toBe("#f6c98a");
    expect(dry?.rainTier).toBe("none");
    expect(dry?.band).toBe("#d4ebf8");
  });
});
