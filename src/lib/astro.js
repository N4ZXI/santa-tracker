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

  // The same time also gives the moon position and phase, so the map can draw
  // the SUN and MOON markers from one frame timestamp.
  return {
    declRad: decl,
    subLonDeg: subLon,
    declDeg: decl / DEG,
    moon: moonPosition(utcMs),
  };
}

/**
 * Low-precision lunar position and phase (good to about a degree).
 * Returns the moon's declination (degrees), the longitude where it is overhead,
 * the phase as a fraction of the cycle (0 = new, 0.5 = full), the lit fraction,
 * and whether the moon is waxing (lit on the right in the northern sky).
 */
export function moonPosition(utcMs) {
  // Days since J2000.0 (1 January 2000, 12:00 UTC).
  const d = (utcMs - Date.UTC(2000, 0, 1, 12, 0, 0)) / 86400000;

  const L = 218.3164477 + 13.17639648 * d; // moon mean longitude
  const D = 297.8501921 + 12.19074912 * d; // mean elongation from the sun
  const M = 357.5291092 + 0.98560028 * d; // sun mean anomaly
  const Mp = 134.9633964 + 13.06499295 * d; // moon mean anomaly
  const F = 93.272095 + 13.22935024 * d; // moon argument of latitude

  const dLon =
    6.289 * Math.sin(Mp * DEG) +
    1.274 * Math.sin((2 * D - Mp) * DEG) +
    0.658 * Math.sin(2 * D * DEG) +
    0.214 * Math.sin(2 * Mp * DEG) -
    0.186 * Math.sin(M * DEG) -
    0.114 * Math.sin(2 * F * DEG);

  const moonLat =
    5.128 * Math.sin(F * DEG) +
    0.28 * Math.sin((Mp + F) * DEG) +
    0.277 * Math.sin((Mp - F) * DEG) +
    0.173 * Math.sin((2 * D - F) * DEG) +
    0.055 * Math.sin((2 * D + F - Mp) * DEG) +
    0.046 * Math.sin((2 * D - F - Mp) * DEG) +
    0.033 * Math.sin((2 * D + F) * DEG) +
    0.017 * Math.sin((2 * Mp + F) * DEG);

  const moonLon = L + dLon;

  // Sun apparent longitude for the phase (mean longitude plus equation of centre).
  const sunLon =
    280.46646 + 0.9856474 * d + 1.915 * Math.sin(M * DEG) + 0.02 * Math.sin(2 * M * DEG);

  const elong = (((moonLon - sunLon) % 360) + 360) % 360;

  // Ecliptic to equatorial coordinates, then to the point overhead on Earth.
  const eps = (23.4393 - 3.563e-7 * d) * DEG;
  const lonR = moonLon * DEG;
  const latR = moonLat * DEG;
  const ra = Math.atan2(
    Math.sin(lonR) * Math.cos(eps) - Math.tan(latR) * Math.sin(eps),
    Math.cos(lonR)
  );
  const dec = Math.asin(
    Math.sin(latR) * Math.cos(eps) + Math.cos(latR) * Math.sin(eps) * Math.sin(lonR)
  );
  const gmst = (((280.46061837 + 360.98564736629 * d) % 360) + 360) % 360;
  const subLon = wrapLon(ra / DEG - gmst);

  return {
    declRad: dec,
    declDeg: dec / DEG,
    subLonDeg: subLon,
    phase: elong / 360,
    illumination: (1 - Math.cos(elong * DEG)) / 2,
    waxing: elong < 180,
  };
}

/** Common name for a lunar phase (0 = new, 0.5 = full). */
export function moonPhaseName(phase) {
  const p = ((phase % 1) + 1) % 1;
  const near = (target) => Math.min(Math.abs(p - target), 1 - Math.abs(p - target)) < 0.02;
  if (near(0)) return 'New Moon';
  if (near(0.25)) return 'First Quarter';
  if (near(0.5)) return 'Full Moon';
  if (near(0.75)) return 'Last Quarter';
  if (p < 0.25) return 'Waxing Crescent';
  if (p < 0.5) return 'Waxing Gibbous';
  if (p < 0.75) return 'Waning Gibbous';
  return 'Waning Crescent';
}
