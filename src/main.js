import './styles.css';
import { EarthRenderer } from './map/earth.js';
import { OverlayRenderer } from './map/overlay.js';
import { LabelLayer } from './ui/labels.js';
import {
  DAY_SECONDS,
  ROUTE_HOURS,
  ROUTE_SECONDS,
  ROUTE_MS,
  buildRoute,
  deliveryAt,
  DELIVERY_WINDOW_SECONDS,
  formatDuration,
  headingAt,
  positionAt,
  formatClock,
  utcSecondsOfDay,
  occurrenceAtOrBefore,
  isChristmasNight,
  nextChristmasStart,
  routeElapsedSeconds,
  routeStartForYear,
} from './lib/route.js';
import { solarPosition } from './lib/astro.js';
import { clamp, createProjection, smoothstep } from './lib/geo.js';
import { getUserTimeZone, timeZoneCenterLon } from './lib/timezone.js';
import { CloudLayer } from './lib/cloud-layer.js';
import { formatCountdown } from './lib/countdown.js';
import { KioskMode } from './lib/kiosk-mode.js';
import { LaunchMoment } from './lib/launch-moment.js';
import { DemoTrek } from './lib/demo-trek.js';

const FIT_ZOOM = 1.0; // Whole world fits a 16:9 stage at this zoom.
const MIN_ZOOM = 1.0;
const MAX_ZOOM = 7.0;
const LABEL_WINDOW_SECONDS = 20 * 60;
const DEMO_FINALE_HOLD_MS = 8000;

const BASE = (import.meta.env.BASE_URL || './').replace(/\/?$/, '/');
const asset = (name) => `${BASE}assets/${name}`;

const $ = (id) => document.getElementById(id);
const el = {
  viewport: $('viewport'),
  stage: $('stage'),
  earth: $('earth-canvas'),
  fx: $('fx-canvas'),
  labelLayer: $('label-layer'),
  brandSub: $('brand-sub'),
  btnDemo: $('btn-demo'),
  cloudSource: $('cloud-source'),
  cloudLegend: $('cloud-legend'),
  liveBtn: $('live-btn'),
  modeBadge: $('mode-badge'),
  modeText: $('mode-text'),
  utcDate: $('utc-date'),
  utcClock: $('utc-clock'),
  localClock: $('local-clock'),
  localZone: $('local-zone'),
  btnFullscreen: $('btn-fullscreen'),
  statusCard: $('status-card'),
  statusText: $('status-text'),
  latestMicro: $('latest-micro'),
  statusPlace: $('status-place'),
  nextK: $('next-k'),
  nextStop: $('next-stop'),
  nextDot: $('next-dot'),
  nextEta: $('next-eta'),
  statGifts: $('stat-gifts'),
  statHouses: $('stat-houses'),
  routeFill: $('route-fill'),
  mapTools: $('map-tools'),
  btnZoomIn: $('btn-zoom-in'),
  btnZoomOut: $('btn-zoom-out'),
  btnResetView: $('btn-reset-view'),
  btnFollow: $('btn-follow'),
  btnClouds: $('btn-clouds'),
  legend: $('legend'),
  finale: $('finale'),
  launchBanner: $('launch-banner'),
  countdown: $('countdown'),
  countdownV: $('countdown-v'),
  dock: $('dock'),
  simClock: $('sim-clock'),
  simDate: $('sim-date'),
  timelineNote: $('timeline-note'),
  trackWrap: $('track-wrap'),
  trackFill: $('track-fill'),
  trackThumb: $('track-thumb'),
  trackTicks: $('track-ticks'),
  trackTip: $('track-tip'),
  loader: $('loader'),
  loaderFill: $('loader-fill'),
  loaderMsg: $('loader-msg'),
};

const route = buildRoute();
const LAST_COMMUNITY_STOP = route.cities[route.cities.length - 2];
const HOMEWARD_START_SECONDS = LAST_COMMUNITY_STOP.tSec + DELIVERY_WINDOW_SECONDS;
const params = new URLSearchParams(window.location.search);
const bootNow = Date.now();
const userTimeZone = getUserTimeZone();
const homeLon = timeZoneCenterLon(userTimeZone, new Date(bootNow));

const state = {
  live: true, // Live follows the real UTC clock; looking back holds a past moment.
  simMs: bootNow,
  previewEndMs: null, // Fixed "now" anchor when previewing a date with ?date=YYYY-MM-DD.
  santaActive: false,
  scrubbing: false,
  camera: {
    lon: homeLon,
    lat: 0,
    zoom: FIT_ZOOM,
    targetZoom: FIT_ZOOM,
    targetLon: homeLon,
    targetLat: 0,
    follow: false,
  },
};

