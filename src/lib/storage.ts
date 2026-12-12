import type { Forecast, Place } from "./types";
import { DEFAULT_PLACE } from "./types";
import { isValidZone } from "./time";
import { readPlaceChoice, type PlaceMode } from "./location";
import { addStoredEvent, deleteStoredEvent, type StoredEvent } from "./eventFile";

const placeKey = "dayline.place";
const placeModeKey = "dayline.placeMode";
const recentKey = "dayline.recent";
const textKey = "dayline.text";
const forecastKey = "dayline.forecast";
const calendarKey = "dayline.calendar";
const installKey = "dayline.installHint";
const localEventsKey = "dayline.localEvents";

export type TextSize = "small" | "medium" | "large";

const textVersionKey = "dayline.textVersion";

export function resolveTextSize(raw: string | null, version: string | null): TextSize {
  if (version === "2") {
    if (raw === "small" || raw === "medium" || raw === "large") return raw;
    return "medium";
  }
  if (raw === "largest") return "large";
  return "medium";
}

export interface SavedCalendar {
  url: string | null;
  pasted: boolean;
  ics: string;
  name: string;
  sourceLabel: string;
  viaRelay: boolean;
  fetchedAt: number;
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* The phone may be out of space. The app still works for this visit. */
  }
}

function asPlace(value: unknown): Place | null {
  if (!value || typeof value !== "object") return null;
  const place = value as Place;
  if (typeof place.latitude !== "number" || typeof place.longitude !== "number") return null;
  if (!place.name || !place.timezone || !isValidZone(place.timezone)) return null;
  return {
    id: place.id || `${place.latitude.toFixed(4)},${place.longitude.toFixed(4)}`,
    name: place.name,
    region: place.region || "",
    country: place.country || "",
    latitude: place.latitude,
    longitude: place.longitude,
    timezone: place.timezone,
  };
}

export function loadPlace(): Place {
  return loadPlaceChoice().place;
}

export function loadPlaceChoice(): { mode: PlaceMode; place: Place } {
  try {
    const mode = localStorage.getItem(placeModeKey);
    return readPlaceChoice(mode, asPlace(readJson(placeKey)));
  } catch {
    return { mode: "current", place: DEFAULT_PLACE };
  }
}

export function savePinnedPlace(place: Place): void {
  writeJson(placeKey, place);
  try {
    localStorage.setItem(placeModeKey, "pinned");
  } catch {
    /* The forecast still follows this place for this visit. */
  }
  const recent = loadRecent().filter((item) => item.id !== place.id && item.id !== DEFAULT_PLACE.id);
  writeJson(recentKey, [place, ...recent].slice(0, 4));
}

export function saveCurrentPlace(place: Place): void {
  writeJson(placeKey, place);
  try {
    localStorage.setItem(placeModeKey, "current");
  } catch {
    /* Same as a pinned save: this visit still has the place. */
  }
}

export function loadRecent(): Place[] {
  const list = readJson<unknown[]>(recentKey);
  if (!Array.isArray(list)) return [];
  return list.map(asPlace).filter((item): item is Place => item != null);
}

export function loadTextSize(): TextSize {
  try {
    const version = localStorage.getItem(textVersionKey);
    const size = resolveTextSize(localStorage.getItem(textKey), version);
    if (version !== "2") {
      localStorage.setItem(textKey, size);
      localStorage.setItem(textVersionKey, "2");
    }
    return size;
  } catch {
    return "medium";
  }
}

export function saveTextSize(size: TextSize): void {
  try {
    localStorage.setItem(textKey, size);
  } catch {
    /* ignore */
  }
}

export function loadForecast(placeId: string): Forecast | null {
  const saved = readJson<Forecast>(forecastKey);
  if (!saved || saved.placeId !== placeId || !Array.isArray(saved.hours)) return null;
  return saved;
}

export function saveForecast(forecast: Forecast): void {
  writeJson(forecastKey, forecast);
}

export function loadCalendar(): SavedCalendar | null {
  const saved = readJson<SavedCalendar>(calendarKey);
  if (!saved || typeof saved.ics !== "string" || !saved.ics.includes("BEGIN:VCALENDAR")) return null;
  return saved;
}

export function saveCalendar(calendar: SavedCalendar): void {
  writeJson(calendarKey, calendar);
}

export function clearCalendar(): void {
  try {
    localStorage.removeItem(calendarKey);
  } catch {
    /* ignore */
  }
}

function asStoredEvent(value: unknown): StoredEvent | null {
  if (!value || typeof value !== "object") return null;
  const item = value as StoredEvent;
  if (!item.uid || !item.summary || !item.start || !item.end) return null;
  return {
    uid: item.uid,
    summary: item.summary,
    location: item.location || "",
    notes: item.notes || "",
    allDay: Boolean(item.allDay),
    start: item.start,
    end: item.end,
    timeZone: item.timeZone || "America/New_York",
  };
}

export function loadLocalEvents(): StoredEvent[] {
  const saved = readJson<unknown[]>(localEventsKey);
  if (!Array.isArray(saved)) return [];
  return saved.map(asStoredEvent).filter((item): item is StoredEvent => item != null);
}

export function saveLocalEvents(events: StoredEvent[]): void {
  writeJson(localEventsKey, events);
}

export function rememberLocalEvent(event: StoredEvent): StoredEvent[] {
  const next = addStoredEvent(loadLocalEvents(), event);
  saveLocalEvents(next);
  return next;
}

export function forgetLocalEvent(uid: string): StoredEvent[] {
  const next = deleteStoredEvent(loadLocalEvents(), uid);
  saveLocalEvents(next);
  return next;
}

export function loadInstallDismissed(): boolean {
  return localStorage.getItem(installKey) === "1";
}

export function dismissInstallHint(): void {
  try {
    localStorage.setItem(installKey, "1");
  } catch {
    /* ignore */
  }
}
