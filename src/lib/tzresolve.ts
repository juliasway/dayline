import { type Civil, civilToUtc, daysInMonth, isValidZone, partsInZone, weekdayOf } from "./time";

/**
 * How a DATE-TIME value in an .ics file should be read.
 * - utc: ends with Z, or names UTC/GMT.
 * - floating: no zone at all; the clock time is the viewer's local clock time.
 * - zone: an IANA zone the browser understands.
 * - custom: a TZID defined only by a VTIMEZONE block in the file.
 */
export type ZoneRef =
  | { kind: "utc" }
  | { kind: "floating" }
  | { kind: "zone"; zone: string }
  | { kind: "custom"; id: string };

export const UTC_REF: ZoneRef = { kind: "utc" };
export const FLOATING_REF: ZoneRef = { kind: "floating" };

interface Observance {
  start: Civil;
  offsetFrom: number;
  offsetTo: number;
  rrule: string | null;
  rdates: Civil[];
}

export interface CustomZone {
  id: string;
  observances: Observance[];
}

export type CustomZones = Map<string, CustomZone>;

const WINDOWS_ZONES: Record<string, string> = {
  "eastern standard time": "America/New_York",
  "us eastern standard time": "America/Indianapolis",
  "central standard time": "America/Chicago",
  "canada central standard time": "America/Regina",
  "mountain standard time": "America/Denver",
  "us mountain standard time": "America/Phoenix",
  "pacific standard time": "America/Los_Angeles",
  "alaskan standard time": "America/Anchorage",
  "hawaiian standard time": "Pacific/Honolulu",
  "atlantic standard time": "America/Halifax",
  "gmt standard time": "Europe/London",
  "greenwich standard time": "Atlantic/Reykjavik",
  "utc": "UTC",
  "coordinated universal time": "UTC",
  est: "America/New_York",
  edt: "America/New_York",
  eastern: "America/New_York",
  cst: "America/Chicago",
  cdt: "America/Chicago",
  mst: "America/Denver",
  mdt: "America/Denver",
  pst: "America/Los_Angeles",
  pdt: "America/Los_Angeles",
};

const UTC_NAMES = new Set(["utc", "gmt", "z", "etc/utc", "etc/gmt", "utc0", "gmt0", "zulu"]);

function unquote(value: string): string {
  const v = value.trim();
  return v.startsWith('"') && v.endsWith('"') ? v.slice(1, -1) : v;
}

function ianaFromPath(id: string): string | null {
  // e.g. /freeassociation.sourceforge.net/America/New_York or /mozilla.org/20050126_1/Europe/Paris
  const parts = id.split("/").filter(Boolean);
  for (let i = 1; i < parts.length - 1; i += 1) {
    const candidate = `${parts[i]}/${parts.slice(i + 1).join("/")}`;
    if (isValidZone(candidate)) return candidate;
  }
  const last = parts[parts.length - 1];
  if (last && isValidZone(last)) return last;
  return null;
}

/** Resolve a TZID to something we can convert with. */
export function resolveTzid(rawTzid: string, custom: CustomZones): ZoneRef {
  const id = unquote(rawTzid);
  if (!id) return FLOATING_REF;
  const lower = id.toLowerCase();
  if (UTC_NAMES.has(lower)) return UTC_REF;
  if (WINDOWS_ZONES[lower] && isValidZone(WINDOWS_ZONES[lower])) return { kind: "zone", zone: WINDOWS_ZONES[lower] };
  if (isValidZone(id)) return { kind: "zone", zone: id };
  if (custom.get(id)?.observances.length) return { kind: "custom", id };
  if (id.includes("/")) {
    const fromPath = ianaFromPath(id);
    if (fromPath) return { kind: "zone", zone: fromPath };
  }
  // A named zone we cannot identify: treat the clock time as local rather than as UTC.
  return FLOATING_REF;
}

function parseOffset(value: string): number | null {
  const m = /^([+-])(\d{2})(\d{2})(\d{2})?$/.exec(value.trim());
  if (!m) return null;
  const seconds = Number(m[2]) * 3600 + Number(m[3]) * 60 + Number(m[4] || 0);
  return (m[1] === "-" ? -1 : 1) * seconds * 1000;
}

