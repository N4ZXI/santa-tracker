import { STOPS_A } from './route-stops-a.js';
import { STOPS_B } from './route-stops-b.js';

// Combined 507-stop 50-hour Christmas Day route.
// Stop tuple format: [name, region, latitude, longitude, time, IANA time zone, highlight, admin].
// The route sweeps west through the time zones. Each stop is timed on 25 December in its own
// local time, from 00:00 in UTC+14 (Kiritimati) to 24:00 in UTC-12 at the North Pole finish.

const ROUTE_HOURS = 50;
const OFFSET_SPAN_HOURS = 26; // UTC+14 through UTC-12.
const ROUTE_REFERENCE_MS = Date.UTC(2026, 11, 25, 12); // Midday on 25 December, for time-zone offsets.
const MINUTE_MS = 60000;

function offsetHours(timeZone, ms) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const value = (type) => Number(parts.find((part) => part.type === type).value);
  const localAsUtc = Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour'),
    value('minute'),
    value('second')
  );
  return Math.round((localAsUtc - ms) / MINUTE_MS) / 60;
}

/** Add the first stop of Christmas Day: Kiritimati in Kiribati (UTC+14). */
const KIRITIMATI = [
  'Kiritimati',
  'Kiribati',
  1.8721,
  -157.4278,
  '00:00',
  'Pacific/Kiritimati',
  true,
  'KI',
];

function buildSchedule(rawStops) {
  // The North Pole is the finish marker at the end of the 50-hour route.
  const north = rawStops.find((row) => row[0] === 'North Pole');
  const body = rawStops.filter((row) => row[0] !== 'North Pole');

  const items = [KIRITIMATI, ...body].map((row, index) => {
    const [name, region, lat, lon, time, tz, highlight, admin] = row;
    return { name, region, lat, lon, time, tz, highlight: Boolean(highlight), admin, index };
  });

  const offsetCache = new Map();
  for (const item of items) {
    if (!offsetCache.has(item.tz)) {
      offsetCache.set(item.tz, offsetHours(item.tz, ROUTE_REFERENCE_MS));
    }
    item.offset = offsetCache.get(item.tz);
  }

  // Sweep west: larger UTC offsets come first. Keep the existing order inside each band.
  items.sort((a, b) => b.offset - a.offset || a.index - b.index);

  const stopEverywhere = ROUTE_HOURS / OFFSET_SPAN_HOURS; // Route hours per hour of UTC offset.
  let previousMinute = -1;
  const scheduled = [];

  for (let i = 0; i < items.length; ) {
    let j = i;
    while (j < items.length && items[j].offset === items[i].offset) j += 1;

    const offset = items[i].offset;
    const bandCount = j - i;
    // Local midnight for UTC+14 launches the route; local time then moves through 25 December.
    const baseSeconds = (14 - offset) * stopEverywhere * 3600;
    const spacing = bandCount > 1 ? 90 : 0; // Seconds between stops in the same time-zone band.

    for (let k = 0; k < bandCount; k += 1) {
      const rawSeconds = baseSeconds + (k - (bandCount - 1) / 2) * spacing;
      let minute = Math.round(rawSeconds / 60);
      if (minute <= previousMinute) minute = previousMinute + 1;
      previousMinute = minute;
      scheduled.push({ ...items[i + k], tSec: minute * 60 });
    }
    i = j;
  }

  scheduled.push({
    name: north?.[0] ?? 'North Pole',
    region: north?.[1] ?? "Santa's Workshop",
    lat: north?.[2] ?? 83.0,
    lon: north?.[3] ?? 0.0,
    tz: north?.[5] ?? 'UTC',
    highlight: north ? Boolean(north[6]) : true,
    admin: north?.[7] ?? 'NP',
    tSec: ROUTE_HOURS * 3600,
  });

  return scheduled;
}

const STOPS = buildSchedule([...STOPS_A, ...STOPS_B]);

export const CITIES = STOPS.map((stop, id) => {
  const totalMinutes = Math.round(stop.tSec / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return {
    id,
    name: stop.name,
    region: stop.region,
    lat: stop.lat,
    lon: stop.lon,
    tz: stop.tz,
    time: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
    tSec: stop.tSec,
    special: stop.name === 'North Pole',
    highlight: stop.highlight,
    admin: stop.admin,
  };
});