let stageW = 1920;
let stageH = 1080;
let rem = 16;
let earth = null;
let cloudLayer = null;
let overlay = null;
let labels = null;
let launchMoment = null;
let kiosk = null;
const demoTrek = new DemoTrek();
let elapsedReal = 0;
let demoArrivedAt = 0;
let lastStatusKey = '';
let lastRealClockPaint = -1;
let lastPctText = '';
let lastRoutePctText = '';
let lastTicksWindowMs = -Infinity;
const pointers = new Map();
let dragState = null;
const scrub = { active: false };

// ---------- Small helpers ----------

function setText(node, value) {
  if (!node) return;
  const str = String(value);
  if (node.__text !== str) {
    node.textContent = str;
    node.__text = str;
  }
}

function parseClockParam(value) {
  if (!value) return null;
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return null;
  const seconds =
    Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] || 0);
  return clamp(seconds, 0, DAY_SECONDS);
}

function parseDateParam(value) {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const date = new Date(ms);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

function parseSeconds(value, fallbackSec, minSec, maxSec) {
  if (value === null || value.trim() === '') return fallbackSec * 1000;
  const parsed = Number(value);
  return (Number.isFinite(parsed) ? clamp(parsed, minSec, maxSec) : fallbackSec) * 1000;
}

function currentAnchorMs(nowMs = Date.now()) {
  return state.previewEndMs !== null ? state.previewEndMs : nowMs;
}

function maxCenterLat(zoom) {
  const aspect = stageW / stageH;
  const latSpan = 360 / (zoom * aspect);
  return Math.max(0, 90 - Math.min(90, latSpan / 2));
}

// ---------- URL parameters ----------

if (params.get('follow') === '1') state.camera.follow = true;

const zoomRaw = params.get('zoom');
if (zoomRaw !== null && zoomRaw.trim() !== '') {
  const zoomParam = Number(zoomRaw);
  if (Number.isFinite(zoomParam)) {
    state.camera.zoom = state.camera.targetZoom = clamp(zoomParam, MIN_ZOOM, MAX_ZOOM);
  }
}

const kioskEnabled = params.get('kiosk') === '1';
const kioskReturnMs = parseSeconds(params.get('kioskReturn'), 60, 2, 600);
const kioskReloadMs = parseSeconds(params.get('kioskReload'), 12, 1, 120);

// ?t=HH:MM opens the most recent occurrence of that UTC time in the last 24 hours.
// ?date=YYYY-MM-DD previews that UTC date; add ?t=HH:MM to pick a time on that date.
const tParam = parseClockParam(params.get('t'));
const dateParam = parseDateParam(params.get('date'));
if (params.get('live') !== '1' && dateParam !== null) {
  const previewMs = dateParam + (tParam !== null ? tParam : utcSecondsOfDay(bootNow)) * 1000;
  state.live = false;
  state.previewEndMs = previewMs;
  state.simMs = previewMs;
} else if (params.get('live') !== '1' && tParam !== null) {
  state.live = false;
  state.simMs = occurrenceAtOrBefore(bootNow, tParam % DAY_SECONDS);
}

// ---------- Mode / transport sync ----------

function syncMode() {
  const demo = demoTrek.active;
  const preview = state.previewEndMs !== null;
  el.modeBadge.classList.toggle('is-live', state.live);
  setText(
    el.modeText,
    demo
      ? `Demo · ${demoTrek.speed}× Santa trek`
      : preview
        ? 'Preview · Christmas flight'
        : state.live
          ? 'Live · real daylight'
          : 'Looking back · last 26 hours'
  );
  el.modeBadge.title = demo
    ? 'Demo view: the Christmas flight runs 60 times faster. Click the compass star again to return to now.'
    : preview
      ? 'Preview of the Christmas flight. Press Go live to return to now.'
      : state.live
        ? 'Live view: the terminator follows the real UTC clock. Entertainment only.'
        : 'Looking back at the last 26 hours. Press Go live to return to now.';
  el.liveBtn.hidden = state.live;
}

function syncDemoButton() {
  const active = demoTrek.active;
  el.btnDemo.classList.toggle('is-active', active);
  el.btnDemo.setAttribute('aria-pressed', String(active));
  el.btnDemo.setAttribute(
    'aria-label',
    active ? 'Cancel 60× Santa trek demo and return to now' : 'Start 60× Santa trek demo'
  );
}

function cancelDemo() {
  if (!demoTrek.active) return false;
  demoTrek.stop();
  demoArrivedAt = 0;
  syncDemoButton();
  return true;
}

function startDemo() {
  const now = Date.now();
  const startMs = nextChristmasStart(now);
  state.live = false;
  state.previewEndMs = null;
  state.scrubbing = false;
  state.simMs = startMs;
  demoArrivedAt = 0;
  demoTrek.start(startMs, now);
  syncDemoButton();
  syncMode();
  syncTransport();
}

function toggleDemo() {
  if (cancelDemo()) {
    enterLive();
  } else {
    startDemo();
  }
}

function syncTransport() {
  const canFollow = state.santaActive;
  el.btnFollow.classList.toggle('is-active', canFollow && state.camera.follow);
  el.btnFollow.setAttribute('aria-pressed', String(canFollow && state.camera.follow));
  el.btnFollow.disabled = !canFollow;
  el.btnFollow.title = !canFollow
    ? 'Follow Santa — available during the Christmas flight'
    : state.camera.follow
      ? 'Following Santa — click for home view'
      : 'Free look — click to follow Santa';
}

function enterLive() {
  cancelDemo();
  state.live = true;
  state.previewEndMs = null;
  state.scrubbing = false;
  state.simMs = Date.now();
  syncMode();
  syncTransport();
  return true;
}

function exitLive() {
  cancelDemo();
  if (!state.live) {
    syncMode();
    return;
  }
  state.simMs = Date.now();
  state.live = false;
  state.previewEndMs = null;
  syncMode();
  syncTransport();
}

// ---------- Timeline ticks ----------

function buildTicks() {
  const fragment = document.createDocumentFragment();
  route.cities.forEach((city, index) => {
    const isLast = index === route.cities.length - 1;
    if (!city.highlight && index !== 0 && !isLast) return;
    const tick = document.createElement('span');
    tick.className = 'tick is-major' + (isLast ? ' is-end' : '');
    tick.dataset.t = String(city.tSec);
    fragment.appendChild(tick);
  });
  el.trackTicks.replaceChildren(fragment);
}

function updateTicks(simMs, anchorMs) {
  const ticks = el.trackTicks.children;
  const refreshWindow = Math.abs(anchorMs - lastTicksWindowMs) > 1000;
  if (refreshWindow) lastTicksWindowMs = anchorMs;
  const windowStartMs = anchorMs - ROUTE_MS;
  if (refreshWindow) {
    const routeStartMs = routeStartForYear(new Date(anchorMs).getUTCFullYear());
    for (let i = 0; i < ticks.length; i += 1) {
      const tick = ticks[i];
      const occ = routeStartMs + Number(tick.dataset.t) * 1000;
      const inWindow = occ >= windowStartMs - 1e-6 && occ <= anchorMs + 1e-6;
      tick.__occ = occ;
      tick.__visible = inWindow;
      tick.style.display = inWindow ? '' : 'none';
      const frac = clamp((occ - windowStartMs) / ROUTE_MS, 0, 1);
      tick.style.left = `${(frac * 100).toFixed(4)}%`;
    }
  }
  for (let i = 0; i < ticks.length; i += 1) {
    const tick = ticks[i];
    tick.classList.toggle('is-passed', tick.__visible && tick.__occ <= simMs + 1e-6);
  }
}

// ---------- Camera ----------

function updateCamera(dt, santa) {
  const cam = state.camera;
  const targetMaxLat = maxCenterLat(cam.targetZoom);

  if (cam.follow && santa) {
    const focus = smoothstep(FIT_ZOOM, 2.5, cam.targetZoom);
    cam.targetLat = clamp(santa.lat * (0.15 + 0.72 * focus), -targetMaxLat, targetMaxLat);
    // Keep the target in the same unwrapped longitude frame as the current camera.
    cam.targetLon = santa.lonU + 360 * Math.round((cam.lon - santa.lonU) / 360);
  } else if (cam.follow) {
    cam.targetLon = homeLon;
    cam.targetLat = 0;
  } else {
    cam.targetLat = clamp(cam.targetLat, -targetMaxLat, targetMaxLat);
  }

  const zoomK = 1 - Math.exp(-dt * 8.5);
  cam.zoom += (cam.targetZoom - cam.zoom) * zoomK;
  if (Math.abs(cam.zoom - cam.targetZoom) < 0.0002) cam.zoom = cam.targetZoom;

  const posK = 1 - Math.exp(-dt * (state.scrubbing ? 13 : 5.8));
  let dLon = cam.targetLon - cam.lon;
  dLon -= 360 * Math.round(dLon / 360);
  cam.lon += dLon * posK;
  cam.lat += (cam.targetLat - cam.lat) * posK;

  const nowMaxLat = maxCenterLat(cam.zoom);
  cam.lat = clamp(cam.lat, -nowMaxLat, nowMaxLat);
}

function zoomBy(factor) {
  const cam = state.camera;
  cam.targetZoom = clamp(cam.targetZoom * factor, MIN_ZOOM, MAX_ZOOM);
  if (!cam.follow) {
    const maxLat = maxCenterLat(cam.targetZoom);
    cam.targetLat = clamp(cam.targetLat, -maxLat, maxLat);
  }
}

function setFollow(flag) {
  if (!state.santaActive) return;
  const cam = state.camera;
  if (cam.follow === flag) return;
  cam.follow = flag;
  if (!flag) {
    cam.targetLon = cam.lon;
    cam.targetLat = cam.lat;
  }
  syncTransport();
}

// ---------- Map pointer controls ----------

function pointerPair() {
  const values = [...pointers.values()];
  return values.length >= 2 ? [values[0], values[1]] : null;
}

el.earth.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  el.earth.classList.add('is-dragging');
  try {
    el.earth.setPointerCapture(event.pointerId);
  } catch {
    /* ignore */
  }
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  const cam = state.camera;

  if (pointers.size === 1) {
    setFollow(false);
    dragState = {
      mode: 'pan',
      x: event.clientX,
      y: event.clientY,
      lon: cam.targetLon,
      lat: cam.targetLat,
    };
  } else if (pointers.size === 2) {
    setFollow(false);
    const pair = pointerPair();
    dragState = {
      mode: 'pinch',
      dist: Math.max(1, Math.hypot(pair[0].x - pair[1].x, pair[0].y - pair[1].y)),
      zoom: cam.targetZoom,
      lon: cam.targetLon,
      lat: cam.targetLat,
      mx: (pair[0].x + pair[1].x) / 2,
      my: (pair[0].y + pair[1].y) / 2,
    };
  }
});

