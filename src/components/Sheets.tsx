import { useEffect, useId, useState } from "react";
import { extractCalendarInput } from "../lib/calendarUrl";
import { assertIcsText } from "../lib/calendarFetch";
import { placeLabel, type Place, DEFAULT_PLACE } from "../lib/types";
import { searchPlaces } from "../lib/weather";
import { formatUpdated } from "../lib/time";

export function PlaceSheet({
  current,
  recent,
  usingCurrent,
  locationNote,
  onUseCurrent,
  onChoose,
  onClose,
}: {
  current: Place;
  recent: Place[];
  usingCurrent: boolean;
  locationNote: string | null;
  onUseCurrent: () => void;
  onChoose: (place: Place) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [status, setStatus] = useState("");

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setStatus("");
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setStatus("Searching…");
      searchPlaces(trimmed, ctrl.signal)
        .then((places) => {
          setResults(places);
          setStatus(places.length ? "" : "No places found. Try a city name.");
        })
        .catch((error) => {
          if (ctrl.signal.aborted) return;
          setResults([]);
          setStatus(error instanceof Error ? error.message : "Place search did not load.");
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query]);

  const choices = [
    DEFAULT_PLACE,
    ...recent.filter((place) => place.id !== DEFAULT_PLACE.id && place.id !== current.id),
  ];

  return (
    <div className="backdrop" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-bar">
          <h2 id={titleId}>Location</h2>
          <button type="button" className="text-button" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="sheet-lead">Temperatures are in °F. Rain is in inches. The forecast follows the place you pick. Dayline remembers your location, so it only asks your phone when you tap Update location.</p>
        <ul className="choice-list">
          <li>
            <button type="button" onClick={onUseCurrent} aria-current={usingCurrent ? "true" : undefined}>
              <strong>Update location</strong>
              {usingCurrent ? <span>On</span> : null}
            </button>
          </li>
        </ul>
        {locationNote ? <p className="sheet-status">{locationNote}</p> : null}
        <label className="field">
          <span>Search for a city</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="City name"
            autoComplete="off"
            enterKeyHint="search"
          />
        </label>
        {status ? <p className="sheet-status">{status}</p> : null}
        <ul className="choice-list">
          {(results.length ? results : choices).map((place) => (
            <li key={place.id}>
              <button type="button" onClick={() => onChoose(place)} aria-current={place.id === current.id ? "true" : undefined}>
                <strong>{placeLabel(place)}</strong>
                {place.id === current.id ? <span>Current</span> : null}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export interface ConnectedCalendar {
  id: string;
  name: string;
  sourceLabel: string;
  viaRelay: boolean;
  updatedAt: number | null;
}

export function CalendarSheet({
  calendars,
  zone,
  error,
  busy,
  onSaveLink,
  onSaveText,
  onRemove,
  onClose,
}: {
  calendars: ConnectedCalendar[];
  zone: string;
  error: string | null;
  busy: boolean;
  onSaveLink: (url: string) => Promise<void>;
  onSaveText: (ics: string, label: string) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const [value, setValue] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const connected = calendars.length > 0;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function save() {
    setLocalError(null);
    const found = extractCalendarInput(value);
    if (found.kind === "invalid") {
      setLocalError("Paste the webcal:// or https:// link from Calendar.");
      return;
    }
    if (found.kind === "ics") {
      try {
        onSaveText(assertIcsText(found.text), "Pasted calendar");
        setValue("");
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : "That calendar could not be read.");
      }
      return;
    }
    try {
      await onSaveLink(found.url);
      setValue("");
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "The calendar did not load.");
    }
  }

  return (
    <div className="backdrop" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-bar">
          <h2 id={titleId}>{connected ? "Calendars" : "Calendar"}</h2>
          <button type="button" className="text-button" onClick={onClose}>
            Close
          </button>
        </div>

        {connected ? (
          <ul className="connected-list" aria-label="Connected calendars">
            {calendars.map((item) => (
              <li key={item.id} className="connected">
                <p>
                  <strong>{item.name || "Calendar connected"}</strong>
                  <span>
                    {item.sourceLabel}
                    {item.updatedAt ? ` · updated ${formatUpdated(item.updatedAt, zone)}` : ""}
                  </span>
                </p>
                {item.viaRelay ? (
                  <p className="relay-note">
                    Loaded through a public helper site, because the calendar site does not share directly with websites.
                  </p>
                ) : null}
                {confirmRemove === item.id ? (
                  <div className="remove-confirm">
                    <button type="button" className="btn danger" onClick={() => { onRemove(item.id); setConfirmRemove(null); }}>
                      Yes, remove {item.name || "this calendar"}
                    </button>
                    <button type="button" className="text-button" onClick={() => setConfirmRemove(null)}>
                      Keep it
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="text-button danger-text"
                    aria-label={`Remove ${item.name || "this calendar"}`}
                    onClick={() => setConfirmRemove(item.id)}
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="sheet-lead">
            A website cannot open the Calendar app on your iPhone. Paste a read-only link once, and Dayline remembers it
            on this phone.
          </p>
        )}

        {connected ? (
          <p className="sheet-lead">
            Add another calendar, such as a calendar you share with someone, and its events appear alongside the ones
            already here.
          </p>
        ) : null}

        <details className="howto" open={!connected}>
          <summary>How to get an iCloud link</summary>
          <ol>
            <li>Open the Calendar app.</li>
            <li>Tap Calendars.</li>
            <li>Tap the info button next to the calendar you want.</li>
            <li>Turn on Public Calendar.</li>
            <li>Tap Share Link, then Copy.</li>
            <li>Paste the link below.</li>
          </ol>
          <p>
            Each calendar has its own link. If a calendar was shared with you by someone else and you do not see Public
            Calendar, the person who owns it can turn it on and send you the link.
          </p>
        </details>
        <details className="howto">
          <summary>Google Calendar</summary>
          <ol>
            <li>On a computer, open Google Calendar settings.</li>
            <li>Select the calendar, then find Integrate calendar.</li>
            <li>Copy the public iCal address. If the calendar is not public, copy the secret iCal address instead.</li>
            <li>Paste it below.</li>
          </ol>
        </details>

        <p className="privacy">
          The link is saved only on this phone. If the calendar site blocks websites, Dayline asks a public helper
          (cors.dev or corsproxy.net) to fetch it, so that site sees the link. A calendar file stays on the phone and
          is not sent anywhere.
        </p>

        <label className="field">
          <span>{connected ? "Add a calendar link" : "Calendar link"}</span>
          <input
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="webcal:// or https://"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            inputMode="url"
          />
        </label>
        {localError || error ? <p className="form-error">{localError || error}</p> : null}
        <button type="button" className="btn" onClick={() => void save()} disabled={busy || !value.trim()}>
          {busy ? "Loading calendar…" : connected ? "Add calendar" : "Save calendar"}
        </button>

        <label className="btn secondary file-btn">
          {connected ? "Add a calendar file" : "Choose a calendar file"}
          <input
            type="file"
            accept=".ics,text/calendar,text/plain"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              file
                .text()
                .then((text) => {
                  onSaveText(assertIcsText(text), file.name || "Calendar file");
                })
                .catch((err) => {
                  setLocalError(err instanceof Error ? err.message : "That file could not be read.");
                });
              event.target.value = "";
            }}
          />
        </label>
      </div>
    </div>
  );
}
