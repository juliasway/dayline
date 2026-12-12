export interface Place {
  id: string;
  name: string;
  region: string;
  country: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

export interface HourPoint {
  iso: string;
  hour: number;
  temperature: number | null;
  precipProbability: number | null;
  precipInches: number | null;
  weatherCode: number | null;
}

export interface Forecast {
  placeId: string;
  timezone: string;
  fetchedAt: number;
  hours: HourPoint[];
}

export interface CalendarEvent {
  id: string;
  uid?: string;
  summary: string;
  location: string;
  notes?: string;
  start: Date;
  end: Date;
  allDay: boolean;
  point: boolean;
  source?: "local" | "synced";
}

export const DEFAULT_PLACE: Place = {
  id: "28.9000,-81.9900",
  name: "The Villages",
  region: "Florida",
  country: "United States",
  latitude: 28.9,
  longitude: -81.99,
  timezone: "America/New_York",
};

export function placeLabel(place: Place): string {
  const country = place.country.toLowerCase();
  const inUs = country === "united states" || country === "usa" || country === "us";
  if (place.region && inUs) return `${place.name}, ${place.region}`;
  if (place.region && place.country) return `${place.name}, ${place.region}`;
  if (place.country && !inUs) return `${place.name}, ${place.country}`;
  return place.region ? `${place.name}, ${place.region}` : place.name;
}
