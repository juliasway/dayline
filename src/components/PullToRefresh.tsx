import { useEffect, useRef, useState } from "react";
import { canStartPull, pullLabel, pullMove, pullRelease, type PullPhase } from "../lib/pullRefresh";

export function PullToRefresh({
  disabled,
  busy,
  onRefresh,
}: {
  disabled: boolean;
  busy: boolean;
  onRefresh: () => void;
}) {
  const [distance, setDistance] = useState(0);
  const [phase, setPhase] = useState<PullPhase>("idle");
  const phaseRef = useRef<PullPhase>("idle");
  const distanceRef = useRef(0);
  const disabledRef = useRef(disabled);
  const onRefreshRef = useRef(onRefresh);
  const sawBusy = useRef(false);
  disabledRef.current = disabled;
  onRefreshRef.current = onRefresh;

  function publish(nextDistance: number, nextPhase: PullPhase) {
    distanceRef.current = nextDistance;
    phaseRef.current = nextPhase;
    setDistance(nextDistance);
    setPhase(nextPhase);
  }

  useEffect(() => {
    if (disabled && phaseRef.current !== "refreshing") publish(0, "idle");
  }, [disabled]);

  useEffect(() => {
    if (phase !== "refreshing") {
      sawBusy.current = false;
      return;
    }
    if (busy) {
      sawBusy.current = true;
      return;
    }
    if (sawBusy.current) publish(0, "idle");
  }, [busy, phase]);

  useEffect(() => {
    let track: { x: number; y: number; active: boolean } | null = null;

    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) return;
      const touch = event.touches[0];
      if (!touch) return;
      track = {
        x: touch.clientX,
        y: touch.clientY,
        active: canStartPull(window.scrollY, disabledRef.current) && phaseRef.current !== "refreshing",
      };
    };

    const onMove = (event: TouchEvent) => {
      if (!track?.active || event.touches.length !== 1) return;
      const touch = event.touches[0];
      if (!touch) return;
      const move = pullMove({
        scrollY: window.scrollY,
        sheetOpen: disabledRef.current,
        dx: touch.clientX - track.x,
        dy: touch.clientY - track.y,
      });
      if (move.action === "ignore") {
        track.active = false;
        publish(0, "idle");
        return;
      }
      if (move.action === "idle") {
        publish(0, "idle");
        return;
      }
      if (move.distance >= 12 && event.cancelable) event.preventDefault();
      publish(move.distance, move.armed ? "ready" : "pull");
    };

    const onEnd = () => {
      const active = track?.active ?? false;
      track = null;
      if (!active) return;
      if (pullRelease(phaseRef.current === "ready") === "refresh") {
        onRefreshRef.current();
        publish(44, "refreshing");
        return;
      }
      publish(0, "idle");
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  const label = pullLabel(phase);
  const open = phase !== "idle";
  return (
    <div
      className={`pull-cue${open ? " is-open" : ""}${phase === "pull" || phase === "ready" ? " is-dragging" : ""}`}
      style={{ height: open ? distance : 0 }}
      role="status"
      aria-live="polite"
    >
      <span>{label}</span>
    </div>
  );
}
