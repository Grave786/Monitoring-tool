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

export function parseIstDateRange(
  fromInput?: string,
  toInput?: string,
  maxDays: number = 31
): { from: string; to: string; fromUtc: Date; toUtc: Date } {
  const todayIst = getIstDateString();
  const from = fromInput || todayIst;
  const to = toInput || fromInput || todayIst;

  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRegex.test(from) || !dateRegex.test(to)) {
    throw new Error('Dates must be in YYYY-MM-DD format.');
  }

  const fromUtc = new Date(`${from}T00:00:00.000+05:30`);
  const toUtc = new Date(`${to}T23:59:59.999+05:30`);

  if (Number.isNaN(fromUtc.getTime()) || Number.isNaN(toUtc.getTime())) {
    throw new Error('Invalid date provided.');
  }
  if (from > to) {
    throw new Error('"from" date must be less than or equal to "to" date.');
  }
  if (from > todayIst || to > todayIst) {
    throw new Error('Future dates are not allowed.');
  }

  const diffDays = Math.floor((toUtc.getTime() - fromUtc.getTime()) / (24 * 60 * 60 * 1000)) + 1;
  if (diffDays > maxDays) {
    throw new Error(`Date range cannot exceed ${maxDays} days.`);
  }

  return { from, to, fromUtc, toUtc };
}

export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