function parseCivil(value: string): Civil | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?Z?)?$/.exec(value.trim());
  if (!m) return null;
  return {
    y: Number(m[1]),
    m: Number(m[2]),
    d: Number(m[3]),
    h: m[4] ? Number(m[4]) : 0,
    min: m[5] ? Number(m[5]) : 0,
    s: m[6] ? Number(m[6]) : 0,
  };
}

function splitLine(line: string): { name: string; value: string } | null {
  const idx = line.indexOf(":");
  if (idx <= 0) return null;
  return { name: line.slice(0, idx).split(";")[0].trim().toUpperCase(), value: line.slice(idx + 1) };
}

function unfold(text: string): string {
  return text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n[ \t]/g, "");
}

/** Read every VTIMEZONE block so custom TZID names can be converted. */
export function parseCustomZones(ics: string): CustomZones {
  const zones: CustomZones = new Map();
  if (!/BEGIN:VTIMEZONE/i.test(ics)) return zones;
  const lines = unfold(ics).split("\n");
  let zone: CustomZone | null = null;
  let obs: Observance | null = null;
  for (const raw of lines) {
    const line = raw.trim();
    const upper = line.toUpperCase();
    if (upper === "BEGIN:VTIMEZONE") {
      zone = { id: "", observances: [] };
      continue;
    }
    if (!zone) continue;
    if (upper === "END:VTIMEZONE") {
      if (zone.id) zones.set(zone.id, zone);
      zone = null;
      continue;
    }
    if (upper === "BEGIN:STANDARD" || upper === "BEGIN:DAYLIGHT") {
      obs = { start: { y: 1970, m: 1, d: 1, h: 0, min: 0, s: 0 }, offsetFrom: 0, offsetTo: 0, rrule: null, rdates: [] };
      continue;
    }
    if (upper === "END:STANDARD" || upper === "END:DAYLIGHT") {
      if (obs) zone.observances.push(obs);
      obs = null;
      continue;
    }
    const prop = splitLine(line);
    if (!prop) continue;
    if (!obs) {
      if (prop.name === "TZID") zone.id = unquote(prop.value);
      continue;
    }
    if (prop.name === "DTSTART") obs.start = parseCivil(prop.value) ?? obs.start;
    else if (prop.name === "TZOFFSETFROM") obs.offsetFrom = parseOffset(prop.value) ?? obs.offsetFrom;
    else if (prop.name === "TZOFFSETTO") obs.offsetTo = parseOffset(prop.value) ?? obs.offsetTo;
    else if (prop.name === "RRULE") obs.rrule = prop.value.trim();
    else if (prop.name === "RDATE") {
      for (const piece of prop.value.split(",")) {
        const c = parseCivil(piece);
        if (c) obs.rdates.push(c);
      }
    }
  }
  return zones;
}

const WEEKDAY: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

function nthWeekdayOfMonth(y: number, m: number, weekday: number, n: number): number | null {
  const dim = daysInMonth(y, m);
  if (n > 0) {
    const first = weekdayOf(y, m, 1);
    const day = 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
    return day <= dim ? day : null;
  }
  const last = weekdayOf(y, m, dim);
  const day = dim - ((last - weekday + 7) % 7) + (n + 1) * 7;
  return day >= 1 ? day : null;
}

function civilKey(c: Civil): number {
  return Date.UTC(c.y, c.m - 1, c.d, c.h, c.min, c.s);
}

