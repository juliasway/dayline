import type { CalendarEvent } from "./types";
import {
  addDaysYmd,
  addMinutesCivil,
  addMonthsYmd,
  type Civil,
  civilMinutesBetween,
  civilToUtc,
  compareYmd,
  daysBetweenYmd,
  daysInMonth,

  weekdayOf,
} from "./time";
import {
  type CustomZones,
  FLOATING_REF,
  UTC_REF,
  type ZoneRef,
  civilInRef,
  parseCustomZones,
  resolveTzid,
  zonedCivilToUtc,
} from "./tzresolve";

interface RawWhen {
  civil: Civil;
  dateOnly: boolean;
  ref: ZoneRef;
}

interface ByDay {
  ord: number | null;
  weekday: number;
}

interface Rule {
  freq: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
  interval: number;
  count?: number;
  until?: RawWhen;
  byDay: ByDay[];
  byMonthDay: number[];
  byMonth: number[];
  bySetPos: number[];
  wkst: number;
}

interface Exdates {
  instants: RawWhen[];
  dates: Set<string>;
}

interface RawEvent {
  uid: string;
  summary: string;
  location: string;
  description: string;
  allDay: boolean;
  point: boolean;
  start: Civil;
  ref: ZoneRef;
  endCivil: Civil | null;
  endRef: ZoneRef | null;
  rule: Rule | null;
  exdates: Exdates;
  recurrence: RawWhen | null;
  cancelled: boolean;
  durationMinutes: number;
}

const WEEKDAYS: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

export function unfoldIcs(text: string): string {
  return text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n[ \t]/g, "");
}

function unescapeText(value: string): string {
  return value
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

function splitProperty(line: string): { name: string; params: Record<string, string>; value: string } | null {
  const idx = line.indexOf(":");
  if (idx <= 0) return null;
  const left = line.slice(0, idx);
  const value = line.slice(idx + 1);
  const [rawName, ...paramParts] = left.split(";");
  const params: Record<string, string> = {};
  for (const part of paramParts) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    let v = part.slice(eq + 1).trim();
    if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
    params[part.slice(0, eq).trim().toUpperCase()] = v;
  }
  return { name: rawName.trim().toUpperCase(), params, value };
}

function parseCivilValue(value: string): { civil: Civil; dateOnly: boolean; utc: boolean } | null {
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (dateOnly) {
    return {
      civil: {
        y: Number(dateOnly[1]),
        m: Number(dateOnly[2]),
        d: Number(dateOnly[3]),
        h: 0,
        min: 0,
        s: 0,
      },
      dateOnly: true,
      utc: false,
    };
  }
  const timed = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/.exec(value);
  if (!timed) return null;
  return {
    civil: {
      y: Number(timed[1]),
      m: Number(timed[2]),
      d: Number(timed[3]),
      h: Number(timed[4]),
      min: Number(timed[5]),
      s: timed[6] ? Number(timed[6]) : 0,
    },
    dateOnly: false,
    utc: timed[7] === "Z",
  };
}

function parseDurationMinutes(value: string): number | null {
  const match = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(value.trim());
  if (!match) return null;
  const sign = match[1] === "-" ? -1 : 1;
  const days = Number(match[2] || 0) * 7 + Number(match[3] || 0);
  const minutes = Number(match[4] || 0) * 60 + Number(match[5] || 0) + Number(match[6] || 0) / 60;
  return sign * (days * 1440 + minutes);
}

function parseByDay(value: string): ByDay[] {
  const out: ByDay[] = [];
  for (const token of value.split(",")) {
    const match = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/i.exec(token.trim());
    if (!match) continue;
    out.push({
      ord: match[1] ? Number(match[1]) : null,
      weekday: WEEKDAYS[match[2].toUpperCase()],
    });
  }
  return out;
}