el.earth.addEventListener('pointermove', (event) => {
  if (!pointers.has(event.pointerId)) return;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (!dragState) return;
  const cam = state.camera;

  if (dragState.mode === 'pan' && pointers.size === 1) {
    const pxPerDeg = (stageW / 360) * cam.targetZoom;
    const maxLat = maxCenterLat(cam.targetZoom);
    cam.targetLon = dragState.lon - (event.clientX - dragState.x) / pxPerDeg;
    cam.targetLat = clamp(dragState.lat + (event.clientY - dragState.y) / pxPerDeg, -maxLat, maxLat);
    cam.lon = cam.targetLon;
    cam.lat = cam.targetLat;
  } else if (dragState.mode === 'pinch' && pointers.size >= 2) {
    const pair = pointerPair();
    const dist = Math.max(1, Math.hypot(pair[0].x - pair[1].x, pair[0].y - pair[1].y));
    const mx = (pair[0].x + pair[1].x) / 2;
    const my = (pair[0].y + pair[1].y) / 2;
    cam.targetZoom = clamp(dragState.zoom * (dist / dragState.dist), MIN_ZOOM, MAX_ZOOM);
    const pxPerDeg = (stageW / 360) * cam.targetZoom;
    const maxLat = maxCenterLat(cam.targetZoom);
    cam.targetLon = dragState.lon - (mx - dragState.mx) / pxPerDeg;
    cam.targetLat = clamp(dragState.lat + (my - dragState.my) / pxPerDeg, -maxLat, maxLat);
    cam.lon = cam.targetLon;
    cam.lat = cam.targetLat;
  }
});

