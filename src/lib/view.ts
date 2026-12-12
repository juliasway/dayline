import type { CalendarEvent, HourPoint } from "./types";
import { addISODays, clockLabel, dayStart, formatTime, formatTimeRange, parseISODate, zonedToUtc } from "./time";
import { conditionKind, conditionLabel, tempColor } from "./weather";

export interface PlacedEvent {
  key: string;
  summary: string;
  location: string;
  timeLabel: string;
  continues: boolean;
  example: boolean;
}

export interface HourRow {
  hour: number;
  timeLabel: string;
  temperatureLabel: string;
  tempColor: string;
  condition: string;
  kind: ReturnType<typeof conditionKind>;
  rainLine: string;
  meter: number;
  rainy: boolean;
  isNow: boolean;
  starting: PlacedEvent[];
  continuing: PlacedEvent[];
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

export function rainLine(pop: number | null, inches: number | null): { text: string; meter: number; rainy: boolean } {
  if (pop == null && inches == null) return { text: "No forecast", meter: 0, rainy: false };
  const chance = Math.round(pop ?? 0);
  const amount = inches ?? 0;
  const rainy = chance >= 40 || amount >= 0.01;
  let text = `${chance}% chance`;
  if (amount >= 0.01) text += ` · ${amount.toFixed(2)} in`;
  else if (amount > 0) text += " · trace";
  else if (chance < 15) text += " · no rain";
  else text += " · little or none";
  return { text, meter: Math.max(0, Math.min(100, chance)), rainy };
}

export function buildDay(options: {
  iso: string;
  zone: string;
  hours: HourPoint[];
  events: CalendarEvent[];
  example: boolean;
  showOvernight: boolean;
  now: Date;
}): { rows: HourRow[]; allDay: CalendarEvent[]; overnightHidden: boolean } {
  const { iso, zone, events, example, showOvernight, now } = options;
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
      const [start, end] = hourWindow(iso, hour, zone);
      const rain = rainLine(point.precipProbability, point.precipInches);
      const starting: PlacedEvent[] = [];
      const continuing: PlacedEvent[] = [];
      const inHour = timed
        .filter((event) => overlaps(event, start, end))
        .sort((a, b) => a.start.getTime() - b.start.getTime());
      for (const event of inHour) {
        const begins = event.start >= start && event.start < end;
        const placed: PlacedEvent = {
          key: event.id,
          summary: event.summary,
          location: begins ? event.location : "",
          timeLabel: begins
            ? formatTimeRange(event.start, event.end, zone, event.point)
            : `Continues until ${formatTime(event.end, zone)}`,
          continues: !begins,
          example,
        };
        if (begins) starting.push(placed);
        else continuing.push(placed);
      }
      const temperatureLabel = point.temperature == null ? "—" : `${Math.round(point.temperature)}°`;
      return {
        hour,
        timeLabel: clockLabel(hour),
        temperatureLabel,
        tempColor: point.temperature == null ? "#246048" : tempColor(point.temperature),
        condition: conditionLabel(point.weatherCode),
        kind: conditionKind(point.weatherCode),
        rainLine: rain.text,
        meter: rain.meter,
        rainy: rain.rainy,
        isNow: hour === nowHour,
        starting,
        continuing,
      };
    });

  return { rows, allDay, overnightHidden };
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
