import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarSheet, PlaceSheet } from "./components/Sheets";
import { Chevron, RefreshIcon } from "./components/Icons";
import { DayView } from "./components/DayView";
import { WeekView } from "./components/WeekView";
import { loadCalendar as fetchCalendarFeed } from "./lib/calendarFetch";
import { demoEvents } from "./lib/demo";
import { eventsBetween } from "./lib/ics";
import { describeDay } from "./lib/story";
import {
  clearCalendar,
  dismissInstallHint,
  loadCalendar as loadSavedCalendar,
  loadForecast,
  loadInstallDismissed,
  loadPlaceChoice,
  loadRecent,
  loadTextSize,
  saveCalendar,
  saveCurrentPlace,
  saveForecast,
  savePinnedPlace,
  saveTextSize,
  type SavedCalendar,
  type TextSize,
} from "./lib/storage";
import {
  addISODays,
  dayStart,
  formatLongDate,
  formatShortDate,
  formatUpdated,
  formatWeekdayShort,
  formatWeekTitle,
  startOfWeekISO,
  todayISO,
} from "./lib/time";
import { DEFAULT_PLACE, placeLabel, type CalendarEvent, type Place } from "./lib/types";
import { dayHigh, dayIsRainy, fetchForecast, hoursOn } from "./lib/weather";
import { requestCoordinates, reverseGeocode } from "./lib/location";

const SIZES: TextSize[] = ["small", "medium", "large"];
const SIZE_LABEL: Record<TextSize, string> = { small: "Small", medium: "Medium", large: "Large" };

function readName(ics: string, zone: string): string {
  const today = todayISO(zone);
  return eventsBetween(ics, dayStart(today, zone), dayStart(addISODays(today, 7), zone), zone).name;
}

