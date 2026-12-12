import { clockLabel } from "./time";
import type { HourPoint } from "./types";

export interface DayStory {
  temp: string;
  rain: string;
  rainy: boolean;
}

function roundF(n: number): number {
  return Math.round(n);
}

function spanPhrase(startHour: number, endHour: number): string {
  if (startHour === 0 && endHour >= 23) return "through the day and night";
  if (startHour === endHour) return `around ${clockLabel(startHour)}`;
  const until = endHour + 1;
  if (until === 24) return `from ${clockLabel(startHour)} until midnight`;
  return `from ${clockLabel(startHour)} until ${clockLabel(until)}`;
}

export function describeDay(hours: HourPoint[]): DayStory {
  const ordered = [...hours].sort((a, b) => a.hour - b.hour);
  const known = ordered.filter((h): h is HourPoint & { temperature: number } => h.temperature != null);
  if (known.length === 0) {
    return { temp: "Forecast is not available for this day.", rain: "", rainy: false };
  }

  const pick = (candidates: number[]) => {
    for (const hour of candidates) {
      const found = known.find((item) => item.hour === hour);
      if (found) return found;
    }
    return null;
  };

  const morning = pick([8, 7, 9, 6, 10, 11]) ?? known[0];
  const afternoon = pick([15, 16, 14, 17, 13, 18]) ?? known[known.length - 1];
  const daytime = known.filter((h) => h.hour >= 7 && h.hour <= 19);
  const pool = daytime.length ? daytime : known;
  const min = Math.min(...pool.map((h) => h.temperature));
  const max = Math.max(...pool.map((h) => h.temperature));

  let temp: string;
  if (morning.hour !== afternoon.hour) {
    const delta = afternoon.temperature - morning.temperature;
    if (delta >= 4) {
      temp = `About ${roundF(morning.temperature)}° at ${clockLabel(morning.hour)}, rising to ${roundF(afternoon.temperature)}° by ${clockLabel(afternoon.hour)}.`;
    } else if (delta <= -4) {
      temp = `About ${roundF(morning.temperature)}° at ${clockLabel(morning.hour)}, falling to ${roundF(afternoon.temperature)}° by ${clockLabel(afternoon.hour)}.`;
    } else {
      temp = `Holding near ${roundF(min)}–${roundF(max)}° through the day.`;
    }
  } else {
    temp = `About ${roundF(morning.temperature)}° at ${clockLabel(morning.hour)}.`;
  }

  const rainyHours = ordered.filter((h) => (h.precipProbability ?? 0) >= 40 || (h.precipInches ?? 0) >= 0.01);
  if (rainyHours.length === 0) {
    const slight = ordered.some((h) => (h.precipProbability ?? 0) >= 20);
    return {
      temp,
      rain: slight ? "A slight chance of rain, nothing much expected." : "No rain expected.",
      rainy: false,
    };
  }

  const groups: HourPoint[][] = [];
  for (const hour of rainyHours) {
    const prev = groups[groups.length - 1];
    if (prev && hour.hour === prev[prev.length - 1].hour + 1) prev.push(hour);
    else groups.push([hour]);
  }

  const shown = groups.slice(0, 3);
  const parts = shown.map((group) => spanPhrase(group[0].hour, group[group.length - 1].hour));
  const inches = rainyHours.reduce((sum, hour) => sum + (hour.precipInches ?? 0), 0);
  const extra = groups.length > 3 ? ", with more later" : "";
  let rain: string;
  if (parts.length === 1) {
    rain =
      inches >= 0.01
        ? `Rain likely ${parts[0]}, about ${inches.toFixed(2)} inches.`
        : `A chance of rain ${parts[0]}.`;
  } else {
    const joined =
      parts.length === 2
        ? `${parts[0]}, and again ${parts[1]}`
        : `${parts.slice(0, -1).join(", ")}, and again ${parts[parts.length - 1]}`;
    rain =
      inches >= 0.01
        ? `Rain likely ${joined}${extra}. About ${inches.toFixed(2)} inches in all.`
        : `A chance of rain ${joined}${extra}.`;
  }

  return { temp, rain, rainy: true };
}