function releasePointer(event) {
  if (!pointers.has(event.pointerId)) return;
  pointers.delete(event.pointerId);
  try {
    el.earth.releasePointerCapture(event.pointerId);
  } catch {
    /* ignore */
  }

  if (pointers.size === 0) {
    dragState = null;
    el.earth.classList.remove('is-dragging');
  } else if (pointers.size === 1) {
    const [pt] = [...pointers.values()];
    const cam = state.camera;
    dragState = { mode: 'pan', x: pt.x, y: pt.y, lon: cam.targetLon, lat: cam.targetLat };
  }
}

el.earth.addEventListener('pointerup', releasePointer);
el.earth.addEventListener('pointercancel', releasePointer);

el.earth.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
    const delta = clamp(event.deltaY * unit, -240, 240);
    zoomBy(Math.exp(-delta * 0.0016));
  },
  { passive: false }
);

el.earth.addEventListener('dblclick', (event) => {
  event.preventDefault();
  zoomBy(1.55);
});

el.btnZoomIn.addEventListener('click', () => zoomBy(1.38));
el.btnZoomOut.addEventListener('click', () => zoomBy(1 / 1.38));
el.btnResetView.addEventListener('click', () => {
  state.camera.targetZoom = FIT_ZOOM;
  state.camera.follow = false;
  state.camera.targetLon = homeLon;
  state.camera.targetLat = 0;
  syncTransport();
});
el.btnFollow.addEventListener('click', () => setFollow(!state.camera.follow));

// ---------- Live button ----------

el.liveBtn.addEventListener('click', () => enterLive());
el.btnDemo.addEventListener('click', toggleDemo);

// ---------- Timeline scrub + hover tooltip ----------

function timeMsFromClientX(clientX, anchorMs) {
  const rect = el.trackWrap.getBoundingClientRect();
  const frac = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
  return anchorMs - ROUTE_MS + frac * ROUTE_MS;
}

