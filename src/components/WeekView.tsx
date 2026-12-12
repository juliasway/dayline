import type { CalendarEvent, HourPoint } from "../lib/types";
import { describeDay } from "../lib/story";
import { formatLongDate, formatWeekdayShort } from "../lib/time";
import { hoursWithPlans } from "../lib/view";
import { tempColor } from "../lib/weather";

export function WeekView({
  days,
  selected,
  today,
  zone,
  hoursFor,
  eventsFor,
  example,
  onOpen,
}: {
  days: string[];
  selected: string;
  today: string;
  zone: string;
  hoursFor: (iso: string) => HourPoint[];
  eventsFor: (iso: string) => CalendarEvent[];
  example: boolean;
  onOpen: (iso: string) => void;
}) {
  return (
    <div className="week">
      <p className="legend">
        Each bar is one hour, from 6 AM to 9 PM. Height follows the temperature. Blue from the bottom is the chance of
        rain. A dot means something is scheduled.
      </p>
      <ul className="week-list">
        {days.map((iso) => {
          const hours = hoursFor(iso);
          const events = eventsFor(iso);
          const story = hours.length
            ? describeDay(hours)
            : { temp: "Forecast is not available for this day.", rain: "", rainy: false };
          const planned = hoursWithPlans(iso, zone, events);
          const daytime = (hours.length ? hours : placeholderHours(iso)).filter(
            (hour) => hour.hour >= 6 && hour.hour <= 21,
          );
          const planLabel =
            events.length === 0 ? "Nothing scheduled" : example ? `${events.length} example plans` : `${events.length} plans`;
          return (
            <li key={iso}>
              <button
                type="button"
                className={`week-card${iso === selected ? " is-selected" : ""}`}
                onClick={() => onOpen(iso)}
                aria-current={iso === selected ? "date" : undefined}
              >
                <span className="week-card-head">
                  <span className="week-name">
                    <strong>{formatWeekdayShort(iso)}</strong>
                    <span className="week-date">{formatLongDate(iso).replace(/^[^,]+, /, "")}</span>
                    {iso === today ? <span className="today-tag">Today</span> : null}
                  </span>
                  <span className="plan-count">{planLabel}</span>
                </span>
                <span className="week-story">
                  {story.temp} {story.rain}
                </span>
                <span className="strip" aria-hidden="true">
                  {daytime.map((hour) => {
                    const temp = hour.temperature;
                    const pop = Math.max(0, Math.min(100, hour.precipProbability ?? 0));
                    const height = temp == null ? 18 : Math.max(24, Math.min(100, ((temp - 35) / 60) * 100));
                    const color = temp == null ? "#d9d0c3" : tempColor(temp);
                    return (
                      <i
                        key={hour.hour}
                        data-event={planned.has(hour.hour) ? "1" : "0"}
                        style={{
                          height: `${height}%`,
                          background: `linear-gradient(to top, #1a6294 ${pop}%, ${color} ${pop}%)`,
                        }}
                      />
                    );
                  })}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function placeholderHours(iso: string): HourPoint[] {
  return Array.from({ length: 24 }, (_, hour) => ({
    iso,
    hour,
    temperature: null,
    precipProbability: null,
    precipInches: null,
    weatherCode: null,
  }));
}
