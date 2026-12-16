import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CalendarSheet, PlaceSheet } from "./components/Sheets";
import { Chevron, PlusIcon, RefreshIcon } from "./components/Icons";
import { DayView } from "./components/DayView";
import { PullToRefresh } from "./components/PullToRefresh";
import { AddEventSheet, EventDetailSheet, draftForHour, type EventDraft } from "./components/EventSheets";
import { WeekView } from "./components/WeekView";
import { loadCalendar as fetchCalendarFeed } from "./lib/calendarFetch";
import { eventsBetween } from "./lib/ics";
import { describeDay } from "./lib/story";
import { scheduleEvents } from "./lib/view";
import { handoffIcs, icsForStored, mergeEvents, newEventUid, storedToEvent, type StoredEvent } from "./lib/eventFile";
import {
  clearAllCalendars,
  deleteCalendarData,
  dismissInstallHint,
  loadCalendars,
  loadForecast,
  forgetLocalEvent,
  hydrateCalendarsIcs,
  loadInstallDismissed,
  loadLocalEvents,
  loadPlaceChoice,
  loadLocationFix,
  locationAskedBefore,
  markLocationAsked,
  saveLocationFix,
  loadRecent,
  loadTextSize,
  newCalendarId,
  saveCalendars,
  saveCurrentPlace,
  saveForecast,
  rememberLocalEvent,
  savePinnedPlace,
  saveTextSize,
  shouldRefreshCalendar,
  type SavedCalendarEntry,
  type TextSize,
} from "./lib/storage";
import {
  addISODays,
  dayStart,
  formatLongDate,
  zonedToUtc,
  formatShortDate,
  formatUpdated,
  formatWeekdayShort,
  formatWeekTitle,
  startOfWeekISO,
  todayISO,
} from "./lib/time";
import { DEFAULT_PLACE, placeLabel, type CalendarEvent, type Place } from "./lib/types";
import { dayHigh, dayIsRainy, fetchForecast, hoursOn } from "./lib/weather";
import { decideLaunchLocation, readGeolocationPermission, requestCoordinates, reverseGeocode } from "./lib/location";

const SIZES: TextSize[] = ["small", "medium", "large"];
const SIZE_LABEL: Record<TextSize, string> = { small: "Small", medium: "Medium", large: "Large" };

function readName(ics: string, zone: string): string {
  const today = todayISO(zone);
  return eventsBetween(ics, dayStart(today, zone), dayStart(addISODays(today, 7), zone), zone).name;
}

