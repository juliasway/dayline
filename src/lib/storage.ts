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

export const CALENDAR_META_KEY = "dayline.calendarMeta";
export const CALENDAR_LEGACY_KEY = "dayline.calendar";
export const CALENDAR_ICS_FALLBACK_KEY = "dayline.calendarIcs";
export const CALENDAR_DB_NAME = "dayline";
export const CALENDAR_BLOB_STORE = "blobs";
export const CALENDAR_ICS_KEY = "calendarIcs";

const SMALL_ICS_LIMIT = 150_000;

export interface CalendarMeta {
  url: string | null;
  pasted: boolean;
  name: string;
  sourceLabel: string;
  viaRelay: boolean;
  fetchedAt: number;
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface BlobStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export function calendarMetaOf(calendar: SavedCalendar): CalendarMeta {
  return {
    url: calendar.url,
    pasted: Boolean(calendar.pasted),
    name: calendar.name || "",
    sourceLabel: calendar.sourceLabel || "",
    viaRelay: Boolean(calendar.viaRelay),
    fetchedAt: typeof calendar.fetchedAt === "number" ? calendar.fetchedAt : 0,
  };
}

export function shouldRefreshCalendar(calendar: SavedCalendar | null): boolean {
  return Boolean(calendar?.url) && !calendar?.pasted;
}

function asCalendarMeta(value: unknown): CalendarMeta | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<SavedCalendar>;
  if (item.url != null && typeof item.url !== "string") return null;
  if (!item.url && !item.pasted && !item.name) return null;
  return calendarMetaOf({
    url: item.url ?? null,
    pasted: Boolean(item.pasted),
    ics: "",
    name: item.name || "",
    sourceLabel: item.sourceLabel || "",
    viaRelay: Boolean(item.viaRelay),
    fetchedAt: typeof item.fetchedAt === "number" ? item.fetchedAt : 0,
  });
}

