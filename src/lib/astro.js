import { DEG, wrapLon } from './geo.js';

/**
 * Low-precision NOAA solar position (good to a few arcminutes).
 * Returns the sun's declination (radians) and the longitude where the sun is overhead.
 */
export function solarPosition(utcMs) {
  const date = new Date(utcMs);
  const year = date.getUTCFullYear();
  const dayStart = Date.UTC(year, 0, 0);
  const dayOfYear = Math.floor(
    (Date.UTC(year, date.getUTCMonth(), date.getUTCDate()) - dayStart) / 86400000
  );
  const hourUTC =
    date.getUTCHours() +
    date.getUTCMinutes() / 60 +
    date.getUTCSeconds() / 3600 +
    date.getUTCMilliseconds() / 3600000;

  const gamma = (2 * Math.PI / 365) * (dayOfYear - 1 + (hourUTC - 12) / 24);

  const eqTimeMin =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  // At 12:00 UTC the sun is near the prime meridian. Each hour moves it 15 degrees west.
  const subLon = wrapLon(-15 * (hourUTC - 12) - eqTimeMin / 4);

  return { declRad: decl, subLonDeg: subLon, declDeg: decl / DEG };
}
