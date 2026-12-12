import type { CalendarEvent, HourPoint } from "./types";
import { addISODays, clockLabel, dayStart, formatTimeRange, parseISODate, zonedToUtc } from "./time";
import { conditionKind, conditionLabel, isThunderstorm, rainTier, tempBand, type RainTier } from "./weather";

export interface EventSpan {
  key: string;
  summary: string;
  location: string;
  timeLabel: string;
  startIndex: number;
  endIndex: number;
  lane: number;
  laneCount: number;
}

/** Real calendar events only. A missing or unreadable calendar never invents plans. */
export function scheduleEvents(connected: boolean, failed: boolean, events: CalendarEvent[]): CalendarEvent[] {
  if (!connected || failed) return [];
  return events;
}

export interface HourRow {
  hour: number;
  timeLabel: string;
  temperatureLabel: string;
  band: string;
  condition: string;
  kind: ReturnType<typeof conditionKind>;
  rainLine: string;
  rainChance: string;
  rainDetail: string;
  meter: number;
  rainy: boolean;
  rainTier: RainTier;
  storm: boolean;
  isNow: boolean;
}

function blankHour(iso: string, hour: number): HourPoint {
  return {
    iso,
    hour,
    temperature: null,
    precipProbability: null,
    precipInches: null,
    weatherCode: null,
  };
}

function hourWindow(iso: string, hour: number, zone: string): [Date, Date] {
  const { y, m, d } = parseISODate(iso);
  const start = zonedToUtc(y, m, d, hour, 0, 0, zone);
  const end =
    hour < 23 ? zonedToUtc(y, m, d, hour + 1, 0, 0, zone) : dayStart(addISODays(iso, 1), zone);
  return [start, end];
}

function overlaps(event: CalendarEvent, start: Date, end: Date): boolean {
  if (event.point) return event.start >= start && event.start < end;
  return event.start < end && event.end > start;
}

export function rainLine(pop: number | null, inches: number | null): {
  text: string;
  chance: string;
  detail: string;
  meter: number;
  rainy: boolean;
} {
  if (pop == null && inches == null) {
    return { text: "No forecast", chance: "—", detail: "", meter: 0, rainy: false };
  }
  const chance = Math.round(pop ?? 0);
  const amount = inches ?? 0;
  const rainy = chance >= 40 || amount >= 0.01;
  let detail = "no rain";
  if (amount >= 0.01) detail = `${amount.toFixed(2)} in`;
  else if (amount > 0) detail = "trace";
  else if (chance >= 15) detail = "little";
  const text = `${chance}% chance · ${detail}`;
  return { text, chance: `${chance}%`, detail, meter: Math.max(0, Math.min(100, chance)), rainy };
}

export function layoutSpans(
  rows: { hour: number }[],
  events: CalendarEvent[],
  iso: string,
  zone: string,
): EventSpan[] {
  const timed = events.filter((event) => !event.allDay);
  const items = timed
    .map((event) => {
      let startIndex = -1;
      let endIndex = -1;
      rows.forEach((row, index) => {
        const [start, end] = hourWindow(iso, row.hour, zone);
        if (!overlaps(event, start, end)) return;
        if (startIndex === -1) startIndex = index;
        endIndex = index + 1;
      });
      return { event, startIndex, endIndex };
    })
    .filter((item) => item.startIndex >= 0)
    .sort(
      (a, b) =>
        a.startIndex - b.startIndex ||
        b.endIndex - a.endIndex ||
        a.event.summary.localeCompare(b.event.summary),
    );

  const placed: EventSpan[] = [];
  let cluster: { event: CalendarEvent; startIndex: number; endIndex: number; lane: number }[] = [];
  let clusterEnd = -1;

  const finish = () => {
    const lanes = cluster.reduce((max, item) => Math.max(max, item.lane + 1), 0);
    for (const item of cluster) {
      placed.push({
        key: item.event.id,
        summary: item.event.summary,
        location: item.event.location,
        timeLabel: formatTimeRange(item.event.start, item.event.end, zone, item.event.point),
        startIndex: item.startIndex,
        endIndex: item.endIndex,
        lane: item.lane,
        laneCount: lanes,
      });
    }
    cluster = [];
    clusterEnd = -1;
  };

  for (const item of items) {
    if (cluster.length && item.startIndex >= clusterEnd) finish();
    const used = new Set(cluster.filter((entry) => entry.endIndex > item.startIndex).map((entry) => entry.lane));
    let lane = 0;
    while (used.has(lane)) lane += 1;
    cluster.push({ event: item.event, startIndex: item.startIndex, endIndex: item.endIndex, lane });
    clusterEnd = Math.max(clusterEnd, item.endIndex);
  }
  if (cluster.length) finish();
  return placed;
}

export function buildDay(options: {
  iso: string;
  zone: string;
  hours: HourPoint[];
  events: CalendarEvent[];
  showOvernight: boolean;
  now: Date;
}): { rows: HourRow[]; allDay: CalendarEvent[]; overnightHidden: boolean; spans: EventSpan[] } {
  const { iso, zone, events, showOvernight, now } = options;
  const timed = events.filter((event) => !event.allDay);
  const allDay = events.filter((event) => event.allDay);
  const eventHours = new Set<number>();
  for (const event of timed) {
    for (let hour = 0; hour < 24; hour += 1) {
      const [start, end] = hourWindow(iso, hour, zone);
      if (overlaps(event, start, end)) eventHours.add(hour);
    }
  }

  const wanted = new Set<number>();
  const first = showOvernight ? 0 : 6;
  const last = showOvernight ? 23 : 21;
  for (let hour = first; hour <= last; hour += 1) wanted.add(hour);
  for (const hour of eventHours) wanted.add(hour);
  const overnightHidden = !showOvernight && [...Array(24).keys()].some((hour) => hour < 6 || hour > 21);

  const byHour = new Map(options.hours.map((hour) => [hour.hour, hour]));
  const nowOnThisDay =
    new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
      now,
    ) === iso;
  const nowHour = nowOnThisDay
    ? Number(
        new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "2-digit", hourCycle: "h23" })
          .format(now)
          .replace("24", "0"),
      )
    : -1;

  const rows = [...wanted]
    .sort((a, b) => a - b)
    .map((hour) => {
      const point = byHour.get(hour) ?? blankHour(iso, hour);
      const rain = rainLine(point.precipProbability, point.precipInches);
      const temperatureLabel = point.temperature == null ? "—" : `${Math.round(point.temperature)}°`;
      return {
        hour,
        timeLabel: clockLabel(hour),
        temperatureLabel,
        band: tempBand(point.temperature),
        condition: conditionLabel(point.weatherCode),
        kind: conditionKind(point.weatherCode),
        rainLine: rain.text,
        rainChance: rain.chance,
        rainDetail: rain.detail,
        meter: rain.meter,
        rainy: rain.rainy,
        rainTier: rainTier(point.precipProbability),
        storm: isThunderstorm(point.weatherCode),
        isNow: hour === nowHour,
      };
    });

  return { rows, allDay, overnightHidden, spans: layoutSpans(rows, timed, iso, zone) };
}

export function hoursWithPlans(iso: string, zone: string, events: CalendarEvent[]): Set<number> {
  const planned = new Set<number>();
  for (const event of events) {
    if (event.allDay) continue;
    for (let hour = 0; hour < 24; hour += 1) {
      const [start, end] = hourWindow(iso, hour, zone);
      if (overlaps(event, start, end)) planned.add(hour);
    }
  }
  return planned;
}
