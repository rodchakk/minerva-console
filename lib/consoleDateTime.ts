/** Display-only timezone. Never rewrite stored timestamps or elapsed-time calculations. */
export const CONSOLE_TIME_ZONE = "America/Tegucigalpa";

export function consoleDateTimeFormatter(
  locale = "en-US",
  options: Intl.DateTimeFormatOptions = {
    year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric", second: "numeric",
  },
): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: CONSOLE_TIME_ZONE });
}

/** A date-only value is a civil calendar date, not a UTC instant. */
export function formatConsoleCalendarDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(date)
    : consoleDateTimeFormatter("en-US", { dateStyle: "medium" }).format(date);
}