function parseRule(value: string, ref: ZoneRef, custom: CustomZones): Rule | null {
  const parts = value.split(";").map((part) => part.trim()).filter(Boolean);
  const bag: Record<string, string> = {};
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    bag[part.slice(0, eq).trim().toUpperCase()] = part.slice(eq + 1).trim();
  }
  const freq = bag.FREQ?.toUpperCase();
  if (freq !== "DAILY" && freq !== "WEEKLY" && freq !== "MONTHLY" && freq !== "YEARLY") return null;
  const interval = Math.min(500, Math.max(1, Number(bag.INTERVAL || 1) || 1));
  let until: RawWhen | undefined;
  if (bag.UNTIL) {
    const parsed = parseCivilValue(bag.UNTIL);
    if (parsed) {
      if (parsed.dateOnly) {
        parsed.civil.h = 23;
        parsed.civil.min = 59;
        parsed.civil.s = 59;
      }
      // UNTIL is UTC when DTSTART is UTC; otherwise it is in DTSTART's zone (or floating).
      const untilRef: ZoneRef = parsed.utc || ref.kind === "utc" ? UTC_REF : ref;
      until = { civil: parsed.civil, dateOnly: parsed.dateOnly, ref: untilRef };
    }
  }
  void custom;
  const count = bag.COUNT ? Math.min(5000, Math.max(1, Number(bag.COUNT) || 1)) : undefined;
  const wkst = bag.WKST && WEEKDAYS[bag.WKST.toUpperCase()] != null ? WEEKDAYS[bag.WKST.toUpperCase()] : 1;
  return {
    freq,
    interval,
    count,
    until,
    byDay: bag.BYDAY ? parseByDay(bag.BYDAY) : [],
    byMonthDay: bag.BYMONTHDAY
      ? bag.BYMONTHDAY.split(",").map((n) => Number(n)).filter((n) => Number.isFinite(n) && n !== 0)
      : [],
    byMonth: bag.BYMONTH
      ? bag.BYMONTH.split(",").map((n) => Number(n)).filter((n) => n >= 1 && n <= 12)
      : [],
    bySetPos: bag.BYSETPOS
      ? bag.BYSETPOS.split(",").map((n) => Number(n)).filter((n) => Number.isFinite(n) && n !== 0)
      : [],
    wkst,
  };
}

function minuteKey(date: Date): string {
  return new Date(Math.round(date.getTime() / 60000) * 60000).toISOString();
}

function dateKeyOf(civil: Civil): string {
  return `${civil.y}-${String(civil.m).padStart(2, "0")}-${String(civil.d).padStart(2, "0")}`;
}

function emptyExdates(): Exdates {
  return { instants: [], dates: new Set() };
}

function refFor(
  params: Record<string, string>,
  valueUtc: boolean,
  fallback: ZoneRef,
  custom: CustomZones,
): ZoneRef {
  if (valueUtc) return UTC_REF;
  const tzid = params.TZID;
  if (tzid) return resolveTzid(tzid, custom);
  return fallback;
}

