import { useEffect, useId, useState } from "react";
import type { CalendarEvent } from "../lib/types";
import { calshowUrl } from "../lib/eventFile";
import { formatISODate, formatLongDate, formatTimeRange, pad } from "../lib/time";

export interface EventDraft {
  summary: string;
  date: string;
  allDay: boolean;
  startTime: string;
  endTime: string;
  location: string;
  notes: string;
}

export function draftForHour(iso: string, hour: number | null, now: Date, zone: string): EventDraft {
  const startHour = hour ?? (formatISODate(now, zone) === iso ? Number(new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "2-digit", hourCycle: "h23" }).format(now).replace("24", "0")) : 9);
  const endHour = Math.min(startHour + 1, 23);
  const endMinute = startHour === 23 ? 59 : 0;
  return {
    summary: "",
    date: iso,
    allDay: false,
    startTime: `${pad(startHour)}:00`,
    endTime: `${pad(endHour)}:${pad(endMinute)}`,
    location: "",
    notes: "",
  };
}

export function AddEventSheet({
  draft,
  onClose,
  onSubmit,
}: {
  draft: EventDraft;
  onClose: () => void;
  onSubmit: (draft: EventDraft) => string | null;
}) {
  const titleId = useId();
  const [form, setForm] = useState(draft);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function change<K extends keyof EventDraft>(key: K, value: EventDraft[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(event) => event.stopPropagation()}>
        <div className="sheet-bar">
          <h2 id={titleId}>Add event</h2>
          <button type="button" className="text-button" onClick={onClose}>
            Close
          </button>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const message = onSubmit({ ...form, summary: form.summary.trim() });
            setError(message);
          }}
        >
          <label className="field">
            <span>Title</span>
            <input value={form.summary} onChange={(event) => change("summary", event.target.value)} required placeholder="What is happening?" />
          </label>
          <label className="field">
            <span>Date</span>
            <input type="date" value={form.date} onChange={(event) => change("date", event.target.value)} required />
          </label>
          <label className="check">
            <input type="checkbox" checked={form.allDay} onChange={(event) => change("allDay", event.target.checked)} />
            <span>All day</span>
          </label>
          {form.allDay ? null : (
            <div className="time-pair">
              <label className="field">
                <span>Start</span>
                <input type="time" value={form.startTime} onChange={(event) => change("startTime", event.target.value)} required />
              </label>
              <label className="field">
                <span>End</span>
                <input type="time" value={form.endTime} onChange={(event) => change("endTime", event.target.value)} required />
              </label>
            </div>
          )}
          <label className="field">
            <span>Location</span>
            <input value={form.location} onChange={(event) => change("location", event.target.value)} placeholder="Optional" />
          </label>
          <label className="field">
            <span>Notes</span>
            <textarea value={form.notes} onChange={(event) => change("notes", event.target.value)} rows={3} placeholder="Optional" />
          </label>
          {error ? <p className="form-error">{error}</p> : null}
          <button type="submit" className="btn">
            Add to Apple Calendar
          </button>
        </form>
      </div>
    </div>
  );
}

export function EventDetailSheet({
  event,
  zone,
  onClose,
  onDownload,
  onRemove,
}: {
  event: CalendarEvent;
  zone: string;
  onClose: () => void;
  onDownload: () => void;
  onRemove: () => void;
}) {
  const titleId = useId();
  const date = formatISODate(event.start, zone);
  const when = event.allDay
    ? `${formatLongDate(date)} · All day`
    : `${formatLongDate(date)} · ${formatTimeRange(event.start, event.end, zone, event.point)}`;
  const local = event.source === "local";

  useEffect(() => {
    const onKey = (eventKey: KeyboardEvent) => {
      if (eventKey.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(click) => click.stopPropagation()}>
        <div className="sheet-bar">
          <h2 id={titleId}>{event.summary}</h2>
          <button type="button" className="text-button" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="detail-line">{when}</p>
        {event.location ? (
          <a className="detail-line map-link" href={`https://maps.apple.com/?q=${encodeURIComponent(event.location)}`}>
            {event.location}
          </a>
        ) : null}
        {event.notes ? <p className="detail-notes">{event.notes}</p> : null}
        <a className="btn" href={calshowUrl(event.start.getTime())}>
          Open in Apple Calendar
        </a>
        {local ? null : <p className="sheet-status">Edit or delete in Apple Calendar.</p>}
        {local ? (
          <>
            <button type="button" className="btn secondary" onClick={onDownload}>
              Download .ics again
            </button>
            <button type="button" className="btn danger" onClick={onRemove}>
              Remove from Dayline
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
