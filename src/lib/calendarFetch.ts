import { assertPublicCalendarUrl, calendarHostLabel, normalizeCalendarUrl, relayUrls } from "./calendarUrl";

const MAX_CHARS = 5_000_000;

async function readCalendar(url: string, timeoutMs: number): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: ctrl.signal,
      credentials: "omit",
      mode: "cors",
      redirect: "follow",
      headers: { Accept: "text/calendar, text/plain, */*" },
    });
    if (!response.ok) return null;
    const text = await response.text();
    if (!text.includes("BEGIN:VCALENDAR")) return null;
    if (text.length > MAX_CHARS) {
      throw new Error("That calendar is too large to keep on this phone.");
    }
    return text;
  } catch (error) {
    if (error instanceof Error && error.message.includes("too large")) throw error;
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface LoadedCalendar {
  text: string;
  viaRelay: boolean;
  sourceLabel: string;
}

export async function loadCalendar(input: string): Promise<LoadedCalendar> {
  const normalized = normalizeCalendarUrl(input);
  const parsed = assertPublicCalendarUrl(normalized);
  const href = parsed.href;
  const sourceLabel = calendarHostLabel(href);
  const direct = await readCalendar(href, 8000);
  if (direct) return { text: direct, viaRelay: false, sourceLabel };
  for (const relay of relayUrls(href)) {
    const text = await readCalendar(relay, 20000);
    if (text) return { text, viaRelay: true, sourceLabel };
  }
  throw new Error("The calendar did not load. Check the link, or choose the .ics file instead.");
}

export function assertIcsText(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.includes("BEGIN:VCALENDAR")) {
    throw new Error("That does not look like a calendar file.");
  }
  if (trimmed.length > MAX_CHARS) {
    throw new Error("That calendar is too large to keep on this phone.");
  }
  return trimmed;
}
