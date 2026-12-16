import { DEFAULT_PLACE, type Place } from "./types";
import { isValidZone } from "./time";

export type PlaceMode = "current" | "pinned";

export function readPlaceChoice(mode: string | null, saved: Place | null): { mode: PlaceMode; place: Place } {
  if (mode === "pinned" && saved) return { mode: "pinned", place: saved };
  if (mode === "current") return { mode: "current", place: saved ?? DEFAULT_PLACE };
  if (saved && saved.id !== DEFAULT_PLACE.id) return { mode: "pinned", place: saved };
  return { mode: "current", place: saved ?? DEFAULT_PLACE };
}

export function browserTimezone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone && isValidZone(zone)) return zone;
  } catch {
    /* The phone's zone is unknown. */
  }
  return DEFAULT_PLACE.timezone;
}

export function placeFromCoords(
  latitude: number,
  longitude: number,
  name: string,
  region: string,
  country: string,
  timezone: string,
): Place {
  const safeZone = isValidZone(timezone) ? timezone : browserTimezone();
  return {
    id: `${latitude.toFixed(4)},${longitude.toFixed(4)}`,
    name: name.trim() || "Current location",
    region: region.trim(),
    country: country.trim(),
    latitude,
    longitude,
    timezone: safeZone,
  };
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function placeFromBigDataCloud(latitude: number, longitude: number, body: unknown, timezone: string): Place | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  const name = text(record.city) || text(record.locality);
  if (!name) return null;
  return placeFromCoords(latitude, longitude, name, text(record.principalSubdivision), text(record.countryName), timezone);
}

export function placeFromNominatim(latitude: number, longitude: number, body: unknown, timezone: string): Place | null {
  if (!body || typeof body !== "object") return null;
  const address = (body as { address?: Record<string, unknown> }).address;
  if (!address) return null;
  const name =
    text(address.city) ||
    text(address.town) ||
    text(address.village) ||
    text(address.hamlet) ||
    text(address.municipality);
  if (!name) return null;
  return placeFromCoords(latitude, longitude, name, text(address.state), text(address.country), timezone);
}

async function readJson(response: Response): Promise<unknown> {
  if (!response.ok) return null;
  return response.json();
}

export async function reverseGeocode(
  latitude: number,
  longitude: number,
  fetchImpl: typeof fetch = fetch,
): Promise<Place> {
  const timezone = browserTimezone();
  const here = () => placeFromCoords(latitude, longitude, "Current location", "", "", timezone);
  try {
    const url = new URL("https://api.bigdatacloud.net/data/reverse-geocode-client");
    url.searchParams.set("latitude", String(latitude));
    url.searchParams.set("longitude", String(longitude));
    url.searchParams.set("localityLanguage", "en");
    const named = placeFromBigDataCloud(latitude, longitude, await readJson(await fetchImpl(url.toString())), timezone);
    if (named) return named;
  } catch {
    /* Try the other directory. */
  }
  try {
    const url = new URL("https://nominatim.openstreetmap.org/reverse");
    url.searchParams.set("lat", String(latitude));
    url.searchParams.set("lon", String(longitude));
    url.searchParams.set("format", "json");
    const named = placeFromNominatim(
      latitude,
      longitude,
      await readJson(await fetchImpl(url.toString(), { headers: { Accept: "application/json" } })),
      timezone,
    );
    if (named) return named;
  } catch {
    /* A name is optional. The forecast can still use the coordinates. */
  }
  return here();
}

export function requestCoordinates(geo: Geolocation | undefined, timeoutMs = 8000): Promise<{ latitude: number; longitude: number } | null> {
  if (!geo || typeof geo.getCurrentPosition !== "function") return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: { latitude: number; longitude: number } | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs + 250);
    try {
      geo.getCurrentPosition(
        (position) =>
          finish({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          }),
        () => finish(null),
        { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 5 * 60 * 1000 },
      );
    } catch {
      finish(null);
    }
  });
}

/* ---------- Asking for location as rarely as possible ---------- */

export const LOCATION_STALE_MS = 6 * 60 * 60 * 1000;

export type PermissionAnswer = "granted" | "denied" | "prompt" | "unknown";

export interface LaunchLocationState {
  /** "pinned" when she picked a city by hand. */
  mode: PlaceMode;
  /** A real location from the phone was saved earlier. */
  hasSavedFix: boolean;
  /** When that location was saved (ms), if known. */
  savedAt: number | null;
  /** Dayline already asked the phone for its location at some earlier launch or tap. */
  askedBefore: boolean;
  permission: PermissionAnswer;
  now: number;
}

export type LaunchLocationAction = "use-saved" | "ask-first-run" | "quiet-refresh";

/**
 * Decide whether opening the app may call geolocation.
 * - Pinned city: never.
 * - Nothing saved and never asked: ask once (the first run).
 * - Saved location: only refresh quietly when the browser says permission is already granted
 *   (so no prompt can appear) and the saved location is more than 6 hours old.
 * - Anything else: keep the saved location, no request.
 */
export function decideLaunchLocation(state: LaunchLocationState): LaunchLocationAction {
  if (state.mode === "pinned") return "use-saved";
  if (!state.hasSavedFix && !state.askedBefore) return "ask-first-run";
  if (!state.hasSavedFix) return "use-saved";
  if (state.permission !== "granted") return "use-saved";
  const age = state.savedAt == null ? Infinity : state.now - state.savedAt;
  return age > LOCATION_STALE_MS ? "quiet-refresh" : "use-saved";
}

export async function readGeolocationPermission(
  permissions: Pick<Permissions, "query"> | undefined = typeof navigator === "undefined" ? undefined : navigator.permissions,
): Promise<PermissionAnswer> {
  if (!permissions || typeof permissions.query !== "function") return "unknown";
  try {
    const status = await permissions.query({ name: "geolocation" as PermissionName });
    const value = status?.state;
    return value === "granted" || value === "denied" || value === "prompt" ? value : "unknown";
  } catch {
    return "unknown";
  }
}
