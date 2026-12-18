import { CITIES, LAUNCH_ORIGIN } from '../data/cities.js';
import { clamp, lonDelta, slerpLatLon } from './geo.js';

export const DAY_SECONDS = 86400;
export const DAY_MS = DAY_SECONDS * 1000;
export const ROUTE_HOURS = 26;
export const ROUTE_SECONDS = ROUTE_HOURS * 3600;
export const ROUTE_MS = ROUTE_SECONDS * 1000;
export const DELIVERY_WINDOW_SECONDS = 90; // Homes at a stop are delivered over 90 seconds after arrival.
export const GIFTS_PER_HOME = 2.45;
export const TRAIL_SAMPLES = 20;
export const RECENT_TRAIL_SECONDS = 60 * 60; // The golden tail fades out after one hour.

/** UTC timestamp of the route launch from the North Pole: 24 December 10:00 UTC (25 December 00:00 in UTC+14). */
export function routeStartForYear(year) {
  return Date.UTC(year, 11, 24, 10, 0, 0);
}

/** UTC timestamp when the route finishes: 25 December 12:00 UTC (00:00 on 25 December in UTC-12). */
export function routeEndForYear(year) {
  return routeStartForYear(year) + ROUTE_MS;
}

/** Seconds since UTC midnight for an absolute timestamp (0..86400). */
export function utcSecondsOfDay(ms) {
  const date = new Date(ms);
  return (
    date.getUTCHours() * 3600 +
    date.getUTCMinutes() * 60 +
    date.getUTCSeconds() +
    date.getUTCMilliseconds() / 1000
  );
}

