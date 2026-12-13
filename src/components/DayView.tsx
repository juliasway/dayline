import { useLayoutEffect, useRef, useState } from "react";
import type { CalendarEvent, HourPoint } from "../lib/types";
import { buildDay, type EventSpan } from "../lib/view";
import { LightningIcon, WeatherGlyph } from "./Icons";

export function DayView({
  iso,
  zone,
  hours,
  events,
  connected,
  now,
  onAddHour,
  onOpenEvent,
}: {
  iso: string;
  zone: string;
  hours: HourPoint[];
  events: CalendarEvent[];
  connected: boolean;
  now: Date;
  onAddHour: (hour: number) => void;
  onOpenEvent: (id: string) => void;
}) {
  const [showOvernight, setShowOvernight] = useState(false);
  const built = buildDay({ iso, zone, hours, events, showOvernight, now });
  const timedCount = events.filter((event) => !event.allDay).length;
  const timelineRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<(HTMLElement | null)[]>([]);
  const [metrics, setMetrics] = useState<{ top: number; height: number }[]>([]);

  const layoutKey = `${iso}|${showOvernight}|${built.rows.map((row) => row.hour).join(",")}|${built.spans.map((span) => span.key).join(",")}`;
  useLayoutEffect(() => {
    const root = timelineRef.current;
    if (!root) return;
    const measure = () => {
      const base = root.getBoundingClientRect().top;
      const next = rowRefs.current.map((el) => {
        if (!el) return { top: 0, height: 0 };
        const rect = el.getBoundingClientRect();
        return { top: Math.round(rect.top - base), height: Math.round(rect.height) };
      });
      setMetrics((prev) => {
        if (
          prev.length === next.length &&
          prev.every((item, index) => item.top === next[index]?.top && item.height === next[index]?.height)
        ) {
          return prev;
        }
        return next;
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    for (const el of rowRefs.current) if (el) observer.observe(el);
    return () => observer.disconnect();
  }, [layoutKey]);

  rowRefs.current = [];

  return (
    <div className="day">
      {built.allDay.length > 0 ? (
        <section className="all-day" aria-label="All day">
          <h2>All day</h2>
          <ul>
            {built.allDay.map((event) => (
              <li key={event.id}>
                <button type="button" className="all-day-open" onClick={() => onOpenEvent(event.id)}>
                  <strong>{event.summary}</strong>
                  {event.location ? <span className="where">{event.location}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {connected && timedCount === 0 && built.allDay.length === 0 ? (
        <p className="empty-day">Nothing scheduled this day.</p>
      ) : null}

      <div className="timeline" ref={timelineRef}>
        {built.rows.map((row, index) => {
          const here = built.spans.filter((span) => index >= span.startIndex && index < span.endIndex);
          return (
            <button
              key={row.hour}
              type="button"
              id={row.isNow ? "now-hour" : undefined}
              ref={(el) => {
                rowRefs.current[index] = el;
              }}
              className={`band rain-${row.rainTier}${row.storm ? " is-storm" : ""}${row.isNow ? " is-now" : ""}`}
              style={{ background: row.band }}
              aria-label={`Add an event at ${row.timeLabel}. ${row.temperatureLabel === "—" ? "No temperature yet" : `${row.temperatureLabel.replace("°", "")} degrees`}, ${row.rainLine}${here.length ? `. ${here.map((span) => span.summary).join(", ")}` : ""}`}
              onClick={() => onAddHour(row.hour)}
            >
              <div className="schedule-space" />
              <div className="weather">
                <p className="wx-time">
                  {row.timeLabel}
                  {row.isNow ? <span className="now-pill">Now</span> : null}
                </p>
                <p className="wx-temp">
                  <span>{row.temperatureLabel}</span>
                  {row.storm ? <LightningIcon /> : <WeatherGlyph kind={row.kind} size={16} />}
                </p>
                <div className="rain-track" aria-hidden="true">
                  <span className="rain-fill" style={{ width: `${row.meter}%` }} />
                </div>
                <p className="wx-rain">
                  <span className="wx-chance">{row.rainChance}</span>
                  {row.rainDetail ? <span className="wx-detail">{row.rainDetail}</span> : null}
                </p>
              </div>
            </button>
          );
        })}
        <div className="event-layer">
          {built.spans.map((span) => (
            <SpanCard key={span.key} span={span} metrics={metrics} onOpen={() => onOpenEvent(span.key)} />
          ))}
        </div>
      </div>

      <button type="button" className="text-button" onClick={() => setShowOvernight((value) => !value)}>
        {showOvernight ? "Hide overnight hours" : "Show early morning and late night"}
      </button>
    </div>
  );
}

export function SpanCard({
  span,
  metrics,
  onOpen,
}: {
  span: EventSpan;
  metrics: { top: number; height: number }[];
  onOpen: () => void;
}) {
  const start = metrics[span.startIndex];
  const end = metrics[span.endIndex - 1];
  if (!start || !end || end.height === 0) return null;
  const lanes = span.laneCount;
  const gap = 4;
  const inset = 5;
  return (
    <button
      type="button"
      className="span-event"
      aria-label={`Open ${span.summary}`}
      onClick={onOpen}
      style={{
        top: start.top + 4,
        height: Math.max(36, end.top + end.height - start.top - 8),
        width: `calc((100% - ${inset * 2}px - ${(lanes - 1) * gap}px) / ${lanes})`,
        left: `calc(${inset}px + ${span.lane} * ((100% - ${inset * 2}px - ${(lanes - 1) * gap}px) / ${lanes} + ${gap}px))`,
      }}
    >
      <span className="event-title">{span.summary}</span>
      <span className="when">{span.timeLabel}</span>
      {span.location ? <span className="where">{span.location}</span> : null}
    </button>
  );
}
