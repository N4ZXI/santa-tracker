import { isChristmasNight } from './route.js';
import { lonDelta } from './geo.js';
import { timeZoneOffsetMinutes } from './timezone.js';
import { formatCountdownShort } from './countdown.js';

const normalize = (value) =>
  String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

function closestToHomeLon(cities, homeLon) {
  let best = cities[0];
  let bestDelta = Infinity;
  for (const city of cities) {
    const delta = Math.abs(lonDelta(city.lon, homeLon));
    if (delta < bestDelta) {
      best = city;
      bestDelta = delta;
    }
  }
  return best;
}

/** Pick the highlighted stop closest to the viewer's time zone. */
export function findLocalCity(route, userTimeZone, homeLon, referenceMs = Date.now()) {
  const highlighted = route.cities.filter((city) => city.highlight && !city.special);
  const exact = highlighted.filter((city) => city.tz === userTimeZone);
  if (exact.length) {
    const zoneCity = normalize((userTimeZone.split('/').pop() || '').replace(/_/g, ' '));
    const named = exact.find((city) => {
      const cityName = normalize(city.name);
      return (
        cityName === zoneCity ||
        cityName.includes(zoneCity) ||
        zoneCity.includes(cityName)
      );
    });
    return named || closestToHomeLon(exact, homeLon);
  }
  const date = new Date(referenceMs);
  const offset = timeZoneOffsetMinutes(userTimeZone, date);
  const sameOffset = highlighted.filter(
    (city) => timeZoneOffsetMinutes(city.tz, date) === offset
  );
  return closestToHomeLon(sameOffset.length ? sameOffset : highlighted, homeLon);
}

function christmasArrival(city, year) {
  return Date.UTC(year, 11, 25) + city.tSec * 1000;
}

/** Next visit plan for a stop: upcoming arrival, or visited today plus the next visit. */
export function localVisitPlan(city, referenceMs) {
  const year = new Date(referenceMs).getUTCFullYear();
  const thisYear = christmasArrival(city, year);
  if (isChristmasNight(referenceMs) && referenceMs >= thisYear) {
    return {
      arrivalMs: thisYear,
      upcomingMs: christmasArrival(city, year + 1),
      visited: true,
    };
  }
  let arrivalMs = thisYear;
  if (arrivalMs < referenceMs) arrivalMs = christmasArrival(city, year + 1);
  return { arrivalMs, upcomingMs: arrivalMs, visited: false };
}

function setText(node, value) {
  if (!node) return;
  const str = String(value);
  if (node.__text !== str) {
    node.textContent = str;
    node.__text = str;
  }
}

/** Builds and updates the "Santa near you" card. */
export class LocalGuide {
  constructor({
    card,
    cityEl,
    regionEl,
    tagEl,
    arrivalEl,
    etaEl,
    route,
    userTimeZone,
    homeLon,
    referenceMs,
  }) {
    this.card = card;
    this.cityEl = cityEl;
    this.regionEl = regionEl;
    this.tagEl = tagEl;
    this.arrivalEl = arrivalEl;
    this.etaEl = etaEl;
    this.city = findLocalCity(route, userTimeZone, homeLon, referenceMs);
    this.state = {};
    if (!this.city) {
      if (card) card.hidden = true;
      return;
    }
    this.arrivalFmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: this.city.tz,
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    if (card) {
      card.title = `Nearest highlighted stop to your time zone: ${this.city.name}, ${this.city.region}`;
    }
  }

  arrivalLabel(arrivalMs) {
    const parts = this.arrivalFmt.formatToParts(new Date(arrivalMs));
    const get = (type) => parts.find((part) => part.type === type)?.value || '';
    return `${get('day')} ${get('month')} · ${get('hour')}:${get('minute')} local`;
  }

  update(referenceMs) {
    if (!this.city) return;
    const plan = localVisitPlan(this.city, referenceMs);
    const arrivalLabel = this.arrivalLabel(plan.arrivalMs);
    const remaining = Math.max(0, plan.upcomingMs - referenceMs);
    const tag = plan.visited ? 'Visited' : 'Next local stop';
    const eta = `${plan.visited ? 'Next visit in ' : 'in '}${formatCountdownShort(remaining)}`;
    setText(this.cityEl, this.city.name);
    setText(this.regionEl, this.city.region);
    setText(this.tagEl, tag);
    setText(this.arrivalEl, arrivalLabel);
    setText(this.etaEl, eta);
    if (this.tagEl) this.tagEl.classList.toggle('is-visited', plan.visited);
    this.state = {
      city: this.city.name,
      region: this.city.region,
      timeZone: this.city.tz,
      tSec: this.city.tSec,
      visited: plan.visited,
      arrivalMs: plan.arrivalMs,
      upcomingMs: plan.upcomingMs,
      arrivalLabel,
      tag,
      eta,
    };
  }

  getState() {
    return { ...this.state };
  }
}
