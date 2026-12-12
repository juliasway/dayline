export function WeatherGlyph({
  kind,
  size = 22,
}: {
  kind: "sun" | "cloud" | "rain" | "storm" | "fog" | "snow" | "none";
  size?: number;
}) {
  if (kind === "none") return null;
  const common = { width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": true as const };
  if (kind === "sun") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="4" fill="currentColor" />
        <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.1 5.1l1.6 1.6M17.3 17.3l1.6 1.6M18.9 5.1l-1.6 1.6M6.7 17.3l-1.6 1.6" />
        </g>
      </svg>
    );
  }
  if (kind === "cloud" || kind === "fog") {
    return (
      <svg {...common}>
        <path
          fill="currentColor"
          d="M7 17h10a4 4 0 0 0 .4-8 5 5 0 0 0-9.6-1.4A3.5 3.5 0 0 0 7 17z"
        />
        {kind === "fog" ? (
          <g stroke="#14382b" strokeWidth="1.4" strokeLinecap="round">
            <path d="M8 19.5h8M9 21.5h6" />
          </g>
        ) : null}
      </svg>
    );
  }
  if (kind === "snow") {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M7 14h10a4 4 0 0 0 .4-8 5 5 0 0 0-9.6-1.4A3.5 3.5 0 0 0 7 14z" />
        <g fill="currentColor">
          <circle cx="9" cy="18" r="1" />
          <circle cx="13" cy="20" r="1" />
          <circle cx="16" cy="17.5" r="1" />
        </g>
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path fill="currentColor" d="M7 13h10a4 4 0 0 0 .4-8 5 5 0 0 0-9.6-1.4A3.5 3.5 0 0 0 7 13z" />
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <path d="M9 15.5v3M12 16.5v3M15 15.5v3" />
      </g>
      {kind === "storm" ? <path d="M11 15.5 9.5 19h2L10.5 22 14 17h-2l1-1.5z" fill="#14382b" /> : null}
    </svg>
  );
}

export function LightningIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M13.2 1.6 3.4 13.2h6.2l-1.1 9.2 10.2-12.4h-6.3l.8-8.4z"
        fill="#ffe56a"
        stroke="#3a2a08"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PlusIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d={dir === "left" ? "M14.5 5 8 12l6.5 7" : "M9.5 5 16 12l-6.5 7"}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function RefreshIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M20 12a8 8 0 1 1-2.2-5.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path d="M20 4v5h-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