function updateTrackTip(clientX) {
  const rect = el.trackWrap.getBoundingClientRect();
  const localX = clamp(clientX - rect.left, 0, rect.width);
  const frac = localX / Math.max(1, rect.width);
  const anchorMs = currentAnchorMs();
  const windowStartMs = anchorMs - ROUTE_MS;
  const hoverMs = windowStartMs + frac * ROUTE_MS;
  const routeStartMs = routeStartForYear(new Date(anchorMs).getUTCFullYear());

  let nearest = null;
  let nearestMs = 0;
  let best = Infinity;
  for (const city of route.cities) {
    if (!city.highlight) continue;
    const occ = routeStartMs + city.tSec * 1000;
    if (occ < windowStartMs - 1e-6 || occ > anchorMs + 1e-6) continue;
    const px = ((occ - windowStartMs) / ROUTE_MS) * rect.width;
    const dist = Math.abs(px - localX);
    if (dist < 11 && dist < best) {
      best = dist;
      nearest = city;
      nearestMs = occ;
    }
  }

  const dateStr = fmtUtcDate.format(new Date(hoverMs)).toUpperCase();
  el.trackTip.innerHTML = nearest
    ? `<b>${formatClock(utcSecondsOfDay(nearestMs))} UTC</b> · ${fmtUtcDate.format(new Date(nearestMs)).toUpperCase()} · ${nearest.name}`
    : `<b>${formatClock(utcSecondsOfDay(hoverMs))} UTC</b> · ${dateStr}`;
  el.trackTip.style.left = `${clamp(frac * 100, 5, 95)}%`;
  el.trackTip.hidden = false;
}

el.trackWrap.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  event.preventDefault();
  scrub.active = true;
  const wasDemo = cancelDemo();
  if (state.live || wasDemo) {
    state.live = false;
    state.previewEndMs = null;
    syncMode();
  }
  state.scrubbing = true;
  state.simMs = timeMsFromClientX(event.clientX, currentAnchorMs());
  syncTransport();
  updateTrackTip(event.clientX);
  el.trackWrap.setPointerCapture(event.pointerId);
});

el.trackWrap.addEventListener('pointermove', (event) => {
  if (scrub.active) state.simMs = timeMsFromClientX(event.clientX, currentAnchorMs());
  updateTrackTip(event.clientX);
});

function endScrub(event, resume) {
  if (!scrub.active) return;
  scrub.active = false;
  state.scrubbing = false;
  const anchorMs = currentAnchorMs();
  const frac = (state.simMs - (anchorMs - ROUTE_MS)) / ROUTE_MS;
  if (resume && frac >= 0.9995) {
    if (state.previewEndMs !== null) {
      state.simMs = state.previewEndMs;
      syncTransport();
    } else {
      enterLive();
    }
  } else {
    syncTransport();
  }
  try {
    el.trackWrap.releasePointerCapture(event.pointerId);
  } catch {
    /* ignore */
  }
}

el.trackWrap.addEventListener('pointerup', (event) => endScrub(event, true));
el.trackWrap.addEventListener('pointercancel', (event) => endScrub(event, false));
el.trackWrap.addEventListener('pointerleave', () => {
  if (!scrub.active) el.trackTip.hidden = true;
});

// ---------- Fullscreen & keyboard ----------

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await el.viewport.requestFullscreen();
  } catch (error) {
    console.warn('Fullscreen is not available:', error);
  }
}

el.btnFullscreen.addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', () => {
  el.btnFullscreen.classList.toggle('is-active', Boolean(document.fullscreenElement));
  setTimeout(resize, 80);
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    if (cancelDemo()) syncMode();
    if (state.live) {
      state.simMs = Date.now();
      state.live = false;
      state.previewEndMs = null;
      syncMode();
    }
    const step = event.shiftKey ? 1800 : 300;
    const anchorMs = currentAnchorMs();
    state.simMs = clamp(
      state.simMs + (event.key === 'ArrowRight' ? step : -step) * 1000,
      anchorMs - ROUTE_MS,
      anchorMs
    );
    if (state.simMs >= anchorMs - 500) {
      if (state.previewEndMs !== null) state.simMs = state.previewEndMs;
      else enterLive();
    } else {
      syncTransport();
    }
    event.preventDefault();
  } else if (event.key === 'Home') {
    if (cancelDemo()) syncMode();
    if (state.live) {
      state.live = false;
      state.previewEndMs = null;
      syncMode();
    }
    state.simMs = currentAnchorMs() - ROUTE_MS;
    syncTransport();
    event.preventDefault();
  } else if (event.key === 'l' || event.key === 'L') {
    enterLive();
  } else if (event.key === 'f' || event.key === 'F') {
    toggleFullscreen();
  }
});

// ---------- Real clocks ----------

const fmtUtcTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
const fmtUtcDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: '2-digit',
  month: 'short',
});
const fmtLocalTime = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
const fmtLocalZone = new Intl.DateTimeFormat('en-GB', { timeZoneName: 'short' });

