const EXPLICIT_TIMEZONE_RE = /(Z|[+-]\d{2}:?\d{2})$/i;
const HAS_CLOCK_RE = /[T ]\d{2}:\d{2}/;

/** Backend datetimes are stored as naive UTC; add the missing zone marker. */
export function parseApiDate(value: string): Date {
  const normalized =
    HAS_CLOCK_RE.test(value) && !EXPLICIT_TIMEZONE_RE.test(value)
      ? `${value}Z`
      : value;
  return new Date(normalized);
}
