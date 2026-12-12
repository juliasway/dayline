export function normalizeCalendarUrl(input: string): string {
  let url = input.trim();
  if (/^webcals?:\/\//i.test(url)) url = `https://${url.replace(/^webcals?:\/\//i, "")}`;
  return url;
}

export function extractCalendarInput(
  raw: string,
): { kind: "ics"; text: string } | { kind: "url"; url: string } | { kind: "invalid" } {
  const trimmed = raw.trim();
  if (trimmed.includes("BEGIN:VCALENDAR")) return { kind: "ics", text: trimmed };
  const match = trimmed.match(/webcals?:\/\/[^\s<>"]+|https?:\/\/[^\s<>"]+/i);
  if (!match) return { kind: "invalid" };
  const url = normalizeCalendarUrl(match[0].replace(/[),.;]+$/, ""));
  return { kind: "url", url };
}

function isPrivateIp(host: string): boolean {
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const n = ipv4.slice(1).map(Number);
    if (n.some((part) => part > 255)) return true;
    const [a, b] = n;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    return false;
  }
  const lower = host.toLowerCase();
  if (lower === "::1" || lower === "[::1]") return true;
  if (lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80")) return true;
  return false;
}

export function assertPublicCalendarUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("That link is not a full web address.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Use a link that starts with https:// or webcal://.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Remove any username or password from the link and try again.");
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localhost") ||
    isPrivateIp(host)
  ) {
    throw new Error("That link points at a private address. Use the public calendar link.");
  }
  return parsed;
}

export function calendarHostLabel(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes("icloud.com")) return "iCloud";
    if (host.includes("google.com")) return "Google Calendar";
    return host;
  } catch {
    return "calendar";
  }
}

export function relayUrls(target: string): string[] {
  return [`https://proxy.cors.dev/${target}`, `https://corsproxy.net/?u=${encodeURIComponent(target)}`];
}
