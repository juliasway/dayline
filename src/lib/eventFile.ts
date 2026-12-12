import type { CalendarEvent } from "./types";
import { pad, partsInZone } from "./time";

export interface StoredEvent {
  uid: string;
  summary: string;
  location: string;
  notes: string;
  allDay: boolean;
  start: string;
  end: string;
  timeZone: string;
}

export interface IcsDraft {
  uid: string;
  summary: string;
  location?: string;
  notes?: string;
  allDay: boolean;
  start: Date;
  end: Date;
  timeZone: string;
  stamp?: Date;
}

export const APPLE_EPOCH_SECONDS = 978307200;

export function calshowUrl(startMs: number): string {
  return `calshow:${Math.floor(startMs / 1000 - APPLE_EPOCH_SECONDS)}`;
}

export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function foldLine(line: string): string {
  const limit = 73;
  if (line.length <= limit) return line;
  const parts = [line.slice(0, limit)];
  let index = limit;
  while (index < line.length) {
    const chunk = line.slice(index, index + limit - 1);
    parts.push(` ${chunk}`);
    index += limit - 1;
  }
  return parts.join("\r\n");
}

function formatUtcStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function formatLocal(date: Date, timeZone: string, allDay: boolean): string {
  const parts = partsInZone(date, timeZone);
  const day = `${parts.year}${pad(parts.month)}${pad(parts.day)}`;
  if (allDay) return day;
  return `${day}T${pad(parts.hour)}${pad(parts.minute)}${pad(parts.second)}`;
}

export function buildIcs(draft: IcsDraft): string {
  const start = formatLocal(draft.start, draft.timeZone, draft.allDay);
  const end = formatLocal(draft.end, draft.timeZone, draft.allDay);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Dayline//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${draft.uid}`,
    `DTSTAMP:${formatUtcStamp(draft.stamp ?? new Date())}`,
    draft.allDay ? `DTSTART;VALUE=DATE:${start}` : `DTSTART;TZID=${draft.timeZone}:${start}`,
    draft.allDay ? `DTEND;VALUE=DATE:${end}` : `DTEND;TZID=${draft.timeZone}:${end}`,
    `SUMMARY:${escapeIcsText(draft.summary)}`,
  ];
  if (draft.location?.trim()) lines.push(`LOCATION:${escapeIcsText(draft.location.trim())}`);
  if (draft.notes?.trim()) lines.push(`DESCRIPTION:${escapeIcsText(draft.notes.trim())}`);
  lines.push("END:VEVENT", "END:VCALENDAR");
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}

export function newEventUid(): string {
  const random = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `dayline-${random}@dayline`;
}

export function storedToEvent(item: StoredEvent): CalendarEvent {
  return {
    id: item.uid,
    uid: item.uid,
    summary: item.summary,
    location: item.location,
    notes: item.notes,
    start: new Date(item.start),
    end: new Date(item.end),
    allDay: item.allDay,
    point: false,
    source: "local",
  };
}

export function icsForStored(item: StoredEvent, stamp = new Date()): string {
  return buildIcs({
    uid: item.uid,
    summary: item.summary,
    location: item.location,
    notes: item.notes,
    allDay: item.allDay,
    start: new Date(item.start),
    end: new Date(item.end),
    timeZone: item.timeZone,
    stamp,
  });
}

function normalizeTitle(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function isSameEvent(local: CalendarEvent, remote: CalendarEvent): boolean {
  if (local.uid && remote.uid && local.uid === remote.uid) return true;
  const left = normalizeTitle(local.summary);
  const right = normalizeTitle(remote.summary);
  if (!left || left !== right) return false;
  return Math.abs(local.start.getTime() - remote.start.getTime()) <= 5 * 60 * 1000;
}

export function mergeEvents(synced: CalendarEvent[], local: CalendarEvent[]): CalendarEvent[] {
  const extras = local.filter((item) => !synced.some((remote) => isSameEvent(item, remote)));
  return [...synced, ...extras].sort((a, b) => a.start.getTime() - b.start.getTime() || a.summary.localeCompare(b.summary));
}

export function addStoredEvent(events: StoredEvent[], event: StoredEvent): StoredEvent[] {
  return [...events.filter((item) => item.uid !== event.uid), event];
}

export function deleteStoredEvent(events: StoredEvent[], uid: string): StoredEvent[] {
  return events.filter((item) => item.uid !== uid);
}

export function handoffIcs(ics: string, filename = "dayline-event.ics"): void {
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