export function App() {
  const initialPlace = loadPlaceChoice();
  const [place, setPlace] = useState<Place>(initialPlace.place);
  const [placeMode, setPlaceMode] = useState(initialPlace.mode);
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const [locateTick, setLocateTick] = useState(0);
  const [recent, setRecent] = useState(loadRecent);
  const [textSize, setTextSize] = useState<TextSize>(loadTextSize);
  const [view, setView] = useState<"day" | "week">("day");
  const [day, setDay] = useState(() => todayISO(initialPlace.place.timezone));
  const [now, setNow] = useState(() => new Date());
  const [forecast, setForecast] = useState(() => loadForecast(initialPlace.place.id));
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [calendar, setCalendar] = useState<SavedCalendar | null>(loadSavedCalendar);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [sheet, setSheet] = useState<"place" | "calendar" | null>(null);
  const [installHidden, setInstallHidden] = useState(loadInstallDismissed);
  const [standalone, setStandalone] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const didOpenScroll = useRef(false);

  const zone = place.timezone;
  const today = todayISO(zone);
  const weekStart = startOfWeekISO(day);
  const weekDays = Array.from({ length: 7 }, (_, index) => addISODays(weekStart, index));

  useEffect(() => {
    document.documentElement.dataset.text = textSize;
    saveTextSize(textSize);
  }, [textSize]);

  useEffect(() => {
    if (placeMode !== "current") return;
    let cancelled = false;
    const zoneBefore = place.timezone;
    const dayBefore = todayISO(zoneBefore);
    (async () => {
      const coords = await requestCoordinates(typeof navigator === "undefined" ? undefined : navigator.geolocation);
      if (cancelled) return;
      if (!coords) {
        setPlace(DEFAULT_PLACE);
        setDay((current) => (current === dayBefore ? todayISO(DEFAULT_PLACE.timezone) : current));
        saveCurrentPlace(DEFAULT_PLACE);
        setLocationNote("Showing The Villages because this phone did not share its location.");
        return;
      }
      const named = await reverseGeocode(coords.latitude, coords.longitude);
      if (cancelled) return;
      setPlace(named);
      setDay((current) => (current === dayBefore ? todayISO(named.timezone) : current));
      saveCurrentPlace(named);
      setLocationNote(null);
    })();
    return () => {
      cancelled = true;
    };
    // Refresh only when she asks to follow the phone, not when the resolved place changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeMode, locateTick]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    const nav = navigator as Navigator & { standalone?: boolean };
    setStandalone(
      nav.standalone === true || window.matchMedia("(display-mode: standalone)").matches,
    );
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!sheet) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSheet(null);
    };
    document.body.classList.add("sheet-open");
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.classList.remove("sheet-open");
      window.removeEventListener("keydown", onKey);
    };
  }, [sheet]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (sheet) return;
      setDay((current) => addISODays(current, (view === "week" ? 7 : 1) * (event.key === "ArrowLeft" ? -1 : 1)));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet, view]);

  useEffect(() => {
    const cached = loadForecast(place.id);
    setForecast(cached);
    const controller = new AbortController();
    setWeatherLoading(true);
    fetchForecast(place, controller.signal)
      .then((next) => {
        setForecast(next);
        saveForecast(next);
        setWeatherError(null);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setWeatherError(
          cached
            ? "Could not refresh the forecast. Showing the copy saved on this phone."
            : "The forecast did not load. Check your connection and try again.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setWeatherLoading(false);
      });
    return () => controller.abort();
  }, [place, refreshTick]);

  useEffect(() => {
    if (!calendar?.url || calendar.pasted) return;
    const url = calendar.url;
    let cancelled = false;
    setCalendarLoading(true);
    fetchCalendarFeed(url)
      .then((loaded) => {
        if (cancelled) return;
        let name = loaded.sourceLabel;
        try {
          name = readName(loaded.text, zone) || loaded.sourceLabel;
        } catch {
          name = loaded.sourceLabel;
        }
        const next: SavedCalendar = {
          url,
          pasted: false,
          ics: loaded.text,
          name,
          sourceLabel: loaded.sourceLabel,
          viaRelay: loaded.viaRelay,
          fetchedAt: Date.now(),
        };
        setCalendar(next);
        saveCalendar(next);
        setCalendarError(null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setCalendarError(
          error instanceof Error
            ? error.message
            : "Could not refresh the calendar. Showing the copy saved on this phone.",
        );
      })
      .finally(() => {
        if (!cancelled) setCalendarLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // Refresh when the saved link changes, not on every calendar rewrite.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calendar?.url, refreshTick, zone]);

  const parsed = useMemo(() => {
    if (!calendar) return null;
    try {
      return {
        ...eventsBetween(
          calendar.ics,
          dayStart(weekStart, zone),
          dayStart(addISODays(weekStart, 7), zone),
          zone,
        ),
        error: false as const,
      };
    } catch {
      return { name: calendar.name, events: [] as CalendarEvent[], error: true as const };
    }
  }, [calendar, weekStart, zone]);

  const example = !calendar;
  const eventsFor = (iso: string): CalendarEvent[] => {
    if (!calendar || parsed?.error) return calendar ? [] : demoEvents(iso, zone);
    const start = dayStart(iso, zone);
    const end = dayStart(addISODays(iso, 1), zone);
    return parsed?.events.filter((event) => event.start < end && event.end > start) ?? [];
  };

  const selectedHours = hoursOn(forecast, day);

  useEffect(() => {
    const header = document.querySelector(".top");
    if (!header) return;
    const apply = () => {
      document.documentElement.style.setProperty("--header-h", `${header.getBoundingClientRect().height}px`);
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(header);
    return () => observer.disconnect();
  }, [view, textSize, day]);

  useEffect(() => {
    if (didOpenScroll.current || view !== "day" || day !== today) return;
    const el = document.getElementById("now-hour");
    if (!el) return;
    didOpenScroll.current = true;
    el.scrollIntoView({ block: "start" });
  }, [view, day, today, selectedHours.length]);

  const story = selectedHours.length
    ? describeDay(selectedHours)
    : {
        temp: weatherLoading ? "Loading the forecast…" : "Forecast is not available for this day.",
        rain: "",
        rainy: false,
      };

  function shift(direction: -1 | 1) {
    setDay((current) => addISODays(current, (view === "week" ? 7 : 1) * direction));
  }

  function choosePlace(next: Place) {
    savePinnedPlace(next);
    setPlaceMode("pinned");
    setPlace(next);
    setRecent(loadRecent());
    setLocationNote(null);
    setDay(todayISO(next.timezone));
    setView("day");
    setSheet(null);
  }

  function useCurrentLocation() {
    setPlaceMode("current");
    setLocateTick((value) => value + 1);
    setView("day");
    setSheet(null);
  }

  async function saveLink(url: string) {
    const loaded = await fetchCalendarFeed(url);
    let name = loaded.sourceLabel;
    try {
      name = readName(loaded.text, zone) || name;
    } catch {
      throw new Error("That calendar could not be read.");
    }
    const next: SavedCalendar = {
      url,
      pasted: false,
      ics: loaded.text,
      name,
      sourceLabel: loaded.sourceLabel,
      viaRelay: loaded.viaRelay,
      fetchedAt: Date.now(),
    };
    setCalendar(next);
    saveCalendar(next);
    setCalendarError(null);
    setSheet(null);
  }

  function saveText(ics: string, label: string) {
    let name = label;
    try {
      name = readName(ics, zone) || label;
    } catch {
      throw new Error("That calendar could not be read.");
    }
    const next: SavedCalendar = {
      url: null,
      pasted: true,
      ics,
      name,
      sourceLabel: label,
      viaRelay: false,
      fetchedAt: Date.now(),
    };
    setCalendar(next);
    saveCalendar(next);
    setCalendarError(null);
    setSheet(null);
  }

  const heading = view === "day" ? formatShortDate(day) : formatWeekTitle(weekStart);
  const showInstall = !standalone && !installHidden;

  return (
    <div className="app">
      <header className="top">
        <div className="top-row">
          <p className="brand">Dayline</p>
          <button
            type="button"
            className="place"
            title={placeLabel(place)}
            aria-label={`Change location, ${placeLabel(place)}`}
            onClick={() => setSheet("place")}
          >
            {place.name}
          </button>
          <div className="tools">
            <button type="button" className="tool" onClick={() => (day === today ? scrollToNow() : setDay(today))}>
              {day === today ? "Now" : "Today"}
            </button>
            <button
              type="button"
              className="tool text-tool"
              aria-label={`Text size ${SIZE_LABEL[textSize]}. Activate for the next size.`}
              onClick={() => setTextSize((current) => SIZES[(SIZES.indexOf(current) + 1) % SIZES.length])}
            >
              {SIZE_LABEL[textSize]}
            </button>
            <button
              type="button"
              className="tool icon-tool"
              aria-label="Refresh forecast and calendar"
              onClick={() => setRefreshTick((value) => value + 1)}
            >
              <RefreshIcon />
            </button>
          </div>
        </div>
        <div className="date-row">
          <button type="button" className="tool icon-tool nav-prev" aria-label={view === "week" ? "Previous week" : "Previous day"} onClick={() => shift(-1)}>
            <Chevron dir="left" />
          </button>
          <h1>
            {view === "day" && day === today ? <span className="today-word">Today</span> : null}
            <span>{heading}</span>
          </h1>
          <div className="segment" role="group" aria-label="Choose a view">
            <button type="button" aria-pressed={view === "day"} onClick={() => setView("day")}>
              Day
            </button>
            <button type="button" aria-pressed={view === "week"} onClick={() => setView("week")}>
              Week
            </button>
          </div>
          <button type="button" className="tool icon-tool nav-next" aria-label={view === "week" ? "Next week" : "Next day"} onClick={() => shift(1)}>
            <Chevron dir="right" />
          </button>
        </div>
        <nav className="weekstrip" aria-label="Days this week">
          {weekDays.map((iso) => {
            const hours = hoursOn(forecast, iso);
            const rainy = dayIsRainy(hours);
            const high = dayHigh(hours);
            const plans = eventsFor(iso).length;
            return (
              <button
                key={iso}
                type="button"
                className={iso === today ? "is-today" : undefined}
                aria-current={iso === day ? "date" : undefined}
                aria-label={`${formatLongDate(iso)}${rainy ? ", rain likely" : ""}${plans ? `, ${plans} plans` : ""}`}
                onClick={() => {
                  setDay(iso);
                  setView("day");
                }}
              >
                <span className="wk">{formatWeekdayShort(iso)}</span>
                <span className="num">{Number(iso.slice(8))}</span>
                <span className="meta">
                  {rainy ? <span className="drop" /> : null}
                  {high != null ? <span>{high}°</span> : null}
                </span>
              </button>
            );
          })}
        </nav>
      </header>

      <main>
        {view === "day" ? (
          <p className={`story${story.rainy ? " is-rainy" : ""}`} aria-live="polite">
            <span>{story.temp}</span>
            {story.rain ? <span className="story-rain">{story.rain}</span> : null}
          </p>
        ) : null}

        {example ? (
          <section className="example-banner">
            <p className="kicker">Example schedule</p>
            <p>These sample plans show how a day looks. They are not from your calendar.</p>
            <button type="button" className="btn" onClick={() => setSheet("calendar")}>
              Add my calendar
            </button>
          </section>
        ) : null}

        {parsed?.error ? (
          <section className="example-banner">
            <p>The saved calendar could not be read. Remove it and add the link again.</p>
            <button type="button" className="btn" onClick={() => setSheet("calendar")}>
              Calendar setup
            </button>
          </section>
        ) : null}

        {view === "day" ? (
          <DayView iso={day} zone={zone} hours={selectedHours} events={eventsFor(day)} example={example} now={now} />
        ) : (
          <WeekView
            days={weekDays}
            selected={day}
            today={today}
            zone={zone}
            hoursFor={(iso) => hoursOn(forecast, iso)}
            eventsFor={eventsFor}
            example={example}
            onOpen={(iso) => {
              setDay(iso);
              setView("day");
            }}
          />
        )}

        <footer>
          <p>
            {weatherLoading
              ? "Updating the forecast…"
              : forecast
                ? `Forecast updated ${formatUpdated(forecast.fetchedAt, zone)}.`
                : "Forecast not loaded yet."}
            {calendarLoading ? " Updating the calendar…" : ""}
          </p>
          {weatherError ? <p>{weatherError}</p> : null}
          {calendarError ? <p>{calendarError}</p> : null}
          <p>
            Weather from{" "}
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              Open-Meteo
            </a>
            . {example ? "The plans on this screen are examples." : "Your calendar stays on this phone."}
          </p>
          {showInstall ? (
            <div className="install">
              <p>To keep Dayline on your Home Screen, tap Share in Safari, then Add to Home Screen.</p>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  dismissInstallHint();
                  setInstallHidden(true);
                }}
              >
                Dismiss
              </button>
            </div>
          ) : null}
          <button type="button" className="text-button" onClick={() => setSheet("calendar")}>
            {calendar ? "Calendar settings" : "Add my calendar"}
          </button>
        </footer>
      </main>

      {sheet === "place" ? (
        <PlaceSheet
          current={place}
          recent={recent}
          usingCurrent={placeMode === "current"}
          locationNote={locationNote}
          onUseCurrent={useCurrentLocation}
          onChoose={choosePlace}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet === "calendar" ? (
        <CalendarSheet
          connectedName={calendar?.name ?? ""}
          sourceLabel={calendar?.sourceLabel ?? ""}
          viaRelay={calendar?.viaRelay ?? false}
          updatedAt={calendar?.fetchedAt ?? null}
          zone={zone}
          error={calendarError}
          busy={calendarLoading}
          onSaveLink={saveLink}
          onSaveText={saveText}
          onRemove={() => {
            clearCalendar();
            setCalendar(null);
            setCalendarError(null);
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </div>
  );
}

function scrollToNow() {
  document.getElementById("now-hour")?.scrollIntoView({ behavior: "smooth", block: "start" });
}
