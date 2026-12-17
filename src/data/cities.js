import { STOPS_A } from './route-stops-a.js';
import { STOPS_B } from './route-stops-b.js';

// Combined 506-stop daily route. Stop tuple format:
// [name, region, latitude, longitude, UTC arrival, IANA time zone, highlight, admin]
const STOPS = [...STOPS_A, ...STOPS_B];

export const CITIES = STOPS.map(([name, region, lat, lon, time, tz, highlight, admin], id) => {
  const [hours, minutes] = time.split(':').map(Number);
  return {
    id,
    name,
    region,
    lat,
    lon,
    tz,
    time,
    tSec: hours * 3600 + minutes * 60,
    special: name === 'North Pole',
    highlight: Boolean(highlight),
    admin,
  };
});