function parseVevent(lines: string[], custom: CustomZones): RawEvent | null {
  const props = lines.map(splitProperty).filter((item): item is NonNullable<typeof item> => item != null);
  const first = (name: string) => props.find((prop) => prop.name === name);
  const startProp = first("DTSTART");
  if (!startProp) return null;
  const startParsed = parseCivilValue(startProp.value.trim());
  if (!startParsed) return null;

  const summary = unescapeText(first("SUMMARY")?.value ?? "") || "(No title)";
  const location = unescapeText(first("LOCATION")?.value ?? "").replace(/\s+/g, " ");
  const description = unescapeText(first("DESCRIPTION")?.value ?? "").trim();
  const status = (first("STATUS")?.value ?? "").trim().toUpperCase();
  const uid = (first("UID")?.value ?? `${summary}-${startProp.value}`).trim();
  const allDay = startParsed.dateOnly || startProp.params.VALUE?.toUpperCase() === "DATE";
  const ref: ZoneRef = allDay ? FLOATING_REF : refFor(startProp.params, startParsed.utc, FLOATING_REF, custom);

  let endCivil: Civil | null = null;
  let endRef: ZoneRef | null = null;

  let durationMinutes = allDay ? 1440 : 0;
  const endProp = first("DTEND");
  const durationProp = first("DURATION");
  if (endProp) {
    const endParsed = parseCivilValue(endProp.value.trim());
    if (endParsed) {
      if (!allDay && !endParsed.dateOnly) {
        endCivil = endParsed.civil;
        endRef = refFor(endProp.params, endParsed.utc, ref, custom);
      }
      durationMinutes = allDay
        ? Math.max(1440, daysBetweenYmd(startParsed.civil, endParsed.civil) * 1440)
        : civilMinutesBetween(startParsed.civil, endParsed.civil);
      if (allDay && daysBetweenYmd(startParsed.civil, endParsed.civil) <= 0) durationMinutes = 1440;
    }
  } else if (durationProp) {
    const minutes = parseDurationMinutes(durationProp.value);
    if (minutes != null && minutes > 0) durationMinutes = minutes;
  }

  if (!allDay && durationMinutes < 0) return null;
  const point = !allDay && durationMinutes <= 0;
  if (point) durationMinutes = 0;

  const ruleProp = first("RRULE");
  const rule = ruleProp ? parseRule(ruleProp.value, ref, custom) : null;

  const exdates = emptyExdates();
  for (const prop of props) {
    if (prop.name !== "EXDATE") continue;
    const exRef = refFor(prop.params, false, ref, custom);
    for (const piece of prop.value.split(",")) {
      const parsed = parseCivilValue(piece.trim());
      if (!parsed) continue;
      if (parsed.dateOnly) exdates.dates.add(dateKeyOf(parsed.civil));
      else exdates.instants.push({ civil: parsed.civil, dateOnly: false, ref: parsed.utc ? UTC_REF : exRef });
    }
  }

  let recurrence: RawWhen | null = null;
  const recProp = first("RECURRENCE-ID");
  if (recProp) {
    const parsed = parseCivilValue(recProp.value.trim());
    if (parsed) {
      const recRef = refFor(recProp.params, parsed.utc, ref, custom);
      recurrence = {
        civil: parsed.civil,
        dateOnly: parsed.dateOnly || allDay,
        ref: recRef,
      };
    }
  }

  return {
    uid,
    summary,
    location,
    description,
    allDay,
    point,
    start: startParsed.civil,
    ref,
    endCivil,
    endRef,
    rule,
    exdates,
    recurrence,
    cancelled: status === "CANCELLED",
    durationMinutes,
  };
}

function parseCalendar(ics: string, custom: CustomZones): { name: string; events: RawEvent[] } {
  const unfolded = unfoldIcs(ics);
  const lines = unfolded.split("\n");
  const stack: { name: string; lines: string[] }[] = [{ name: "ROOT", lines: [] }];
  const events: RawEvent[] = [];
  let name = "";

  for (const line of lines) {
    if (!line) continue;
    if (line.startsWith("BEGIN:")) {
      stack.push({ name: line.slice(6).trim().toUpperCase(), lines: [] });
      continue;
    }
    if (line.startsWith("END:")) {
      const frame = stack.pop();
      if (!frame) continue;
      if (frame.name === "VEVENT") {
        const event = parseVevent(frame.lines, custom);
        if (event) events.push(event);
      }
      if (frame.name === "VCALENDAR") {
        for (const propLine of frame.lines) {
          const prop = splitProperty(propLine);
          if (prop?.name === "X-WR-CALNAME") name = unescapeText(prop.value);
        }
      }
      continue;
    }
    stack[stack.length - 1]?.lines.push(line);
  }

  return { name, events };
}

function startOfWeek(y: number, m: number, d: number, wkst: number): { y: number; m: number; d: number } {
  const wd = weekdayOf(y, m, d);
  const delta = (wd - wkst + 7) % 7;
  return addDaysYmd({ y, m, d }, -delta);
}

function nthWeekday(y: number, m: number, weekday: number, n: number): { y: number; m: number; d: number } | null {
  const dim = daysInMonth(y, m);
  if (n > 0) {
    const first = weekdayOf(y, m, 1);
    const delta = (weekday - first + 7) % 7;
    const day = 1 + delta + (n - 1) * 7;
    if (day > dim) return null;
    return { y, m, d: day };
  }
  const lastWd = weekdayOf(y, m, dim);
  const delta = (lastWd - weekday + 7) % 7;
  const day = dim - delta + (n + 1) * 7;
  if (day < 1) return null;
  return { y, m, d: day };
}

