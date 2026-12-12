export interface Civil {
  y: number;
  m: number;
  d: number;
  h: number;
  min: number;
  s: number;
}

export interface ZoneParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function pad(n: number, width = 2): string {
  return String(n).padStart(width, "0");
}

export function partsInZone(date: Date, timeZone: string): ZoneParts {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const bag: Record<string, string> = {};
  for (const part of dtf.formatToParts(date)) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  let hour = Number(bag.hour);
  if (hour === 24) hour = 0;
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour,
    minute: Number(bag.minute),
    second: Number(bag.second),
  };
}

function zoneOffsetMs(date: Date, timeZone: string): number {
  const parts = partsInZone(date, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - date.getTime();
}

export function zonedToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): Date {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const offset1 = zoneOffsetMs(new Date(utcGuess), timeZone);
  let instant = utcGuess - offset1;
  const offset2 = zoneOffsetMs(new Date(instant), timeZone);
  if (offset2 !== offset1) instant = utcGuess - offset2;
  return new Date(instant);
}

export function civilToUtc(c: Civil, timeZone: string): Date {
  return zonedToUtc(c.y, c.m, c.d, c.h, c.min, c.s, timeZone);
}

export function isValidZone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone }).format(0);
    return true;
  } catch {
    return false;
  }
}

export function formatISODate(date: Date, timeZone: string): string {
  const p = partsInZone(date, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function todayISO(timeZone: string): string {
  return formatISODate(new Date(), timeZone);
}

export function parseISODate(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d };
}

export function addISODays(iso: string, days: number): string {
  const { y, m, d } = parseISODate(iso);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function weekdayIndex(iso: string): number {
  const { y, m, d } = parseISODate(iso);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function startOfWeekISO(iso: string): string {
  return addISODays(iso, -weekdayIndex(iso));
}

export function dayStart(iso: string, timeZone: string): Date {
  const { y, m, d } = parseISODate(iso);
  return zonedToUtc(y, m, d, 0, 0, 0, timeZone);
}

export function formatShortDate(iso: string): string {
  const { y, m, d } = parseISODate(iso);
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function formatLongDate(iso: string): string {
  const { y, m, d } = parseISODate(iso);
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function formatMonthDay(iso: string): string {
  const { y, m, d } = parseISODate(iso);
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function formatWeekTitle(startIso: string): string {
  const endIso = addISODays(startIso, 6);
  const a = parseISODate(startIso);
  const b = parseISODate(endIso);
  if (a.y === b.y && a.m === b.m) {
    const month = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(
      new Date(Date.UTC(a.y, a.m - 1, 1)),
    );
    return `${month} ${a.d}–${b.d}`;
  }
  const left = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(a.y, a.m - 1, a.d)));
  const right = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(b.y, b.m - 1, b.d)));
  return `${left} – ${right}`;
}

export function formatWeekdayShort(iso: string): string {
  const { y, m, d } = parseISODate(iso);
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function clockLabel(hour24: number): string {
  const hour = ((hour24 % 24) + 24) % 24;
  const h = hour % 12 === 0 ? 12 : hour % 12;
  const ap = hour < 12 ? "AM" : "PM";
  return `${h} ${ap}`;
}

export function formatTime(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  })
    .format(date)
    .replace(/[\u202f\u00a0]/g, " ")
    .replace(/ (AM|PM)$/, "\u00a0$1");
}

export function formatTimeRange(start: Date, end: Date, timeZone: string, point: boolean): string {
  const left = formatTime(start, timeZone);
  if (point) return left;
  const right = formatTime(end, timeZone);
  const [lTime, lAp] = left.split(/\s+/);
  const [rTime, rAp] = right.split(/\s+/);
  if (lAp && lAp === rAp) return `${lTime}–${rTime}\u00a0${rAp}`;
  return `${left}–${right}`;
}

export function formatUpdated(ms: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  })
    .format(new Date(ms))
    .replace(/[\u202f\u00a0]/g, " ");
}

export function daysBetweenYmd(a: { y: number; m: number; d: number }, b: { y: number; m: number; d: number }): number {
  const ua = Date.UTC(a.y, a.m - 1, a.d);
  const ub = Date.UTC(b.y, b.m - 1, b.d);
  return Math.round((ub - ua) / 86400000);
}

export function addDaysYmd(a: { y: number; m: number; d: number }, days: number): { y: number; m: number; d: number } {
  const dt = new Date(Date.UTC(a.y, a.m - 1, a.d + days));
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

export function addMonthsYmd(y: number, m: number, months: number): { y: number; m: number } {
  const total = y * 12 + (m - 1) + months;
  return { y: Math.floor(total / 12), m: (total % 12) + 1 };
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function weekdayOf(y: number, m: number, d: number): number {
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function compareYmd(a: { y: number; m: number; d: number }, b: { y: number; m: number; d: number }): number {
  if (a.y !== b.y) return a.y - b.y;
  if (a.m !== b.m) return a.m - b.m;
  return a.d - b.d;
}

export function addMinutesCivil(c: Civil, minutes: number): Civil {
  const total = c.h * 60 + c.min + minutes;
  const dayDelta = Math.floor(total / 1440);
  const minOfDay = ((total % 1440) + 1440) % 1440;
  const date = addDaysYmd(c, dayDelta);
  return { y: date.y, m: date.m, d: date.d, h: Math.floor(minOfDay / 60), min: minOfDay % 60, s: c.s };
}

export function civilMinutesBetween(start: Civil, end: Civil): number {
  const days = daysBetweenYmd(start, end);
  return days * 1440 + (end.h * 60 + end.min) - (start.h * 60 + start.min);
}