/** Local-time onsets of one observance in the years around `year`. */
function onsetsAround(obs: Observance, year: number): Civil[] {
  const out: Civil[] = [];
  if (civilKey(obs.start) <= Date.UTC(year + 1, 11, 31)) out.push(obs.start);
  for (const r of obs.rdates) out.push(r);
  if (!obs.rrule) return out;
  const bag: Record<string, string> = {};
  for (const part of obs.rrule.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0) bag[part.slice(0, eq).trim().toUpperCase()] = part.slice(eq + 1).trim();
  }
  if ((bag.FREQ || "").toUpperCase() !== "YEARLY") return out;
  const interval = Math.max(1, Number(bag.INTERVAL || 1) || 1);
  const months = bag.BYMONTH
    ? bag.BYMONTH.split(",").map(Number).filter((n) => n >= 1 && n <= 12)
    : [obs.start.m];
  const byDay = bag.BYDAY ? bag.BYDAY.split(",") : [];
  const until = bag.UNTIL ? parseCivil(bag.UNTIL) : null;
  for (let y = obs.start.y; y <= year + 1; y += interval) {
    if (y < year - 1 && y + interval <= year - 1) continue;
    for (const m of months) {
      const days: number[] = [];
      if (byDay.length) {
        for (const token of byDay) {
          const mm = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/i.exec(token.trim());
          if (!mm) continue;
          const wd = WEEKDAY[mm[2].toUpperCase()];
          if (mm[1]) {
            const d = nthWeekdayOfMonth(y, m, wd, Number(mm[1]));
            if (d) days.push(d);
          } else {
            for (let d = 1; d <= daysInMonth(y, m); d += 1) if (weekdayOf(y, m, d) === wd) days.push(d);
          }
        }
      } else if (bag.BYMONTHDAY) {
        for (const md of bag.BYMONTHDAY.split(",").map(Number)) {
          const dim = daysInMonth(y, m);
          const d = md > 0 ? md : dim + md + 1;
          if (d >= 1 && d <= dim) days.push(d);
        }
      } else {
        days.push(Math.min(obs.start.d, daysInMonth(y, m)));
      }
      for (const d of days) {
        const c = { y, m, d, h: obs.start.h, min: obs.start.min, s: obs.start.s };
        if (civilKey(c) < civilKey(obs.start)) continue;
        if (until && civilKey(c) > civilKey(until) + 86400000) continue;
        out.push(c);
      }
    }
  }
  return out;
}

/** Offset (ms east of UTC) in effect at a UTC instant for a custom VTIMEZONE. */
function customOffsetAtInstant(zone: CustomZone, instantMs: number): number {
  const year = new Date(instantMs).getUTCFullYear();
  let best: { at: number; offset: number } | null = null;
  let earliest: { at: number; offsetFrom: number } | null = null;
  for (const obs of zone.observances) {
    for (const onset of onsetsAround(obs, year)) {
      // Onset is written in local wall time using the offset in effect before the change.
      const at = civilKey(onset) - obs.offsetFrom;
      if (!earliest || at < earliest.at) earliest = { at, offsetFrom: obs.offsetFrom };
      if (at <= instantMs && (!best || at > best.at)) best = { at, offset: obs.offsetTo };
    }
  }
  if (best) return best.offset;
  if (earliest) return earliest.offsetFrom;
  return 0;
}

function customLocalToUtc(zone: CustomZone, c: Civil): Date {
  const wall = civilKey(c);
  const offsets = new Set<number>();
  for (const obs of zone.observances) {
    offsets.add(obs.offsetFrom);
    offsets.add(obs.offsetTo);
  }
  for (const offset of offsets) {
    const candidate = wall - offset;
    if (customOffsetAtInstant(zone, candidate) === offset) return new Date(candidate);
  }
  const first = [...offsets][0] ?? 0;
  return new Date(wall - first);
}

/** Convert a wall-clock time in the given zone reference to an instant. */
export function zonedCivilToUtc(c: Civil, ref: ZoneRef, defaultZone: string, custom: CustomZones): Date {
  switch (ref.kind) {
    case "utc":
      return civilToUtc(c, "UTC");
    case "floating":
      return civilToUtc(c, defaultZone);
    case "zone":
      return civilToUtc(c, ref.zone);
    case "custom": {
      const zone = custom.get(ref.id);
      return zone ? customLocalToUtc(zone, c) : civilToUtc(c, defaultZone);
    }
  }
}

/** Wall-clock parts of an instant in the given zone reference. */
export function civilInRef(instant: Date, ref: ZoneRef, defaultZone: string, custom: CustomZones): Civil {
  let shifted = instant;
  let zone = defaultZone;
  if (ref.kind === "utc") zone = "UTC";
  else if (ref.kind === "zone") zone = ref.zone;
  else if (ref.kind === "custom") {
    const cz = custom.get(ref.id);
    if (cz) {
      shifted = new Date(instant.getTime() + customOffsetAtInstant(cz, instant.getTime()));
      zone = "UTC";
    }
  }
  const p = partsInZone(shifted, zone);
  return { y: p.year, m: p.month, d: p.day, h: p.hour, min: p.minute, s: p.second };
}