function applySetPos(dates: { y: number; m: number; d: number }[], positions: number[]): { y: number; m: number; d: number }[] {
  if (!positions.length) return dates;
  const sorted = [...dates].sort(compareYmd);
  const picked: { y: number; m: number; d: number }[] = [];
  for (const pos of positions) {
    const index = pos > 0 ? pos - 1 : sorted.length + pos;
    if (sorted[index]) picked.push(sorted[index]);
  }
  return picked.sort(compareYmd);
}

function monthDates(
  y: number,
  m: number,
  start: Civil,
  rule: Rule,
): Civil[] {
  if (rule.byMonth.length && !rule.byMonth.includes(m)) return [];
  let found: { y: number; m: number; d: number }[] = [];
  if (rule.byDay.length) {
    for (const byDay of rule.byDay) {
      if (byDay.ord == null) {
        const dim = daysInMonth(y, m);
        for (let d = 1; d <= dim; d += 1) {
          if (weekdayOf(y, m, d) === byDay.weekday) found.push({ y, m, d });
        }
      } else {
        const hit = nthWeekday(y, m, byDay.weekday, byDay.ord);
        if (hit) found.push(hit);
      }
    }
  } else {
    const dim = daysInMonth(y, m);
    const days = rule.byMonthDay.length ? rule.byMonthDay : [start.d];
    for (const monthDay of days) {
      const day = monthDay > 0 ? monthDay : dim + monthDay + 1;
      if (day >= 1 && day <= dim) found.push({ y, m, d: day });
    }
  }
  found = applySetPos(found, rule.bySetPos);
  return found
    .sort(compareYmd)
    .map((date) => ({ ...date, h: start.h, min: start.min, s: start.s }));
}

function* iterateCivils(event: RawEvent, zone: string, windowEnd: Date): Generator<Civil> {
  const { start, rule } = event;
  if (!rule) {
    yield start;
    return;
  }
  const hardStop = windowEnd.getTime() + 2 * 86400000;
  const jump = rule.count == null;

  if (rule.freq === "DAILY") {
    let cursor = { y: start.y, m: start.m, d: start.d };
    if (jump) {
      const target = civilFromInstant(new Date(windowEnd.getTime() - 40 * 86400000), zone);
      const diff = daysBetweenYmd(cursor, target);
      if (diff > rule.interval) cursor = addDaysYmd(cursor, Math.floor(diff / rule.interval) * rule.interval);
    }
    for (let guard = 0; guard < 20000; guard += 1) {
      const civil = { ...cursor, h: start.h, min: start.min, s: start.s };
      yield civil;
      if (civilToUtc(civil, zone).getTime() > hardStop) return;
      cursor = addDaysYmd(cursor, rule.interval);
    }
    return;
  }

  if (rule.freq === "WEEKLY") {
    const weekdays = rule.byDay.length
      ? [...new Set(rule.byDay.map((day) => day.weekday))]
      : [weekdayOf(start.y, start.m, start.d)];
    weekdays.sort((a, b) => ((a - rule.wkst + 7) % 7) - ((b - rule.wkst + 7) % 7));
    let week = startOfWeek(start.y, start.m, start.d, rule.wkst);
    if (jump) {
      const target = civilFromInstant(new Date(windowEnd.getTime() - 21 * 86400000), zone);
      const weeks = Math.floor(daysBetweenYmd(week, target) / 7);
      const steps = Math.max(0, Math.floor(weeks / rule.interval) - 1);
      if (steps > 0) week = addDaysYmd(week, steps * rule.interval * 7);
    }
    for (let guard = 0; guard < 5000; guard += 1) {
      let last: Civil | null = null;
      for (const weekday of weekdays) {
        const delta = (weekday - rule.wkst + 7) % 7;
        const date = addDaysYmd(week, delta);
        if (compareYmd(date, start) < 0) continue;
        last = { ...date, h: start.h, min: start.min, s: start.s };
        yield last;
      }
      if (last && civilToUtc(last, zone).getTime() > hardStop) return;
      week = addDaysYmd(week, 7 * rule.interval);
    }
    return;
  }

  if (rule.freq === "YEARLY") {
    const months = rule.byMonth.length ? [...rule.byMonth].sort((a, b) => a - b) : [start.m];
    let y = start.y;
    if (jump) {
      const target = civilFromInstant(new Date(windowEnd.getTime() - 400 * 86400000), zone);
      const steps = Math.max(0, Math.floor((target.y - y) / rule.interval) - 1);
      if (steps > 0) y += steps * rule.interval;
    }
    for (let guard = 0; guard < 80; guard += 1) {
      let last: Civil | null = null;
      for (const month of months) {
        for (const civil of monthDates(y, month, start, { ...rule, byMonth: [] })) {
          if (compareYmd(civil, start) < 0) continue;
          last = civil;
          yield civil;
        }
      }
      if (last && civilToUtc(last, zone).getTime() > hardStop) return;
      y += rule.interval;
    }
    return;
  }

  let y = start.y;
  let m = start.m;
  if (jump) {
    const target = civilFromInstant(new Date(windowEnd.getTime() - 70 * 86400000), zone);
    const months = (target.y - y) * 12 + (target.m - m);
    const steps = Math.max(0, Math.floor(months / rule.interval) - 1);
    if (steps > 0) {
      const moved = addMonthsYmd(y, m, steps * rule.interval);
      y = moved.y;
      m = moved.m;
    }
  }
  for (let guard = 0; guard < 2400; guard += 1) {
    let last: Civil | null = null;
    for (const civil of monthDates(y, m, start, rule)) {
      if (compareYmd(civil, start) < 0) continue;
      last = civil;
      yield civil;
    }
    if (last && civilToUtc(last, zone).getTime() > hardStop) return;
    const moved = addMonthsYmd(y, m, rule.interval);
    y = moved.y;
    m = moved.m;
    if (y > start.y + 30) return;
  }
}

