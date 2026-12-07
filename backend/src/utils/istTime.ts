const IST_TIMEZONE = 'Asia/Kolkata';

/**
 * Returns the current server instant (UTC Date).
 */
export function getServerNow(): Date {
  return new Date();
}

/**
 * Formats a Date into YYYY-MM-DD in IST (Asia/Kolkata),
 * independent of the server's OS timezone.
 */
export function getIstDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Returns the 24-hour clock hours (0-23) and minutes (0-59) in IST (Asia/Kolkata),
 * independent of the server's OS timezone.
 */
export function getIstHoursAndMinutes(date: Date = new Date()): { hours: number; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const hourPart = parts.find((p) => p.type === 'hour')?.value ?? '0';
  const minutePart = parts.find((p) => p.type === 'minute')?.value ?? '0';

  return {
    hours: parseInt(hourPart, 10),
    minutes: parseInt(minutePart, 10),
  };
}

/**
 * Returns the UTC Date representing 00:00:00.000 IST for the given instant's IST date.
 */
export function getIstStartOfDayUtc(date: Date = new Date()): Date {
  const istDate = getIstDateString(date);
  return new Date(`${istDate}T00:00:00.000+05:30`);
}
