import { describe, expect, it } from "vitest";
import { describeDay } from "./story";
import type { HourPoint } from "./types";
import { buildDay } from "./view";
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

describe("buildDay", () => {
  it("keeps a long event beside each hour it covers", () => {
    const zone = "America/New_York";
    const built = buildDay({
      iso: "2026-12-12",
      zone,
      hours: [hour(9, 70), hour(10, 72), hour(11, 74)],
      events: [
        {
          id: "game",
          summary: "Pickleball",
          location: "Spanish Springs",
          start: zonedToUtc(2026, 12, 12, 9, 0, 0, zone),
          end: zonedToUtc(2026, 12, 12, 11, 0, 0, zone),
          allDay: false,
          point: false,
        },
      ],
      example: true,
      showOvernight: false,
      now: zonedToUtc(2026, 12, 12, 10, 15, 0, zone),
    });
    const at9 = built.rows.find((row) => row.hour === 9)!;
    const at10 = built.rows.find((row) => row.hour === 10)!;
    const at11 = built.rows.find((row) => row.hour === 11)!;
    expect(at9.starting.map((event) => event.summary)).toEqual(["Pickleball"]);
    expect(at9.starting[0].timeLabel.replace("\u00a0", " ")).toBe("9:00–11:00 AM");
    expect(at9.starting[0].example).toBe(true);
    expect(at10.continuing[0].timeLabel.replace("\u00a0", " ")).toContain("11:00 AM");
    expect(at11.starting).toHaveLength(0);
    expect(at11.continuing).toHaveLength(0);
    expect(at10.isNow).toBe(true);
    expect(at9.rainLine).toContain("%");
  });
});
