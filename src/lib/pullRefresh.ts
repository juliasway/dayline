/** Finger travel that arms a refresh. A shorter pull snaps back. */
export const PULL_THRESHOLD = 64;
/** How far the indicator is allowed to follow the finger. */
export const PULL_MAX = 96;

export type PullPhase = "idle" | "pull" | "ready" | "refreshing";

export interface PullSample {
  scrollY: number;
  sheetOpen: boolean;
  dx: number;
  dy: number;
}

export type PullMove =
  | { action: "ignore" }
  | { action: "idle" }
  | { action: "pull"; distance: number; armed: boolean };

/** A pull can start only at the top of the page, and never while a sheet is open. */
export function canStartPull(scrollY: number, sheetOpen: boolean): boolean {
  return scrollY <= 0 && !sheetOpen;
}

/**
 * Read one downward touch.
 * dy > 0 means the finger moved down. A sideways swipe is ignored.
 */
export function pullMove(sample: PullSample): PullMove {
  if (!canStartPull(sample.scrollY, sample.sheetOpen)) return { action: "ignore" };
  const absX = Math.abs(sample.dx);
  const absY = Math.abs(sample.dy);
  if (absX > absY && absX > 12) return { action: "ignore" };
  if (sample.dy <= 0) return { action: "idle" };
  const distance = Math.min(PULL_MAX, Math.round(sample.dy));
  return { action: "pull", distance, armed: distance >= PULL_THRESHOLD };
}

export function pullRelease(armed: boolean): "refresh" | "cancel" {
  return armed ? "refresh" : "cancel";
}

export function pullLabel(phase: PullPhase): string {
  if (phase === "ready") return "Release to refresh";
  if (phase === "refreshing") return "Refreshing…";
  if (phase === "pull") return "Pull to refresh";
  return "";
}