function updateRealClocks() {
  const now = new Date();
  setText(el.utcClock, fmtUtcTime.format(now));
  setText(el.utcDate, fmtUtcDate.format(now).toUpperCase());
  setText(el.localClock, fmtLocalTime.format(now));
  const zonePart = fmtLocalZone.formatToParts(now).find((part) => part.type === 'timeZoneName');
  setText(el.localZone, (zonePart?.value || 'LOCAL').toUpperCase());
}

// ---------- HUD ----------

function updateHud(santa, simMs, anchorMs, routeSec, santaActive) {
  const clock = formatClock(utcSecondsOfDay(simMs));
  setText(el.simClock, clock);
  setText(el.simDate, fmtUtcDate.format(new Date(simMs)).toUpperCase());

  const showCountdown = !santaActive;
  if (el.countdown && el.countdown.hidden === showCountdown) {
    el.countdown.hidden = !showCountdown;
    updateAvoidBoxes();
  }
  if (showCountdown) {
    setText(el.countdownV, formatCountdown(nextChristmasStart(simMs) - simMs));
  }

  const frac = clamp((simMs - (anchorMs - ROUTE_MS)) / ROUTE_MS, 0, 1);
  const pctText = `${(frac * 100).toFixed(3)}%`;
  if (pctText !== lastPctText) {
    lastPctText = pctText;
    el.trackFill.style.width = pctText;
    el.trackThumb.style.left = pctText;
    el.trackWrap.setAttribute('aria-valuenow', String(Math.round((1 - frac) * ROUTE_SECONDS / 60)));
    el.trackWrap.setAttribute(
      'aria-valuetext',
      state.live ? 'Live now' : `${clock} UTC, ${((1 - frac) * ROUTE_HOURS).toFixed(1)} hours ago`
    );
  }

  const hoursAgo = Math.max(0, (anchorMs - simMs) / 3600000);
  const note = demoTrek.active
    ? `Demo · ${demoTrek.speed}× · ${fmtUtcDate.format(new Date(simMs)).toUpperCase()}`
    : state.previewEndMs !== null
      ? `Preview · ${fmtUtcDate.format(new Date(simMs)).toUpperCase()}`
      : state.live
        ? 'Now · Live'
        : hoursAgo < 0.05
          ? 'Now'
          : `Looking back · ${hoursAgo.toFixed(1)} h ago`;
  setText(el.timelineNote, note);

  const routePctText = `${(clamp(santaActive ? routeSec / ROUTE_SECONDS : 0, 0, 1) * 100).toFixed(3)}%`;
  if (routePctText !== lastRoutePctText) {
    lastRoutePctText = routePctText;
    el.routeFill.style.width = routePctText;
  }

  updateTicks(simMs, anchorMs);

  const complete = santaActive && routeSec >= ROUTE_SECONDS - 0.01;
  const flyingHome = santaActive && !complete && routeSec >= HOMEWARD_START_SECONDS;
  const statusKey = !santaActive ? 'off' : complete ? 'complete' : flyingHome ? 'home' : 'flight';
  if (statusKey !== lastStatusKey) {
    lastStatusKey = statusKey;
    el.statusCard.classList.toggle('is-off', statusKey === 'off');
    el.statusCard.classList.toggle('is-complete', statusKey === 'complete');
    setText(
      el.statusText,
      statusKey === 'off'
        ? 'Resting'
        : statusKey === 'complete'
          ? 'Mission complete'
          : statusKey === 'home'
            ? 'Flying home'
            : 'In flight'
    );
    el.finale.hidden = statusKey !== 'complete';
    updateAvoidBoxes();
  }

  if (!santaActive) {
    setText(el.latestMicro, 'Next flight · Christmas Day');
    setText(el.statusPlace, 'North Pole');
    setText(el.nextK, 'Next');
    setText(el.nextStop, 'Christmas Day · 25 Dec 00:00 UTC+14');
    el.nextDot.hidden = true;
    el.nextEta.hidden = true;
    setText(el.statGifts, '0');
    setText(el.statHouses, '0');
    return;
  }

  if (statusKey === 'home') {
    setText(el.latestMicro, 'All deliveries complete · heading home');
    setText(el.statusPlace, 'North Pole');
    setText(el.nextK, 'Arrival');
    setText(el.nextStop, "Santa's Workshop");
    el.nextDot.hidden = false;
    el.nextEta.hidden = false;
    setText(el.nextEta, `in ${formatDuration(ROUTE_SECONDS - routeSec)}`);
  } else if (statusKey === 'complete') {
    setText(el.latestMicro, 'All deliveries complete');
    setText(el.statusPlace, 'North Pole');
    setText(el.nextK, 'Route');
    setText(el.nextStop, `All ${route.cities.length} stops complete`);
    el.nextDot.hidden = true;
    el.nextEta.hidden = true;
  } else {
    if (santa.lastCityIndex < 0) {
      setText(el.latestMicro, `Launch · ${route.origin.region}`);
      setText(el.statusPlace, route.origin.name);
    } else {
      const current = route.cities[santa.lastCityIndex];
      setText(el.latestMicro, `Latest delivery · ${current.region}`);
      setText(el.statusPlace, current.name);
    }

    if (santa.nextCityIndex >= 0) {
      const next = route.cities[santa.nextCityIndex];
      setText(el.nextK, 'Next');
      setText(el.nextStop, `${next.name}, ${next.region}`);
      el.nextDot.hidden = false;
      el.nextEta.hidden = false;
      setText(el.nextEta, `in ${formatDuration(next.tSec - routeSec)}`);
    } else {
      setText(el.nextK, 'Route');
      setText(el.nextStop, `All ${route.cities.length} stops complete`);
      el.nextDot.hidden = true;
      el.nextEta.hidden = true;
    }
  }

  const delivered = deliveryAt(route, routeSec);
  setText(el.statGifts, delivered.gifts.toLocaleString('en-US'));
  setText(el.statHouses, delivered.homes.toLocaleString('en-US'));
}

