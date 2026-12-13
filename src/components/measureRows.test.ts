import { describe, expect, it } from "vitest";
import { rowsFromBoxes, sameRowMetrics } from "./measureRows";

describe("hour row measurements", () => {
  it("places each row relative to the timeline and keeps only complete readings", () => {
    expect(
      rowsFromBoxes(100, [
        { top: 100, height: 72.4 },
        { top: 172.4, height: 71.6 },
      ], 2),
    ).toEqual([
      { top: 0, height: 72 },
      { top: 72, height: 72 },
    ]);
  });

  it("refuses a short list or a row that has not been laid out", () => {
    expect(rowsFromBoxes(0, [{ top: 0, height: 72 }], 2)).toBeNull();
    expect(
      rowsFromBoxes(0, [
        { top: 0, height: 72 },
        { top: 72, height: 0 },
      ], 2),
    ).toBeNull();
    expect(rowsFromBoxes(0, [], 0)).toBeNull();
  });

  it("treats an unchanged reading as the same layout", () => {
    const rows = [
      { top: 0, height: 72 },
      { top: 72, height: 72 },
    ];
    expect(sameRowMetrics(rows, [...rows])).toBe(true);
    expect(sameRowMetrics(rows, [{ top: 0, height: 80 }, { top: 80, height: 80 }])).toBe(false);
  });
});