/** Latest UTC timestamp at or before ms whose time of day matches tSec. */
export function occurrenceAtOrBefore(ms, tSec) {
  const date = new Date(ms);
  const dayStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const tod = ((tSec % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  let occ = dayStart + tod * 1000;
  if (occ > ms + 1e-6) occ -= DAY_MS;
  return occ;
}

/** True during the 26-hour global Christmas Day route, including the arrival moment. */
export function isChristmasNight(ms) {
  const year = new Date(ms).getUTCFullYear();
  return ms >= routeStartForYear(year) && ms <= routeEndForYear(year);
}

/** UTC timestamp of the current or next route launch at or after ms. */
export function nextChristmasStart(ms) {
  const year = new Date(ms).getUTCFullYear();
  if (ms < routeEndForYear(year)) return routeStartForYear(year);
  return routeStartForYear(year + 1);
}

/** Seconds since the route launch for the Christmas year of ms (0..ROUTE_SECONDS during flight). */
export function routeElapsedSeconds(ms) {
  const year = new Date(ms).getUTCFullYear();
  return (ms - routeStartForYear(year)) / 1000;
}

/** Point at fraction f (0..1) of a precomputed great-circle segment. */
export function pointAlongSegment(segment, f) {
  if (f <= 0) return { lat: segment.a.lat, lonU: segment.lon0 };
  if (f >= 1) return { lat: segment.b.lat, lonU: segment.lon1 };
  const p = slerpLatLon(segment.a.lat, segment.a.lon, segment.b.lat, segment.b.lon, f);
  return { lat: p.lat, lonU: segment.lon0 + lonDelta(p.lon, segment.a.lon) };
}

/** Precompute great-circle segments and stable unwrapped longitudes. */
export function buildRoute() {
  const cities = CITIES;
  if (cities[0].tSec <= 0 || cities[cities.length - 1].tSec !== ROUTE_SECONDS) {
    throw new Error('Route must launch from the North Pole and end at 26:00.');
  }

  const deliveries = cities.map((city) => {
    if (!Number.isFinite(city.homes) || city.homes < 0) {
      throw new Error(`Stop ${city.name} needs a homes estimate.`);
    }
    return {
      start: city.tSec,
      duration: Math.min(DELIVERY_WINDOW_SECONDS, ROUTE_SECONDS - city.tSec),
      homes: city.homes,
    };
  });

  const origin = LAUNCH_ORIGIN;
  const waypoints = [origin, ...cities];
  const segments = [];
  const unwrappedLons = [origin.lon];
  let lonU = origin.lon;

  for (let i = 0; i < waypoints.length - 1; i += 1) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    if (b.tSec <= a.tSec) throw new Error(`Route times must increase at ${b.name}.`);

    const lon0 = lonU;
    const lon1 = lon0 + lonDelta(b.lon, a.lon);
    unwrappedLons.push(lon1);

    const pts = [];
    for (let k = 0; k <= TRAIL_SAMPLES; k += 1) {
      const f = k / TRAIL_SAMPLES;
      const p = slerpLatLon(a.lat, a.lon, b.lat, b.lon, f);
      const pLonU = f >= 1 ? lon1 : lon0 + lonDelta(p.lon, a.lon);
      pts.push({ lat: p.lat, lonU: pLonU, f });
    }

    segments.push({
      index: i,
      a,
      b,
      t0: a.tSec,
      t1: b.tSec,
      dur: b.tSec - a.tSec,
      lon0,
      lon1,
      pts,
    });
    lonU = lon1;
  }

  return { origin, cities, segments, unwrappedLons, deliveries };
}

/** Cumulative homes visited and gifts delivered at a second of the route. */
export function deliveryAt(route, tSec) {
  const t = clamp(tSec, 0, ROUTE_SECONDS);
  let homes = 0;
  for (const item of route.deliveries) {
    if (item.homes <= 0 || t <= item.start) continue;
    const fraction = item.duration > 0 ? clamp((t - item.start) / item.duration, 0, 1) : 1;
    homes += item.homes * fraction;
  }
  return {
    homes: Math.floor(homes + 1e-6),
    gifts: Math.floor(homes * GIFTS_PER_HOME + 1e-6),
  };
}

/** Santa's position and progress at a given second of the 26-hour route. */
export function positionAt(route, tSec) {
  const t = clamp(tSec, 0, ROUTE_SECONDS);
  const { cities, segments } = route;

  let segIndex = segments.findIndex((s) => t <= s.t1 + 1e-9);
  if (segIndex < 0) segIndex = segments.length - 1;
  const segment = segments[segIndex];
  const f = clamp((t - segment.t0) / segment.dur, 0, 1);

  let lat;
  let lon;
  let lonU;
  if (f <= 0) {
    lat = segment.a.lat;
    lon = segment.a.lon;
    lonU = segment.lon0;
  } else if (f >= 1) {
    lat = segment.b.lat;
    lon = segment.b.lon;
    lonU = segment.lon1;
  } else {
    const p = slerpLatLon(segment.a.lat, segment.a.lon, segment.b.lat, segment.b.lon, f);
    lat = p.lat;
    lon = p.lon;
    lonU = segment.lon0 + lonDelta(p.lon, segment.a.lon);
  }

  let lastCityIndex = -1;
  for (let i = 0; i < cities.length; i += 1) {
    if (cities[i].tSec <= t + 1e-6) lastCityIndex = i;
    else break;
  }

  const nextCityIndex = lastCityIndex + 1 < cities.length ? lastCityIndex + 1 : -1;

  return {
    t,
    lat,
    lon,
    lonU,
    f,
    segIndex,
    segment,
    from: segment.a,
    to: segment.b,
    lastCityIndex,
    nextCityIndex,
    passedCount: lastCityIndex + 1,
  };
}

/** Screen heading (radians, y down) of Santa's travel at the current time. */
export function headingAt(route, tSec) {
  const dt = 24;
  const p1 = positionAt(route, clamp(tSec - dt, 0, ROUTE_SECONDS));
  const p2 = positionAt(route, clamp(tSec + dt, 0, ROUTE_SECONDS));
  const dx = p2.lonU - p1.lonU;
  const dy = p2.lat - p1.lat;
  if (Math.abs(dx) + Math.abs(dy) < 1e-9) return 0;
  return Math.atan2(-dy, dx);
}

/** Local arrival time at a stop, for the label's "LOCAL" line. */
export function localArrivalTime(city, referenceMs) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: city.tz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const year = new Date(referenceMs).getUTCFullYear();
  const arrivalMs = routeStartForYear(year) + city.tSec * 1000;
  return formatter.format(new Date(arrivalMs));
}

/** HH:MM for a UTC time of day (shows 24:00 at the end of a UTC day). */
export function formatClock(tSec) {
  const total = clamp(Math.floor(tSec / 60 + 1e-6), 0, 1440);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function formatDuration(seconds) {
  const total = Math.max(0, Math.round(seconds / 60));
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours > 0) return `${hours} h ${String(mins).padStart(2, '0')} min`;
  return `${mins} min`;
}