// ---------- Layout ----------

function relativeBox(node, pad) {
  const stageRect = el.stage.getBoundingClientRect();
  const rect = node.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  return {
    x1: rect.left - stageRect.left - pad,
    x2: rect.right - stageRect.left + pad,
    y1: rect.top - stageRect.top - pad,
    y2: rect.bottom - stageRect.top + pad,
  };
}

function updateAvoidBoxes() {
  if (!labels) return;
  const pad = 0.45 * rem;
  const boxes = [
    el.statusCard,
    el.legend,
    el.mapTools,
    el.finale,
    el.launchBanner,
  ]
    .map((node) => relativeBox(node, pad))
    .filter(Boolean);
  labels.setAvoidBoxes(boxes);
}

function resize() {
  const width = el.stage.clientWidth;
  const height = el.stage.clientHeight;
  if (!width || !height) return;
  stageW = width;
  stageH = height;
  rem = width / 120;

  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (width * dpr > 3840) dpr = Math.max(1, 3840 / width);

  if (earth) earth.resize(width, height, dpr);
  if (overlay) overlay.resize(width, height, dpr);
  if (labels) labels.setSize(width, height);
  updateAvoidBoxes();
}

window.addEventListener('resize', resize);
if ('ResizeObserver' in window) {
  new ResizeObserver(resize).observe(el.stage);
}

// ---------- Asset loading ----------

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load image: ${url}`));
    image.src = url;
  });
}

async function loadJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url} (${response.status})`);
  return response.json();
}

function setLoader(progress, message) {
  el.loaderFill.style.width = `${Math.round(clamp(progress, 0, 1) * 100)}%`;
  if (message) setText(el.loaderMsg, message);
}

async function loadAssets() {
  const jobs = [
    ['earth-day.jpg', 'image'],
    ['earth-lights.jpg', 'image'],
    ['earth-clouds.jpg', 'image'],
    ['earth-water.jpg', 'image'],
    ['borders.json', 'json'],
  ];
  let done = 0;
  setLoader(0.06);
  const results = await Promise.all(
    jobs.map(async ([name, kind]) => {
      const data = kind === 'image' ? await loadImage(asset(name)) : await loadJson(asset(name));
      done += 1;
      setLoader(0.08 + 0.8 * (done / jobs.length));
      return data;
    })
  );
  return {
    images: { day: results[0], lights: results[1], clouds: results[2], water: results[3] },
    borders: results[4],
  };
}



// ---------- Main loop ----------

function frame(timestamp) {
  const dt =
    frame.last === undefined ? 0 : Math.min(0.1, Math.max(0, (timestamp - frame.last) / 1000));
  frame.last = timestamp;
  elapsedReal += dt;

  // Demo plays the Christmas route at 60x; live follows the real clock.
  const nowMs = Date.now();
  const demoSample = demoTrek.sample(nowMs);
  if (demoSample.active) {
    state.live = false;
    state.simMs = demoSample.ms;
    if (demoSample.done) {
      if (!demoArrivedAt) demoArrivedAt = nowMs;
      if (nowMs - demoArrivedAt >= DEMO_FINALE_HOLD_MS) {
        demoArrivedAt = 0;
        demoTrek.stop();
        syncDemoButton();
        enterLive();
      }
    } else {
      demoArrivedAt = 0;
    }
  } else if (state.live) {
    state.simMs = nowMs;
  }
  const anchorMs = currentAnchorMs(nowMs);
  const simMs = state.live ? nowMs : state.simMs;
  const santaActive = isChristmasNight(simMs);
  const routeSec = santaActive ? clamp(routeElapsedSeconds(simMs), 0, ROUTE_SECONDS) : 0;
  if (state.santaActive !== santaActive) {
    state.santaActive = santaActive;
    syncTransport();
  }
  const santa = santaActive ? positionAt(route, routeSec) : null;
  updateCamera(dt, santa);

  const camNow = {
    lon: state.camera.lon,
    lat: state.camera.lat,
    zoom: state.camera.zoom,
  };
  const sun = solarPosition(simMs);

  cloudLayer?.sync(nowMs);
  earth.render({ camera: camNow, sun, timeSec: elapsedReal });

  const proj = createProjection(stageW, stageH, camNow);
  const windowSec = LABEL_WINDOW_SECONDS;
  const heading = santa ? headingAt(route, routeSec) : 0;
  const labelState = labels.update({
    t: routeSec,
    windowSec,
    project: (lat, lon) => proj.project(lat, lon),
    screen: (lonU, lat) => proj.screen(lonU, lat),
    santa,
    heading,
  });

  overlay.draw({
    t: routeSec,
    route,
    camera: camNow,
    windowSec,
    placed: labelState.placed,
    active: labelState.active,
    realTime: elapsedReal,
    sun,
    santaActive,
  });
  if (labelState.santaPoint) {
    overlay.drawSantaGlow(labelState.santaPoint, elapsedReal, stageW / 1920);
  }

  updateHud(santa, simMs, anchorMs, routeSec, santaActive);
  if (timestamp - lastRealClockPaint > 200) {
    lastRealClockPaint = timestamp;
    updateRealClocks();
  }
  launchMoment?.update(simMs);
  kiosk?.update(nowMs);

  requestAnimationFrame(frame);
}

