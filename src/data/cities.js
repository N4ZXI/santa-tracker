import { STOPS_A } from './route-stops-a.js';
import { STOPS_B } from './route-stops-b.js';
import { STOP_POPULATIONS } from './stop-populations.js';

// Combined 507-stop 26-hour Christmas Day route.
// Stop tuple format: [name, region, latitude, longitude, time, IANA time zone, highlight, admin].
// The route launches from the North Pole, flies to Kiritimati (UTC+14), then sweeps west
// one time zone per hour. Each stop is timed on 25 December in local time, from
// Kiritimati to UTC-12 at the North Pole finish.

const ROUTE_HOURS = 26;
const ROUTE_REFERENCE_MS = Date.UTC(2026, 11, 25, 12); // Midday on 25 December, for time-zone offsets.
const MINUTE_MS = 60000;
const HOUSEHOLD_SIZE = 4; // Rough average number of people per home.
const KIRITIMATI_HOMES = 1250; // Homes on Kiritimati from the 2020 Kiribati census.
const KIRITIMATI_ARRIVAL_SECONDS = 20 * 60; // Santa flies 20 minutes from the North Pole to Kiritimati.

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
  // The North Pole is the launch point and the finish marker at the end of the 26-hour route.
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

  let previousMinute = -1;
  const scheduled = [];

  for (let i = 0; i < items.length; ) {
    let j = i;
    while (j < items.length && items[j].offset === items[i].offset) j += 1;

    const offset = items[i].offset;
    const bandCount = j - i;
    // Local midnight for UTC+14 launches the route; each band starts at local midnight on 25 December.
    const baseSeconds = (14 - offset) * 3600;
    const spacing = bandCount > 1 ? 90 : 0; // Seconds between stops in the same time-zone band.

    for (let k = 0; k < bandCount; k += 1) {
      const rawSeconds =
        items[i + k].name === 'Kiritimati' ? KIRITIMATI_ARRIVAL_SECONDS : baseSeconds + k * spacing;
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

function homesFor(stop) {
  if (stop.name === 'North Pole') return 0;
  if (stop.name === 'Kiritimati') return KIRITIMATI_HOMES;
  const key = `${stop.name}|${stop.admin}`;
  const population = STOP_POPULATIONS[key];
  if (!Number.isFinite(population) || population <= 0) {
    throw new Error(`Missing population for ${key}. Add it in src/data/stop-populations.js.`);
  }
  return Math.max(1, Math.round(population / HOUSEHOLD_SIZE));
}

const RAW_STOPS = [...STOPS_A, ...STOPS_B];
const NORTH_POLE_ROW = RAW_STOPS.find((row) => row[0] === 'North Pole');

/** Launch point at the North Pole, before the first stop at Kiritimati. */
export const LAUNCH_ORIGIN = {
  id: -1,
  name: NORTH_POLE_ROW?.[0] ?? 'North Pole',
  region: NORTH_POLE_ROW?.[1] ?? "Santa's Workshop",
  lat: NORTH_POLE_ROW?.[2] ?? 83.0,
  lon: NORTH_POLE_ROW?.[3] ?? 0.0,
  tz: NORTH_POLE_ROW?.[5] ?? 'UTC',
  highlight: false,
  admin: NORTH_POLE_ROW?.[7] ?? 'NP',
  homes: 0,
  special: true,
  tSec: 0,
};

const STOPS = buildSchedule(RAW_STOPS);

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
    homes: homesFor(stop),
  };
});