function readMeta(storage: KeyValueStore): CalendarMeta | null {
  try {
    const raw = storage.getItem(CALENDAR_META_KEY);
    if (!raw) return null;
    return asCalendarMeta(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeMeta(storage: KeyValueStore, meta: CalendarMeta): void {
  const payload = JSON.stringify(meta);
  try {
    storage.setItem(CALENDAR_META_KEY, payload);
  } catch {
    try {
      storage.removeItem(CALENDAR_LEGACY_KEY);
    } catch {
      /* The old copy may already be gone. */
    }
    try {
      storage.removeItem(CALENDAR_ICS_FALLBACK_KEY);
    } catch {
      /* ignore */
    }
    storage.setItem(CALENDAR_META_KEY, payload);
  }
}

function readLegacy(storage: KeyValueStore): SavedCalendar | null {
  try {
    const raw = storage.getItem(CALENDAR_LEGACY_KEY);
    if (!raw) return null;
    const parsed = asCalendarMeta(JSON.parse(raw));
    if (!parsed) return null;
    const ics = typeof (JSON.parse(raw) as { ics?: unknown }).ics === "string" ? (JSON.parse(raw) as { ics: string }).ics : "";
    return { ...parsed, ics };
  } catch {
    return null;
  }
}

function rememberSmallIcs(storage: KeyValueStore, ics: string): void {
  if (!ics.includes("BEGIN:VCALENDAR") || ics.length > SMALL_ICS_LIMIT) return;
  try {
    storage.setItem(CALENDAR_ICS_FALLBACK_KEY, ics);
  } catch {
    /* Metadata is already saved. A later refresh can refill a linked calendar. */
  }
}

function idbAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

function openCalendarDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(CALENDAR_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CALENDAR_BLOB_STORE)) db.createObjectStore(CALENDAR_BLOB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const indexedDbBlobs: BlobStore = {
  async get(key) {
    if (!idbAvailable()) return null;
    const db = await openCalendarDb();
    try {
      return await new Promise<string | null>((resolve, reject) => {
        const request = db.transaction(CALENDAR_BLOB_STORE, "readonly").objectStore(CALENDAR_BLOB_STORE).get(key);
        request.onsuccess = () => resolve(typeof request.result === "string" ? request.result : null);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  },
  async set(key, value) {
    if (!idbAvailable()) throw new Error("IndexedDB unavailable");
    const db = await openCalendarDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const request = db.transaction(CALENDAR_BLOB_STORE, "readwrite").objectStore(CALENDAR_BLOB_STORE).put(value, key);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  },
  async delete(key) {
    if (!idbAvailable()) return;
    const db = await openCalendarDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const request = db.transaction(CALENDAR_BLOB_STORE, "readwrite").objectStore(CALENDAR_BLOB_STORE).delete(key);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  },
};

function browserDeps(): { storage: KeyValueStore; blobs: BlobStore } {
  return { storage: localStorage, blobs: indexedDbBlobs };
}

export function loadCalendarFrom(storage: KeyValueStore, blobs?: BlobStore): SavedCalendar | null {
  let meta = readMeta(storage);
  if (!meta) {
    const legacy = readLegacy(storage);
    if (!legacy) return null;
    meta = calendarMetaOf(legacy);
    writeMeta(storage, meta);
    try {
      storage.removeItem(CALENDAR_LEGACY_KEY);
    } catch {
      /* The new metadata is already stored. */
    }
    if (legacy.ics.includes("BEGIN:VCALENDAR")) void blobs?.set(CALENDAR_ICS_KEY, legacy.ics);
    return { ...meta, ics: legacy.ics };
  }
  let ics = "";
  try {
    const small = storage.getItem(CALENDAR_ICS_FALLBACK_KEY);
    if (small?.includes("BEGIN:VCALENDAR")) ics = small;
  } catch {
    ics = "";
  }
  return { ...meta, ics };
}

export function loadCalendar(): SavedCalendar | null {
  try {
    return loadCalendarFrom(localStorage, indexedDbBlobs);
  } catch {
    return null;
  }
}

export async function persistCalendar(
  calendar: SavedCalendar,
  deps: { storage: KeyValueStore; blobs: BlobStore } = browserDeps(),
): Promise<void> {
  writeMeta(deps.storage, calendarMetaOf(calendar));
  if (!calendar.ics.includes("BEGIN:VCALENDAR")) return;
  try {
    await deps.blobs.set(CALENDAR_ICS_KEY, calendar.ics);
    try {
      deps.storage.removeItem(CALENDAR_ICS_FALLBACK_KEY);
      deps.storage.removeItem(CALENDAR_LEGACY_KEY);
    } catch {
      /* The link is already safe in the metadata record. */
    }
  } catch {
    rememberSmallIcs(deps.storage, calendar.ics);
  }
}

export function saveCalendar(calendar: SavedCalendar): void {
  void persistCalendar(calendar);
}

export async function hydrateCalendarIcs(
  deps: { storage: KeyValueStore; blobs: BlobStore } = browserDeps(),
): Promise<string | null> {
  try {
    const stored = await deps.blobs.get(CALENDAR_ICS_KEY);
    if (stored?.includes("BEGIN:VCALENDAR")) return stored;
  } catch {
    /* Fall through to the small local copy. */
  }
  try {
    const small = deps.storage.getItem(CALENDAR_ICS_FALLBACK_KEY);
    if (small?.includes("BEGIN:VCALENDAR")) return small;
  } catch {
    return null;
  }
  return null;
}

export async function clearCalendarStore(deps: { storage: KeyValueStore; blobs: BlobStore } = browserDeps()): Promise<void> {
  try {
    deps.storage.removeItem(CALENDAR_META_KEY);
  } catch {
    /* ignore */
  }
  try {
    deps.storage.removeItem(CALENDAR_LEGACY_KEY);
  } catch {
    /* ignore */
  }
  try {
    deps.storage.removeItem(CALENDAR_ICS_FALLBACK_KEY);
  } catch {
    /* ignore */
  }
  try {
    await deps.blobs.delete(CALENDAR_ICS_KEY);
  } catch {
    /* ignore */
  }
}

export function clearCalendar(): void {
  void clearCalendarStore();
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

/* ---------- Multiple calendars ---------- */

export const CALENDARS_META_KEY = "dayline.calendarsMeta";

export interface SavedCalendarEntry extends SavedCalendar {
  id: string;
}

interface StoredEntryMeta extends CalendarMeta {
  id: string;
}

function blobKeyFor(id: string): string {
  return id === "primary" ? CALENDAR_ICS_KEY : `${CALENDAR_ICS_KEY}:${id}`;
}

function fallbackKeyFor(id: string): string {
  return id === "primary" ? CALENDAR_ICS_FALLBACK_KEY : `${CALENDAR_ICS_FALLBACK_KEY}.${id}`;
}

export function newCalendarId(): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(16).slice(2, 10);
  return `cal-${Date.now().toString(36)}-${random}`;
}

function readEntriesMeta(storage: KeyValueStore): StoredEntryMeta[] | null {
  try {
    const raw = storage.getItem(CALENDARS_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    const out: StoredEntryMeta[] = [];
    for (const item of parsed) {
      const meta = asCalendarMeta(item);
      const id = item && typeof item === "object" && typeof (item as { id?: unknown }).id === "string" ? (item as { id: string }).id : "";
      if (meta && id) out.push({ ...meta, id });
    }
    return out;
  } catch {
    return null;
  }
}

function smallIcs(storage: KeyValueStore, id: string): string {
  try {
    const small = storage.getItem(fallbackKeyFor(id));
    if (small?.includes("BEGIN:VCALENDAR")) return small;
  } catch {
    /* ignore */
  }
  return "";
}

/**
 * Every saved calendar. A calendar saved by the older one-calendar version is carried over
 * unchanged as the first entry (id "primary"), so nothing Julia already connected is lost.
 */
export function loadCalendarsFrom(storage: KeyValueStore, blobs?: BlobStore): SavedCalendarEntry[] {
  const list = readEntriesMeta(storage);
  if (list) {
    return list.map((meta) => ({ ...meta, ics: smallIcs(storage, meta.id) }));
  }
  const single = loadCalendarFrom(storage, blobs);
  if (!single) return [];
  return [{ ...single, id: "primary" }];
}

export function loadCalendars(): SavedCalendarEntry[] {
  try {
    return loadCalendarsFrom(localStorage, indexedDbBlobs);
  } catch {
    return [];
  }
}

function writeEntriesMeta(storage: KeyValueStore, entries: SavedCalendarEntry[]): void {
  const payload = JSON.stringify(
    entries.map((entry) => ({ id: entry.id, ...calendarMetaOf(entry) })),
  );
  storage.setItem(CALENDARS_META_KEY, payload);
}

export async function persistCalendars(
  entries: SavedCalendarEntry[],
  deps: { storage: KeyValueStore; blobs: BlobStore } = browserDeps(),
): Promise<void> {
  writeEntriesMeta(deps.storage, entries);
  // Keep the old single-calendar record pointing at the first calendar, for safety.
  if (entries[0]) {
    try {
      writeMeta(deps.storage, calendarMetaOf(entries[0]));
    } catch {
      /* The list is already saved. */
    }
  }
  for (const entry of entries) {
    if (!entry.ics.includes("BEGIN:VCALENDAR")) continue;
    try {
      await deps.blobs.set(blobKeyFor(entry.id), entry.ics);
      try {
        deps.storage.removeItem(fallbackKeyFor(entry.id));
      } catch {
        /* ignore */
      }
    } catch {
      if (entry.ics.length <= SMALL_ICS_LIMIT) {
        try {
          deps.storage.setItem(fallbackKeyFor(entry.id), entry.ics);
        } catch {
          /* A linked calendar can be fetched again later. */
        }
      }
    }
  }
}

export function saveCalendars(entries: SavedCalendarEntry[]): void {
  void persistCalendars(entries);
}

export async function hydrateCalendarsIcs(
  entries: SavedCalendarEntry[],
  deps: { storage: KeyValueStore; blobs: BlobStore } = browserDeps(),
): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (const entry of entries) {
    if (entry.ics.includes("BEGIN:VCALENDAR")) {
      found.set(entry.id, entry.ics);
      continue;
    }
    try {
      const stored = await deps.blobs.get(blobKeyFor(entry.id));
      if (stored?.includes("BEGIN:VCALENDAR")) {
        found.set(entry.id, stored);
        continue;
      }
    } catch {
      /* Fall through to the small local copy. */
    }
    const small = smallIcs(deps.storage, entry.id);
    if (small) found.set(entry.id, small);
  }
  return found;
}

export async function deleteCalendarData(
  id: string,
  deps: { storage: KeyValueStore; blobs: BlobStore } = browserDeps(),
): Promise<void> {
  try {
    deps.storage.removeItem(fallbackKeyFor(id));
  } catch {
    /* ignore */
  }
  try {
    await deps.blobs.delete(blobKeyFor(id));
  } catch {
    /* ignore */
  }
}

export async function clearAllCalendars(
  ids: string[],
  deps: { storage: KeyValueStore; blobs: BlobStore } = browserDeps(),
): Promise<void> {
  try {
    deps.storage.setItem(CALENDARS_META_KEY, "[]");
  } catch {
    /* ignore */
  }
  await clearCalendarStore(deps);
  for (const id of ids) await deleteCalendarData(id, deps);
}

/* ---------- Saved phone location ---------- */

const locationFixKey = "dayline.locationFix";
const locationAskedKey = "dayline.locationAsked";

export interface SavedFix {
  place: Place;
  savedAt: number;
}

/** The last good location from the phone, with the time it was saved. */
export function loadLocationFix(): SavedFix | null {
  const raw = readJson<{ place?: unknown; savedAt?: unknown }>(locationFixKey);
  if (raw && typeof raw.savedAt === "number") {
    const place = asPlace(raw.place);
    if (place) return { place, savedAt: raw.savedAt };
  }
  // Older versions kept the phone's location only as the current place, without a time.
  try {
    if (localStorage.getItem(placeModeKey) === "pinned") return null;
    const legacy = asPlace(readJson(placeKey));
    if (legacy && legacy.id !== DEFAULT_PLACE.id) return { place: legacy, savedAt: 0 };
  } catch {
    /* ignore */
  }
  return null;
}

export function saveLocationFix(place: Place, savedAt = Date.now()): void {
  writeJson(locationFixKey, { place, savedAt });
  markLocationAsked();
}

export function locationAskedBefore(): boolean {
  try {
    if (localStorage.getItem(locationAskedKey) === "1") return true;
    // Anyone who used an older version has already been asked at least once.
    return localStorage.getItem(placeModeKey) != null || localStorage.getItem(placeKey) != null;
  } catch {
    return false;
  }
}

export function markLocationAsked(): void {
  try {
    localStorage.setItem(locationAskedKey, "1");
  } catch {
    /* ignore */
  }
}