// ---------- Boot ----------

async function boot() {
  kiosk = new KioskMode({
    enabled: kioskEnabled,
    returnLiveMs: kioskReturnMs,
    reloadDelayMs: kioskReloadMs,
    getView: () => ({ live: state.live, scrubbing: state.scrubbing }),
    onReturnLive: enterLive,
  });
  kiosk.start();
  setText(el.brandSub, 'Live daylight · Santa flies Christmas Day');
  buildTicks();
  updateRealClocks();
  state.santaActive = isChristmasNight(state.live ? Date.now() : state.simMs);
  syncMode();
  syncTransport();
  resize();

  const { images, borders } = await loadAssets();
  setLoader(0.92, 'Charting the sleigh route…');

  earth = new EarthRenderer(el.earth, images);
  overlay = new OverlayRenderer(el.fx, borders);
  labels = new LabelLayer(el.labelLayer, route, currentAnchorMs());
  launchMoment = new LaunchMoment({ banner: el.launchBanner, onChange: updateAvoidBoxes });
  cloudLayer = new CloudLayer({
    button: el.btnClouds,
    legendItem: el.cloudLegend,
    legendSource: el.cloudSource,
    getView: () => ({
      live: state.live,
      simMs: state.simMs,
      preview: state.previewEndMs !== null,
    }),
  });
  cloudLayer.attachEarth(earth, images.clouds);

  try {
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, 1600)),
    ]);
  } catch {
    /* fonts are optional */
  }

  // Seed the camera on the user's time zone, or on Santa when following during the Christmas flight.
  const seedMs = state.live ? Date.now() : state.simMs;
  const santa0 = isChristmasNight(seedMs)
    ? positionAt(route, clamp(routeElapsedSeconds(seedMs), 0, ROUTE_SECONDS))
    : null;
  const cam = state.camera;
  cam.zoom = cam.targetZoom;
  if (cam.follow && santa0) {
    cam.lon = santa0.lonU;
    cam.lat = 0;
    cam.targetLon = santa0.lonU;
    cam.targetLat = 0;
  } else {
    cam.lon = homeLon;
    cam.lat = 0;
    cam.targetLon = homeLon;
    cam.targetLat = 0;
  }

  resize();
  setLoader(1, 'Cleared for takeoff');
  syncTransport();

  window.__santaDebug = {
    state,
    route,
    enterLive,
    exitLive,
    resize,
    userTimeZone,
    homeLon,
    refreshSatelliteClouds: () => cloudLayer?.refresh(),
    setCloudsEnabled: (enabled) => cloudLayer?.setEnabled(enabled),
    getCloudState: () => cloudLayer?.getState() ?? {},
    getKioskState: () => kiosk?.getState() ?? {},
    getLaunchState: () => launchMoment?.getState() ?? {},
    toggleDemo,
    getDemoState: () => demoTrek.getState(),
  };

  // Fetch the latest satellite clouds without delaying startup.
  cloudLayer.start();

  requestAnimationFrame((timestamp) => {
    frame.last = timestamp;
    frame(timestamp);
    setTimeout(() => {
      el.loader.classList.add('is-hidden');
      window.__santaReady = true;
    }, 160);
  });
}

boot().catch((error) => {
  kiosk?.notifyFailure();
  console.error(error);
  el.loader.classList.add('is-error');
  el.loaderFill.style.width = '100%';
  setText(
    el.loaderMsg,
    `The flight map could not start: ${error.message}. Check that WebGL is enabled, then reload.`
  );
});
