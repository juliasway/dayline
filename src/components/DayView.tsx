import { useState } from "react";
import type { CalendarEvent, HourPoint } from "../lib/types";
import { buildDay } from "../lib/view";
import { WeatherGlyph } from "./Icons";

export function DayView({
  iso,
  zone,
  hours,
  events,
  example,
  now,
}: {
  iso: string;
  zone: string;
  hours: HourPoint[];
  events: CalendarEvent[];
  example: boolean;
  now: Date;
}) {
  const [showOvernight, setShowOvernight] = useState(false);
  const built = buildDay({ iso, zone, hours, events, example, showOvernight, now });
  const timedCount = events.filter((event) => !event.allDay).length;

  return (
    <div className="day">
      {built.allDay.length > 0 ? (
        <section className="all-day" aria-label="All day">
          <h2>All day</h2>
          <ul>
            {built.allDay.map((event) => (
              <li key={event.id}>
                {example ? <span className="kicker">Example</span> : null}
                <strong>{event.summary}</strong>
                {event.location ? <span className="where">{event.location}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!example && timedCount === 0 && built.allDay.length === 0 ? (
        <p className="empty-day">Nothing scheduled this day.</p>
      ) : null}

      <div className="hours">
        {built.rows.map((row) => (
          <article
            key={row.hour}
            id={row.isNow ? "now-hour" : undefined}
            className={`hour${row.rainy ? " is-rainy" : ""}${row.isNow ? " is-now" : ""}`}
            style={{ ["--temp-color" as string]: row.tempColor }}
            aria-label={`${row.timeLabel}, ${row.temperatureLabel === "—" ? "no temperature yet" : `${row.temperatureLabel.replace("°", "")} degrees`}, ${row.condition}, ${row.rainLine}. ${[...row.starting, ...row.continuing].map((event) => event.summary).join(", ")}`}
          >
            <div className="rail">
              <div className="rail-top">
                <p className="hour-label">
                  {row.timeLabel}
                  {row.isNow ? <span className="now-pill">Now</span> : null}
                </p>
                <p className="temp">{row.temperatureLabel}</p>
              </div>
              {row.condition ? (
                <p className="condition">
                  <WeatherGlyph kind={row.kind} />
                  <span>{row.condition}</span>
                </p>
              ) : null}
              <div className="rain-track" aria-hidden="true">
                <span className="rain-fill" style={{ width: `${row.meter}%` }} />
              </div>
              <p className="rain-line">{row.rainLine}</p>
            </div>
            <div className="slot">
              {row.starting.map((event) => (
                <div className="event" key={event.key}>
                  {event.example ? <p className="kicker">Example</p> : null}
                  <h2>{event.summary}</h2>
                  <p className="when">{event.timeLabel}</p>
                  {event.location ? (
                    <a
                      className="where"
                      href={`https://maps.apple.com/?q=${encodeURIComponent(event.location)}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {event.location}
                    </a>
                  ) : null}
                </div>
              ))}
              {row.continuing.map((event) => (
                <p className="continues" key={`${event.key}-cont`}>
                  {event.summary} continues
                  <span>{event.timeLabel}</span>
                </p>
              ))}
            </div>
          </article>
        ))}
      </div>

      <button type="button" className="text-button" onClick={() => setShowOvernight((value) => !value)}>
        {showOvernight ? "Hide overnight hours" : "Show early morning and late night"}
      </button>
    </div>
  );
}
