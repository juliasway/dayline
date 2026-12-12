import type { CalendarEvent } from "./types";
import { addISODays, dayStart, parseISODate, weekdayIndex, zonedToUtc } from "./time";

interface Template {
  days: number[];
  summary: string;
  location: string;
  start?: [number, number];
  end?: [number, number];
  allDay?: boolean;
}

const TEMPLATES: Template[] = [
  { days: [0], allDay: true, summary: "Town square market", location: "Spanish Springs Square" },
  { days: [0], start: [16, 0], end: [17, 30], summary: "Visit with friends", location: "Lake Sumter Landing" },
  { days: [1], start: [8, 0], end: [9, 30], summary: "Water aerobics", location: "Recreation center" },
  { days: [1], start: [13, 0], end: [14, 30], summary: "Book club", location: "Recreation center" },
  { days: [2], start: [9, 0], end: [11, 0], summary: "Golf", location: "Golf course" },
  { days: [2], start: [15, 0], end: [16, 0], summary: "Hair appointment", location: "" },
  { days: [3], start: [8, 30], end: [10, 0], summary: "Pickleball", location: "Spanish Springs" },
  { days: [3], start: [12, 0], end: [13, 0], summary: "Lunch at the square", location: "Lake Sumter Landing" },
  { days: [3], start: [18, 0], end: [19, 30], summary: "Town square music", location: "Spanish Springs Square" },
  { days: [4], start: [9, 0], end: [10, 30], summary: "Yoga", location: "Recreation center" },
  { days: [4], start: [14, 0], end: [15, 30], summary: "Cards", location: "Recreation center" },
  { days: [5], start: [8, 0], end: [9, 0], summary: "Morning walk", location: "Lake Sumter Landing" },
  { days: [5], start: [17, 30], end: [19, 0], summary: "Dinner out", location: "Lake Sumter Landing" },
  { days: [6], start: [7, 30], end: [8, 30], summary: "Morning walk", location: "Lake Sumter Landing" },
  { days: [6], start: [9, 0], end: [11, 0], summary: "Pickleball", location: "Spanish Springs" },
  { days: [6], start: [12, 15], end: [13, 15], summary: "Lunch at the square", location: "Lake Sumter Landing" },
  { days: [6], start: [14, 0], end: [15, 30], summary: "Book club", location: "Recreation center" },
  { days: [6], start: [17, 0], end: [18, 30], summary: "Town square music", location: "Spanish Springs Square" },
];

export function demoEvents(iso: string, timeZone: string): CalendarEvent[] {
  const weekday = weekdayIndex(iso);
  const { y, m, d } = parseISODate(iso);
  return TEMPLATES.filter((item) => item.days.includes(weekday)).map((item) => {
    if (item.allDay) {
      return {
        id: `demo-${iso}-${item.summary}`,
        summary: item.summary,
        location: item.location,
        start: dayStart(iso, timeZone),
        end: dayStart(addISODays(iso, 1), timeZone),
        allDay: true,
        point: false,
      };
    }
    const [sh, sm] = item.start!;
    const [eh, em] = item.end!;
    return {
      id: `demo-${iso}-${item.summary}`,
      summary: item.summary,
      location: item.location,
      start: zonedToUtc(y, m, d, sh, sm, 0, timeZone),
      end: zonedToUtc(y, m, d, eh, em, 0, timeZone),
      allDay: false,
      point: false,
    };
  });
}