function civilFromInstant(date: Date, timeZone: string): Civil {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const bag: Record<string, string> = {};
  for (const part of parts) if (part.type !== "literal") bag[part.type] = part.value;
  let hour = Number(bag.hour);
  if (hour === 24) hour = 0;
  return {
    y: Number(bag.year),
    m: Number(bag.month),
    d: Number(bag.day),
    h: hour,
    min: Number(bag.minute),
    s: Number(bag.second),
  };
}

interface Ctx {
  defaultZone: string;
  custom: CustomZones;
}

function toInstant(civil: Civil, ref: ZoneRef, ctx: Ctx): Date {
  return zonedCivilToUtc({ ...civil, s: civil.s }, ref, ctx.defaultZone, ctx.custom);
}

/** A zone name good enough for coarse window jumps while expanding a rule. */
function iterationZone(event: RawEvent, ctx: Ctx): string {
  if (event.allDay) return ctx.defaultZone;
  if (event.ref.kind === "utc") return "UTC";
  if (event.ref.kind === "zone") return event.ref.zone;
  return ctx.defaultZone;
}

function sameRef(a: ZoneRef | null, b: ZoneRef): boolean {
  if (!a) return false;
  if (a.kind !== b.kind) return false;
  if (a.kind === "zone" && b.kind === "zone") return a.zone === b.zone;
  if (a.kind === "custom" && b.kind === "custom") return a.id === b.id;
  return true;
}

function excluded(instant: Date, eventDate: string, localDate: string, exdates: Exdates, ctx: Ctx): boolean {
  if (exdates.dates.has(eventDate) || exdates.dates.has(localDate)) return true;
  const key = minuteKey(instant);
  return exdates.instants.some((ex) => minuteKey(toInstant(ex.civil, ex.ref, ctx)) === key);
}

function occurrenceId(event: RawEvent, instant: Date, eventDate: string): string {
  return event.allDay ? `${event.uid}|date:${eventDate}` : `${event.uid}|${minuteKey(instant)}`;
}

function recurrenceKey(event: RawEvent, ctx: Ctx): string | null {
  const rec = event.recurrence;
  if (!rec) return null;
  if (rec.dateOnly) return `${event.uid}|date:${dateKeyOf(rec.civil)}`;
  return `${event.uid}|${minuteKey(toInstant(rec.civil, rec.ref, ctx))}`;
}

