import { wrapLon } from './geo.js';

/** The browser's current IANA time zone, for example "America/New_York". */
export function getUserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Current UTC offset of a time zone in minutes (for example -300 for GMT-5). */
export function timeZoneOffsetMinutes(timeZone, date = new Date()) {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const parts = formatter.formatToParts(date);
    const value = (type) => Number(parts.find((part) => part.type === type)?.value);
    const asUtc = Date.UTC(
      value('year'),
      value('month') - 1,
      value('day'),
      value('hour'),
      value('minute'),
      value('second')
    );
    const base = date.getTime() - date.getMilliseconds();
    return Math.round((asUtc - base) / 60000);
  } catch {
    return -date.getTimezoneOffset();
  }
}

/** Longitude at the center of a time zone's clock band, in [-180, 180). */
export function timeZoneCenterLon(timeZone, date = new Date()) {
  return wrapLon(timeZoneOffsetMinutes(timeZone, date) / 4);
}
