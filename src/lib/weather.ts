import type { Forecast, HourPoint, Place } from "./types";

export function tempColor(fahrenheit: number): string {
  if (fahrenheit < 45) return "#2a6394";
  if (fahrenheit < 55) return "#2b7c86";
  if (fahrenheit < 65) return "#2f7d56";
  if (fahrenheit < 75) return "#3d8a3a";
  if (fahrenheit < 82) return "#b5812a";
  if (fahrenheit < 90) return "#c4652d";
  return "#b6402a";
}

/** Soft hour-band color. Boundaries follow the rounded degree she sees. */
export function tempBand(fahrenheit: number | null): string {
  if (fahrenheit == null || Number.isNaN(fahrenheit)) return "#f3eee4";
  const degrees = Math.round(fahrenheit);
  if (degrees < 55) return "#d4ebf8";
  if (degrees < 65) return "#f8e7a4";
  if (degrees < 85) return "#f6c98a";
  return "#f4b0a8";
}

export type RainTier = "none" | "low" | "moderate" | "high";

/** Diagonal rain lines follow the chance of rain, not the amount. */
export function rainTier(probability: number | null): RainTier {
  if (probability == null || Number.isNaN(probability) || probability < 20) return "none";
  if (probability < 40) return "low";
  if (probability < 70) return "moderate";
  return "high";
}

export function isThunderstorm(code: number | null): boolean {
  return code === 95 || code === 96 || code === 99;
}

export function conditionLabel(code: number | null): string {
  if (code == null) return "";
  if (code === 0) return "Clear";
  if (code <= 2) return "Fair";
  if (code === 3) return "Cloudy";
  if (code === 45 || code === 48) return "Fog";
  if (code >= 51 && code <= 57) return "Drizzle";
  if (code >= 61 && code <= 67) return "Rain";
  if (code >= 71 && code <= 77) return "Snow";
  if (code >= 80 && code <= 82) return "Showers";
  if (code === 85 || code === 86) return "Snow showers";
  if (code >= 95) return "Thunderstorm";
  return "";
}

export function conditionKind(code: number | null): "sun" | "cloud" | "rain" | "storm" | "fog" | "snow" | "none" {
  if (code == null) return "none";
  if (code <= 1) return "sun";
  if (code <= 3 || code === 45 || code === 48) return code >= 45 ? "fog" : "cloud";
  if (code >= 95) return "storm";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 51) return "rain";
  return "cloud";
}

interface OpenMeteoResponse {
  timezone?: string;
  hourly?: {
    time?: string[];
    temperature_2m?: Array<number | null>;
    precipitation_probability?: Array<number | null>;
    precipitation?: Array<number | null>;
    weather_code?: Array<number | null>;
  };
}

export async function fetchForecast(place: Place, signal?: AbortSignal): Promise<Forecast> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", place.latitude.toFixed(4));
  url.searchParams.set("longitude", place.longitude.toFixed(4));
  url.searchParams.set(
    "hourly",
    "temperature_2m,precipitation_probability,precipitation,weather_code",
  );
  url.searchParams.set("temperature_unit", "fahrenheit");
  url.searchParams.set("precipitation_unit", "inch");
  url.searchParams.set("timezone", place.timezone);
  url.searchParams.set("forecast_days", "10");
  url.searchParams.set("past_days", "1");

  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("The forecast did not load.");
  const body = (await response.json()) as OpenMeteoResponse;
  const times = body.hourly?.time ?? [];
  const hours: HourPoint[] = times.map((time, index) => ({
    iso: time.slice(0, 10),
    hour: Number(time.slice(11, 13)),
    temperature: body.hourly?.temperature_2m?.[index] ?? null,
    precipProbability: body.hourly?.precipitation_probability?.[index] ?? null,
    precipInches: body.hourly?.precipitation?.[index] ?? null,
    weatherCode: body.hourly?.weather_code?.[index] ?? null,
  }));
  return {
    placeId: place.id,
    timezone: body.timezone || place.timezone,
    fetchedAt: Date.now(),
    hours,
  };
}

export function hoursOn(forecast: Forecast | null, iso: string): HourPoint[] {
  if (!forecast) return [];
  return forecast.hours.filter((hour) => hour.iso === iso);
}

export function dayHigh(hours: HourPoint[]): number | null {
  const temps = hours.map((hour) => hour.temperature).filter((value): value is number => value != null);
  if (!temps.length) return null;
  return Math.round(Math.max(...temps));
}

export function dayIsRainy(hours: HourPoint[]): boolean {
  return hours.some((hour) => (hour.precipProbability ?? 0) >= 40 || (hour.precipInches ?? 0) >= 0.01);
}

interface GeoResult {
  id?: number;
  name?: string;
  admin1?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
  timezone?: string;
}

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.searchParams.set("name", query);
  url.searchParams.set("count", "6");
  url.searchParams.set("language", "en");
  url.searchParams.set("format", "json");
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Place search did not load.");
  const body = (await response.json()) as { results?: GeoResult[] };
  return (body.results ?? [])
    .filter((item) => item.name && item.latitude != null && item.longitude != null)
    .map((item) => ({
      id: `${item.latitude!.toFixed(4)},${item.longitude!.toFixed(4)}`,
      name: item.name!,
      region: item.admin1 ?? "",
      country: item.country ?? "",
      latitude: item.latitude!,
      longitude: item.longitude!,
      timezone: item.timezone || "America/New_York",
    }));
}