export function App() {
  const initialPlace = (() => {
    const choice = loadPlaceChoice();
    if (choice.mode !== "current") return choice;
    const fix = loadLocationFix();
    return fix ? { mode: choice.mode, place: fix.place } : choice;
  })();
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
  const [calendars, setCalendarsState] = useState<SavedCalendarEntry[]>(loadCalendars);
  const calendarsRef = useRef<SavedCalendarEntry[]>(calendars);
  const setCalendars = (next: SavedCalendarEntry[]) => {
    calendarsRef.current = next;
    setCalendarsState(next);
  };
  const calendar = calendars.length ? calendars[0] : null;
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [sheet, setSheet] = useState<"place" | "calendar" | null>(null);
  const [localEvents, setLocalEvents] = useState<StoredEvent[]>(loadLocalEvents);
  const [addDraft, setAddDraft] = useState<EventDraft | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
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

  const locateRequest = useRef(0);

  async function locateNow(manual: boolean) {
    const request = ++locateRequest.current;
    const zoneBefore = place.timezone;
    const dayBefore = todayISO(zoneBefore);
    markLocationAsked();
    const coords = await requestCoordinates(typeof navigator === "undefined" ? undefined : navigator.geolocation);
    if (request !== locateRequest.current) return;
    if (!coords) {
      const fix = loadLocationFix();
      if (fix) {
        setPlace(fix.place);
        setLocationNote(
          manual ? "This phone did not share its location. Still showing " + fix.place.name + "." : null,
        );
      } else {
        setPlace(DEFAULT_PLACE);
        setDay((current) => (current === dayBefore ? todayISO(DEFAULT_PLACE.timezone) : current));
        saveCurrentPlace(DEFAULT_PLACE);
        setLocationNote("Showing The Villages because this phone did not share its location.");
      }
      return;
    }
    const named = await reverseGeocode(coords.latitude, coords.longitude);
    if (request !== locateRequest.current) return;
    setPlace(named);
    setDay((current) => (current === dayBefore ? todayISO(named.timezone) : current));
    saveCurrentPlace(named);
    saveLocationFix(named);
    setLocationNote(null);
  }

  // On open: use the saved location right away, and only ask the phone in the cases
  // decideLaunchLocation allows, so she is not prompted every time.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const fix = loadLocationFix();
      const permission = await readGeolocationPermission();
      if (cancelled) return;
      const action = decideLaunchLocation({
        mode: placeMode,
        hasSavedFix: Boolean(fix),
        savedAt: fix ? fix.savedAt : null,
        askedBefore: locationAskedBefore(),
        permission,
        now: Date.now(),
      });
      if (action === "use-saved") return;
      await locateNow(false);
    })();
    return () => {
      cancelled = true;
    };
    // Only when the app opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (locateTick === 0 || placeMode !== "current") return;
    void locateNow(true);
    // Runs only when she taps Update location.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locateTick]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    const nav = navigator as Navigator & { standalone?: boolean };
    let displayStandalone = false;
    try {
      displayStandalone = window.matchMedia("(display-mode: standalone)").matches;
    } catch {
      displayStandalone = false;
    }
    const isStandalone = nav.standalone === true || displayStandalone;
    setStandalone(isStandalone);
    document.documentElement.classList.toggle("standalone", isStandalone);
    return () => {
      window.clearInterval(timer);
      document.documentElement.classList.remove("standalone");
    };
  }, []);

  useEffect(() => {
    if (!sheet && !addDraft && !selectedId) return;
    document.body.classList.add("sheet-open");
    return () => document.body.classList.remove("sheet-open");
  }, [sheet, addDraft, selectedId]);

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
    let cancelled = false;
    const snapshot = calendarsRef.current;
    hydrateCalendarsIcs(snapshot).then((found) => {
      if (cancelled || !found.size) return;
      const next = calendarsRef.current.map((entry) => {
        const ics = found.get(entry.id);
        if (!ics || entry.ics.includes("BEGIN:VCALENDAR")) return entry;
        return { ...entry, ics };
      });
      setCalendars(next);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const linkedKey = calendars
    .filter((entry) => shouldRefreshCalendar(entry) && entry.url)
    .map((entry) => `${entry.id}=${entry.url}`)
    .join("|");

  useEffect(() => {
    const linked = calendarsRef.current.filter((entry) => shouldRefreshCalendar(entry) && entry.url);
    if (!linked.length) return;
    let cancelled = false;
    setCalendarLoading(true);
    const failures: string[] = [];
    Promise.all(
      linked.map(async (entry) => {
        try {
          const loaded = await fetchCalendarFeed(entry.url!);
          let name = entry.name || loaded.sourceLabel;
          try {
            name = readName(loaded.text, zone) || name;
          } catch {
            /* Keep the saved name. */
          }
          return {
            id: entry.id,
            patch: {
              ics: loaded.text,
              name,
              sourceLabel: loaded.sourceLabel,
              viaRelay: loaded.viaRelay,
              fetchedAt: Date.now(),
            } as Partial<SavedCalendarEntry>,
          };
        } catch (error: unknown) {
          failures.push(
            `${entry.name || entry.sourceLabel || "A calendar"}: ${
              error instanceof Error ? error.message : "could not refresh. Showing the copy saved on this phone."
            }`,
          );
          return null;
        }
      }),
    )
      .then((results) => {
        if (cancelled) return;
        const patches = new Map(results.filter((item) => item != null).map((item) => [item!.id, item!.patch]));
        if (patches.size) {
          const next = calendarsRef.current.map((entry) =>
            patches.has(entry.id) ? { ...entry, ...patches.get(entry.id) } : entry,
          );
          setCalendars(next);
          saveCalendars(next);
        }
        setCalendarError(failures.length ? failures.join(" ") : null);
      })
      .finally(() => {
        if (!cancelled) setCalendarLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // Refresh when the saved links change, not on every calendar rewrite.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedKey, refreshTick, zone]);

  const parsed = useMemo(() => {
    if (!calendars.length) return null;
    const from = dayStart(weekStart, zone);
    const to = dayStart(addISODays(weekStart, 7), zone);
    const events: CalendarEvent[] = [];
    const seen = new Set<string>();
    let failures = 0;
    let tried = 0;
    for (const entry of calendars) {
      if (!entry.ics.includes("BEGIN:VCALENDAR")) continue;
      tried += 1;
      try {
        for (const event of eventsBetween(entry.ics, from, to, zone).events) {
          // The same event can appear on two calendars (for example an invite copied to a shared calendar).
          const dup = `${event.summary.trim().toLowerCase()}|${event.start.getTime()}|${event.end.getTime()}|${event.allDay}`;
          if (seen.has(dup)) continue;
          seen.add(dup);
          events.push({ ...event, id: `${entry.id}:${event.id}` });
        }
      } catch {
        failures += 1;
      }
    }
    events.sort((a, b) => a.start.getTime() - b.start.getTime() || a.summary.localeCompare(b.summary));
    return { name: calendars[0].name, events, error: tried > 0 && failures === tried };
  }, [calendars, weekStart, zone]);

  const eventsFor = (iso: string): CalendarEvent[] => {
    const start = dayStart(iso, zone);
    const end = dayStart(addISODays(iso, 1), zone);
    const overlaps = (event: CalendarEvent) => event.start < end && event.end > start;
    const synced = scheduleEvents(
      Boolean(calendar),
      Boolean(parsed?.error),
      (parsed?.events ?? []).filter(overlaps),
    );
    const local = localEvents.map(storedToEvent).filter(overlaps);
    return mergeEvents(synced, local);
  };

  const selectedHours = hoursOn(forecast, day);

  useLayoutEffect(() => {
    const header = document.querySelector(".top");
    if (!header) return;
    const apply = () => {
      const height = Math.ceil(header.getBoundingClientRect().height);
      if (height <= 0) return;
      document.documentElement.style.setProperty("--header-h", `${height}px`);
    };
    apply();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(apply);
    observer?.observe(header);
    return () => observer?.disconnect();
  }, [view, textSize, day, standalone]);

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

  function openAdd(hour: number | null) {
    setSelectedId(null);
    setSheet(null);
    setAddDraft(draftForHour(day, hour, now, zone));
  }

  function submitAdd(draft: EventDraft): string | null {
    if (!draft.summary) return "Add a title.";
    const [year, month, date] = draft.date.split("-").map(Number);
    if (!year || !month || !date) return "Choose a date.";
    let start: Date;
    let end: Date;
    if (draft.allDay) {
      start = dayStart(draft.date, zone);
      end = dayStart(addISODays(draft.date, 1), zone);
    } else {
      const [startHour, startMinute] = draft.startTime.split(":").map(Number);
      const [endHour, endMinute] = draft.endTime.split(":").map(Number);
      start = zonedToUtc(year, month, date, startHour || 0, startMinute || 0, 0, zone);
      end = zonedToUtc(year, month, date, endHour || 0, endMinute || 0, 0, zone);
      if (!(end.getTime() > start.getTime())) return "The end time needs to be after the start.";
    }
    const stored: StoredEvent = {
      uid: newEventUid(),
      summary: draft.summary,
      location: draft.location.trim(),
      notes: draft.notes.trim(),
      allDay: draft.allDay,
      start: start.toISOString(),
      end: end.toISOString(),
      timeZone: zone,
    };
    setLocalEvents(rememberLocalEvent(stored));
    handoffIcs(icsForStored(stored), "dayline-event.ics");
    setAddDraft(null);
    return null;
  }

  function selectedEvent(): CalendarEvent | null {
    if (!selectedId) return null;
    for (const iso of weekDays) {
      const found = eventsFor(iso).find((event) => event.id === selectedId);
      if (found) return found;
    }
    const stored = localEvents.find((event) => event.uid === selectedId);
    return stored ? storedToEvent(stored) : null;
  }

  const openEvent = selectedEvent();

  function choosePlace(next: Place) {
    locateRequest.current += 1;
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

  function addEntry(entry: SavedCalendarEntry) {
    const next = [...calendarsRef.current, entry];
    setCalendars(next);
    saveCalendars(next);
    setCalendarError(null);
  }

  async function saveLink(url: string) {
    if (calendarsRef.current.some((entry) => entry.url === url)) {
      throw new Error("That calendar is already added.");
    }
    const loaded = await fetchCalendarFeed(url);
    let name = loaded.sourceLabel;
    try {
      name = readName(loaded.text, zone) || name;
    } catch {
      throw new Error("That calendar could not be read.");
    }
    addEntry({
      id: calendarsRef.current.length ? newCalendarId() : "primary",
      url,
      pasted: false,
      ics: loaded.text,
      name,
      sourceLabel: loaded.sourceLabel,
      viaRelay: loaded.viaRelay,
      fetchedAt: Date.now(),
    });
  }

  function saveText(ics: string, label: string) {
    let name = label;
    try {
      name = readName(ics, zone) || label;
    } catch {
      throw new Error("That calendar could not be read.");
    }
    addEntry({
      id: calendarsRef.current.length ? newCalendarId() : "primary",
      url: null,
      pasted: true,
      ics,
      name,
      sourceLabel: label,
      viaRelay: false,
      fetchedAt: Date.now(),
    });
  }

  function removeOne(id: string) {
    const next = calendarsRef.current.filter((entry) => entry.id !== id);
    setCalendars(next);
    if (next.length) saveCalendars(next);
    else void clearAllCalendars([id]);
    void deleteCalendarData(id);
    setCalendarError(null);
  }

  const heading = view === "day" ? formatShortDate(day) : formatWeekTitle(weekStart);
  const showInstall = !standalone && !installHidden;

  return (
    <div className="app">
      <header className="top">
        <div className="status-shield" aria-hidden="true" />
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
            <button type="button" className="tool icon-tool" aria-label="Add event" onClick={() => openAdd(null)}>
              <PlusIcon />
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
      <PullToRefresh
        disabled={Boolean(sheet || addDraft || selectedId)}
        busy={weatherLoading || calendarLoading}
        onRefresh={() => setRefreshTick((value) => value + 1)}
      />

      <main>
        {view === "day" ? (
          <p className={`story${story.rainy ? " is-rainy" : ""}`} aria-live="polite">
            <span>{story.temp}</span>
            {story.rain ? <span className="story-rain">{story.rain}</span> : null}
          </p>
        ) : null}

        {!calendar ? (
          <p className="connect-prompt">
            <button type="button" className="text-button" onClick={() => setSheet("calendar")}>
              Connect a calendar
            </button>
          </p>
        ) : null}

        {parsed?.error ? (
          <p className="connect-prompt">
            <button type="button" className="text-button" onClick={() => setSheet("calendar")}>
              The saved calendar could not be read. Open calendar setup.
            </button>
          </p>
        ) : null}

        {view === "day" ? (
          <DayView
            iso={day}
            zone={zone}
            hours={selectedHours}
            events={eventsFor(day)}
            connected={Boolean(calendar)}
            now={now}
            onAddHour={(hour) => openAdd(hour)}
            onOpenEvent={(id) => {
              setAddDraft(null);
              setSelectedId(id);
            }}
          />
        ) : (
          <WeekView
            days={weekDays}
            selected={day}
            today={today}
            zone={zone}
            hoursFor={(iso) => hoursOn(forecast, iso)}
            eventsFor={eventsFor}
            onOpen={(iso) => {
              setDay(iso);
              setView("day");
            }}
            onOpenEvent={(id) => {
              setAddDraft(null);
              setSelectedId(id);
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
            .{calendar ? " Your calendar stays on this phone." : ""}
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
            {calendar ? "Calendar settings" : "Connect a calendar"}
          </button>
        </footer>
      </main>

      {addDraft ? <AddEventSheet draft={addDraft} onClose={() => setAddDraft(null)} onSubmit={submitAdd} /> : null}
      {openEvent ? (
        <EventDetailSheet
          event={openEvent}
          zone={zone}
          onClose={() => setSelectedId(null)}
          onDownload={() => {
            const stored = localEvents.find((item) => item.uid === openEvent.uid);
            if (stored) handoffIcs(icsForStored(stored), "dayline-event.ics");
          }}
          onRemove={() => {
            if (!openEvent.uid) return;
            setLocalEvents(forgetLocalEvent(openEvent.uid));
            setSelectedId(null);
          }}
        />
      ) : null}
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
          calendars={calendars.map((entry) => ({
            id: entry.id,
            name: entry.name,
            sourceLabel: entry.sourceLabel,
            viaRelay: entry.viaRelay,
            updatedAt: entry.fetchedAt || null,
          }))}
          zone={zone}
          error={calendarError}
          busy={calendarLoading}
          onSaveLink={saveLink}
          onSaveText={saveText}
          onRemove={removeOne}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </div>
  );
}

function scrollToNow() {
  document.getElementById("now-hour")?.scrollIntoView({ behavior: "smooth", block: "start" });
}
