/**
 * Presentation helpers for the sessions panel. User-agent strings and
 * timestamps are untrusted or provider-supplied; they never identify a
 * session and are never treated as credentials.
 */

/**
 * Concise human-readable browser/platform fallback derived from an
 * untrusted user-agent string. Returns an empty string when nothing
 * recognizable is present; callers supply their own "unknown" wording.
 * Ordered so branded engines win over the generic tokens they contain
 * (Edge/Opera/Samsung before Chrome, iOS variants before Safari).
 */
export function describeUserAgent(userAgent: string | null | undefined): string {
  const agent = userAgent ?? "";
  const platform = /iPhone|iPad|iPod/i.test(agent) ? "iOS"
    : /Android/i.test(agent) ? "Android"
    : /Windows/i.test(agent) ? "Windows"
    : /Macintosh|Mac OS X/i.test(agent) ? "macOS"
    : /CrOS/i.test(agent) ? "ChromeOS"
    : /Linux/i.test(agent) ? "Linux" : "";
  const browser = /Edg(?:A|iOS)?\//i.test(agent) ? "Edge"
    : /OPR\/|OPiOS\//i.test(agent) ? "Opera"
    : /SamsungBrowser\//i.test(agent) ? "Samsung Internet"
    : /Firefox\/|FxiOS\//i.test(agent) ? "Firefox"
    : /Chrome\/|CriOS\//i.test(agent) ? "Chrome"
    : /Safari\//i.test(agent) ? "Safari" : "";
  return browser && platform ? `${browser} on ${platform}`
    : browser || platform;
}

/** True when the application supplied a usable device label. */
export function hasDeviceLabel(deviceLabel: string | undefined): boolean {
  return deviceLabel !== undefined && deviceLabel.trim() !== "";
}

/** Row heading: explicit application labels win verbatim, then the
 * concise user-agent fallback, then the generic unknown-device label. */
export function sessionHeading(
  deviceLabel: string | undefined,
  userAgent: string | null | undefined,
): string {
  if (hasDeviceLabel(deviceLabel)) return deviceLabel as string;
  return describeUserAgent(userAgent) || "Unknown device";
}

const ZONED_ISO_TIMESTAMP = /^(?:\d{4}|[+-]\d{6})-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i;
const MONTH_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

/**
 * Display timestamp for a <time> element. The machine-readable ISO value
 * belongs on the element's dateTime attribute; this renders a clear
 * timezone: deterministic UTC until a local formatter is available
 * (SSR-safe initial rendering), then the viewer's own timezone. Invalid
 * values and date strings without an explicit timezone stay unchanged.
 */
export function formatSessionTimestamp(
  iso: string,
  localFormatter: Intl.DateTimeFormat | null,
): string {
  // Parsing a zone-less date-time would silently use the host's timezone.
  if (!ZONED_ISO_TIMESTAMP.test(iso)) return iso;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  if (localFormatter) {
    try {
      return localFormatter.format(date);
    } catch {
      // Deterministic rendering below stays safe when formatting fails.
    }
  }
  const month = MONTH_LABELS[date.getUTCMonth()];
  const day = date.getUTCDate();
  const year = date.getUTCFullYear();
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  return `${month} ${day}, ${year} ${hours}:${minutes} UTC`;
}