function materialize(event: RawEvent, civil: Civil, ctx: Ctx): CalendarEvent {
  let start: Date;
  let end: Date;
  if (event.allDay) {
    const startCivil = { ...civil, h: 0, min: 0, s: 0 };
    start = civilToUtc(startCivil, ctx.defaultZone);
    end = civilToUtc(addMinutesCivil(startCivil, Math.max(event.durationMinutes, 1440)), ctx.defaultZone);
  } else {
    start = toInstant(civil, event.ref, ctx);
    if (event.point) {
      end = new Date(start.getTime() + 60_000);
    } else if (event.endCivil && event.endRef && !sameRef(event.endRef, event.ref)) {
      // DTEND in a different zone than DTSTART: use the real elapsed time.
      const firstStart = toInstant(event.start, event.ref, ctx);
      const firstEnd = toInstant(event.endCivil, event.endRef, ctx);
      const elapsed = firstEnd.getTime() - firstStart.getTime();
      end = new Date(start.getTime() + (elapsed > 0 ? elapsed : 0));
    } else {
      end = toInstant(addMinutesCivil(civil, event.durationMinutes), event.ref, ctx);
    }
  }
  return {
    id: `${event.uid}@${start.toISOString()}`,
    uid: event.uid,
    summary: event.summary,
    location: event.location,
    notes: event.description,
    start,
    end,
    allDay: event.allDay,
    point: event.point,
    source: "synced",
  };
}

export function eventsBetween(
  ics: string,
  rangeStart: Date,
  rangeEnd: Date,
  defaultZone: string,
): { name: string; events: CalendarEvent[] } {
  const custom = parseCustomZones(ics);
  const ctx: Ctx = { defaultZone, custom };
  const parsed = parseCalendar(ics, custom);

  const overrides = new Map<string, RawEvent>();
  const suppressed = new Set<string>();
  for (const event of parsed.events) {
    const key = recurrenceKey(event, ctx);
    if (!key) continue;
    if (event.cancelled) suppressed.add(key);
    else overrides.set(key, event);
  }

  const produced: CalendarEvent[] = [];
  const seen = new Set<string>();

  const push = (item: CalendarEvent) => {
    if (item.start >= rangeEnd || item.end <= rangeStart) return;
    if (seen.has(item.id)) return;
    seen.add(item.id);
    produced.push(item);
  };

  for (const event of parsed.events) {
    if (event.recurrence) continue;
    const zone = iterationZone(event, ctx);
    const until = event.rule?.until ? toInstant(event.rule.until.civil, event.rule.until.ref, ctx).getTime() : null;
    let count = 0;
    const limit = event.rule?.count ?? Infinity;
    for (const civil of iterateCivils(event, zone, rangeEnd)) {
      if (compareYmd(civil, event.start) < 0) continue;
      const instant = event.allDay
        ? civilToUtc({ ...civil, h: 0, min: 0, s: 0 }, defaultZone)
        : toInstant(civil, event.ref, ctx);
      if (until != null && instant.getTime() > until) break;
      count += 1;
      if (count > limit) break;
      if (instant.getTime() > rangeEnd.getTime() + 3 * 86400000) break;
      const eventDate = dateKeyOf(civil);
      const localDate = dateKeyOf(event.allDay ? civil : civilInRef(instant, FLOATING_REF, defaultZone, custom));
      const key = occurrenceId(event, instant, eventDate);
      if (excluded(instant, eventDate, localDate, event.exdates, ctx)) continue;
      if (suppressed.has(key) || overrides.has(key)) continue;
      if (event.cancelled) continue;
      push(materialize(event, civil, ctx));
      if (produced.length > 2000) break;
    }
  }

  for (const event of overrides.values()) {
    if (event.cancelled) continue;
    push(materialize(event, event.start, ctx));
  }

  produced.sort((a, b) => a.start.getTime() - b.start.getTime() || a.summary.localeCompare(b.summary));
  return { name: parsed.name, events: produced };
}
