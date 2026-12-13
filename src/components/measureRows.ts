export interface RowMetric {
  top: number;
  height: number;
}

/** Turn live row boxes into timeline-relative metrics, or refuse an incomplete reading. */
export function rowsFromBoxes(
  rootTop: number,
  boxes: { top: number; height: number }[],
  expectedCount: number,
): RowMetric[] | null {
  if (boxes.length !== expectedCount || expectedCount === 0) return null;
  const next = boxes.map((box) => ({
    top: Math.round(box.top - rootTop),
    height: Math.round(box.height),
  }));
  if (next.some((row) => row.height <= 0)) return null;
  return next;
}

export function sameRowMetrics(prev: RowMetric[], next: RowMetric[]): boolean {
  return (
    prev.length === next.length &&
    prev.every((item, index) => item.top === next[index]?.top && item.height === next[index]?.height)
  );
}

/** Measure the hour rows currently in the timeline. A short or zero-height list is ignored. */
export function measureHourRows(root: HTMLElement, expectedCount: number): RowMetric[] | null {
  const bands = Array.from(root.children).filter(
    (node): node is HTMLElement => node instanceof HTMLElement && node.classList.contains("band"),
  );
  const rootBox = root.getBoundingClientRect();
  return rowsFromBoxes(
    rootBox.top,
    bands.map((band) => {
      const box = band.getBoundingClientRect();
      return { top: box.top, height: box.height };
    }),
    expectedCount,
  );
}
