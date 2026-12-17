import './styles.css';
import { EarthRenderer } from './map/earth.js';
import { OverlayRenderer } from './map/overlay.js';
import { LabelLayer } from './ui/labels.js';
import {
  DAY_SECONDS,
  DAY_MS,
  TOTAL_GIFTS,
  buildRoute,
  formatDuration,
  headingAt,
  positionAt,
  formatClock,
  utcSecondsOfDay,
  occurrenceAtOrBefore,
} from './lib/route.js';
import { solarPosition } from './lib/astro.js';
import { clamp, createProjection, smoothstep } from './lib/geo.js';

const FIT_ZOOM = 1.125; // All latitudes fit a 16:9 stage at this zoom.
const MIN_ZOOM = 1.0;
const MAX_ZOOM = 7.0;
const SPEEDS = [1, 60, 600, 1800];
const SPEED_NOTES = {
  1: 'REAL TIME',
  60: '1 MIN / SEC',
  600: '10 MIN / SEC',
  1800: '30 MIN / SEC',
};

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
  statStops: $('stat-stops'),
  routeFill: $('route-fill'),
  mapTools: $('map-tools'),
  btnZoomIn: $('btn-zoom-in'),
  btnZoomOut: $('btn-zoom-out'),
  btnResetView: $('btn-reset-view'),
  btnFollow: $('btn-follow'),
  legend: $('legend'),
  finale: $('finale'),
  dock: $('dock'),
  btnPlay: $('btn-play'),
  btnRestart: $('btn-restart'),
  simClock: $('sim-clock'),
  simDate: $('sim-date'),
  trackWrap: $('track-wrap'),
  trackFill: $('track-fill'),
  trackThumb: $('track-thumb'),
  trackTicks: $('track-ticks'),
  trackTip: $('track-tip'),
  speedNote: $('speed-note'),
  speedChips: [...document.querySelectorAll('.speed-chip')],
  loader: $('loader'),
  loaderFill: $('loader-fill'),
  loaderMsg: $('loader-msg'),
};

const route = buildRoute();
const params = new URLSearchParams(window.location.search);
const bootNow = Date.now();

const state = {
  live: true, // Live follows the real UTC clock; replay freezes or plays a past moment.
  simMs: bootNow,
  playing: false,
  speed: 600,
  scrubbing: false,
  camera: {
    lon: 0,
    lat: 0,
    zoom: FIT_ZOOM,
    targetZoom: FIT_ZOOM,
    targetLon: 0,
    targetLat: 0,
    follow: true,
  },
};

let stageW = 1920;
let stageH = 1080;
let rem = 16;
let earth = null;
let overlay = null;
let labels = null;
let elapsedReal = 0;
let lastComplete = null;
let lastRealClockPaint = -1;
let lastPctText = '';
let lastRoutePctText = '';
let lastTicksWindowMs = -Infinity;
const pointers = new Map();
let dragState = null;
const scrub = { active: false, wasPlaying: false };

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

function labelWindowSeconds(speed) {
  // A callout lives ~3.6 real seconds. At high speed it is capped so busy clusters stay legible.
  const simMinutesPerRealSecond = Math.max(60, speed) / 60;
  return clamp(3.6 * simMinutesPerRealSecond, 20, 64) * 60;
}

function maxCenterLat(zoom) {
  const aspect = stageW / stageH;
  const latSpan = 360 / (zoom * aspect);
  return Math.max(0, 90 - Math.min(90, latSpan / 2));
}

// ---------- URL parameters ----------

const speedParam = Number(params.get('speed'));
if (SPEEDS.includes(speedParam)) state.speed = speedParam;
if (params.get('follow') === '0') state.camera.follow = false;

const zoomParam = Number(params.get('zoom'));
if (Number.isFinite(zoomParam)) {
  state.camera.zoom = state.camera.targetZoom = clamp(zoomParam, MIN_ZOOM, MAX_ZOOM);
}

// ?t=HH:MM opens the most recent occurrence of that UTC time in the last 24 hours.
const tParam = parseClockParam(params.get('t'));
if (params.get('live') !== '1' && tParam !== null) {
  state.live = false;
  state.simMs = occurrenceAtOrBefore(bootNow, tParam % DAY_SECONDS);
  state.playing = params.get('play') === '1';
} else if (params.get('live') !== '1' && params.get('play') === '1') {
  state.live = false;
  state.simMs = bootNow - DAY_MS;
  state.playing = true;
}

// ---------- Mode / transport sync ----------

function syncMode() {
  el.modeBadge.classList.toggle('is-live', state.live);
  setText(el.modeText, state.live ? 'Live · real daylight' : 'Replay · last 24 hours');
  el.modeBadge.title = state.live
    ? 'Live view: the terminator follows the real UTC clock. Entertainment only.'
    : 'Replay of the last 24 hours. Press Go live to return to now.';
  el.liveBtn.hidden = state.live;
}

function syncSpeed() {
  for (const button of el.speedChips) {
    const active = !state.live && Number(button.dataset.speed) === state.speed;
    button.classList.toggle('is-active', active);
    button.disabled = state.live;
    button.style.opacity = state.live ? '0.42' : '';
    button.style.cursor = state.live ? 'not-allowed' : '';
    button.setAttribute('aria-pressed', String(active));
    button.title = state.live
      ? 'Replay speed — slide the timeline back to use'
      : SPEED_NOTES[Number(button.dataset.speed)] || '';
  }
  setText(el.speedNote, state.live ? 'LIVE 1×' : SPEED_NOTES[state.speed] || `${state.speed}×`);
}

function syncTransport() {
  const playing = state.live || (state.playing && !state.scrubbing);
  el.btnPlay.classList.toggle('is-playing', playing);
  el.btnPlay.classList.remove('is-hint');
  el.btnPlay.setAttribute('aria-label', state.live ? 'Pause live' : playing ? 'Pause replay' : 'Play replay');
  el.btnPlay.title = state.live
    ? 'Pause live (Space)'
    : playing
      ? 'Pause replay (Space)'
      : 'Play replay (Space)';

  el.btnFollow.classList.toggle('is-active', state.camera.follow);
  el.btnFollow.setAttribute('aria-pressed', String(state.camera.follow));
  el.btnFollow.title = state.camera.follow
    ? 'Following Santa — click for free look'
    : 'Free look — click to follow Santa';
}

function enterLive() {
  state.live = true;
  state.playing = false;
  state.scrubbing = false;
  state.simMs = Date.now();
  syncMode();
  syncSpeed();
  syncTransport();
  return true;
}

function exitLive() {
  if (!state.live) return;
  state.simMs = Date.now();
  state.live = false;
  state.playing = false;
  syncMode();
  syncSpeed();
  syncTransport();
}

function startReplay() {
  state.live = false;
  state.playing = true;
  state.scrubbing = false;
  state.simMs = Date.now() - DAY_MS;
  syncMode();
  syncSpeed();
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

function updateTicks(simMs, nowMs) {
  const ticks = el.trackTicks.children;
  const refreshWindow = Math.abs(nowMs - lastTicksWindowMs) > 1000;
  if (refreshWindow) lastTicksWindowMs = nowMs;
  for (let i = 0; i < ticks.length; i += 1) {
    const tick = ticks[i];
    if (refreshWindow || tick.__occ === undefined) {
      const occ = occurrenceAtOrBefore(nowMs, Number(tick.dataset.t) % DAY_SECONDS);
      tick.__occ = occ;
      const frac = clamp((occ - (nowMs - DAY_MS)) / DAY_MS, 0, 1);
      tick.style.left = `${(frac * 100).toFixed(4)}%`;
    }
    tick.classList.toggle('is-passed', tick.__occ <= simMs + 1e-6);
  }
}

// ---------- Camera ----------

function updateCamera(dt, santa) {
  const cam = state.camera;
  const targetMaxLat = maxCenterLat(cam.targetZoom);

  if (cam.follow) {
    const focus = smoothstep(FIT_ZOOM, 2.5, cam.targetZoom);
    cam.targetLat = clamp(santa.lat * (0.15 + 0.72 * focus), -targetMaxLat, targetMaxLat);
    // Keep the target in the same unwrapped longitude frame as the current camera.
    cam.targetLon = santa.lonU + 360 * Math.round((cam.lon - santa.lonU) / 360);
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
  state.camera.follow = true;
  syncTransport();
});
el.btnFollow.addEventListener('click', () => setFollow(!state.camera.follow));

// ---------- Playback ----------

function togglePlay() {
  if (state.live) {
    exitLive();
    return;
  }
  state.playing = !state.playing;
  syncTransport();
}

el.btnPlay.addEventListener('click', togglePlay);
el.btnRestart.addEventListener('click', startReplay);

for (const button of el.speedChips) {
  button.addEventListener('click', () => {
    if (state.live) return;
    state.speed = Number(button.dataset.speed);
    if (!SPEEDS.includes(state.speed)) state.speed = 600;
    syncSpeed();
    syncTransport();
  });
}

el.liveBtn.addEventListener('click', () => enterLive());

// ---------- Timeline scrub + hover tooltip ----------

function timeMsFromClientX(clientX, nowMs = Date.now()) {
  const rect = el.trackWrap.getBoundingClientRect();
  const frac = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
  return nowMs - DAY_MS + frac * DAY_MS;
}

function updateTrackTip(clientX) {
  const rect = el.trackWrap.getBoundingClientRect();
  const localX = clamp(clientX - rect.left, 0, rect.width);
  const frac = localX / Math.max(1, rect.width);
  const nowMs = Date.now();
  const hoverMs = nowMs - DAY_MS + frac * DAY_MS;

  let nearest = null;
  let best = Infinity;
  for (const city of route.cities) {
    if (!city.highlight) continue;
    const occ = occurrenceAtOrBefore(nowMs, city.tSec % DAY_SECONDS);
    const px = ((occ - (nowMs - DAY_MS)) / DAY_MS) * rect.width;
    const dist = Math.abs(px - localX);
    if (dist < 11 && dist < best) {
      best = dist;
      nearest = city;
    }
  }

  const dateStr = fmtUtcDate.format(new Date(hoverMs)).toUpperCase();
  el.trackTip.innerHTML = nearest
    ? `<b>${formatClock(nearest.tSec % DAY_SECONDS)} UTC</b> · ${dateStr} · ${nearest.name}`
    : `<b>${formatClock(utcSecondsOfDay(hoverMs))} UTC</b> · ${dateStr}`;
  el.trackTip.style.left = `${clamp(frac * 100, 5, 95)}%`;
  el.trackTip.hidden = false;
}

el.trackWrap.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  event.preventDefault();
  scrub.active = true;
  scrub.wasPlaying = !state.live && state.playing;
  if (state.live) {
    state.live = false;
    state.playing = false;
    syncMode();
    syncSpeed();
  }
  state.playing = false;
  state.scrubbing = true;
  state.simMs = timeMsFromClientX(event.clientX);
  syncTransport();
  updateTrackTip(event.clientX);
  el.trackWrap.setPointerCapture(event.pointerId);
});

el.trackWrap.addEventListener('pointermove', (event) => {
  if (scrub.active) state.simMs = timeMsFromClientX(event.clientX);
  updateTrackTip(event.clientX);
});

function endScrub(event, resume) {
  if (!scrub.active) return;
  scrub.active = false;
  state.scrubbing = false;
  const nowMs = Date.now();
  const frac = (state.simMs - (nowMs - DAY_MS)) / DAY_MS;
  if (resume && frac >= 0.9995) {
    enterLive();
  } else {
    if (resume && scrub.wasPlaying && state.simMs < nowMs) state.playing = true;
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
  const target = event.target;
  const onButton = target instanceof Element && target.closest('button');

  if (event.code === 'Space') {
    if (onButton) return;
    event.preventDefault();
    togglePlay();
  } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    if (state.live) {
      state.simMs = Date.now();
      state.live = false;
      state.playing = false;
      syncMode();
      syncSpeed();
    }
    const step = event.shiftKey ? 1800 : 300;
    const nowMs = Date.now();
    state.simMs = clamp(
      state.simMs + (event.key === 'ArrowRight' ? step : -step) * 1000,
      nowMs - DAY_MS,
      nowMs
    );
    if (state.simMs >= nowMs - 500) enterLive();
    else syncTransport();
    event.preventDefault();
  } else if (event.key === 'Home') {
    state.live = false;
    state.playing = false;
    state.simMs = Date.now() - DAY_MS;
    syncMode();
    syncSpeed();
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

function updateHud(santa, simMs, nowMs, routeSec) {
  const clock = formatClock(routeSec);
  setText(el.simClock, clock);
  setText(el.simDate, fmtUtcDate.format(new Date(simMs)).toUpperCase());

  const frac = clamp((simMs - (nowMs - DAY_MS)) / DAY_MS, 0, 1);
  const pctText = `${(frac * 100).toFixed(3)}%`;
  if (pctText !== lastPctText) {
    lastPctText = pctText;
    el.trackFill.style.width = pctText;
    el.trackThumb.style.left = pctText;
    el.trackWrap.setAttribute('aria-valuenow', String(Math.round((1 - frac) * 1440)));
    el.trackWrap.setAttribute(
      'aria-valuetext',
      state.live ? 'Live now' : `${clock} UTC, ${((1 - frac) * 24).toFixed(1)} hours ago`
    );
  }

  const routePctText = `${(clamp(routeSec / DAY_SECONDS, 0, 1) * 100).toFixed(3)}%`;
  if (routePctText !== lastRoutePctText) {
    lastRoutePctText = routePctText;
    el.routeFill.style.width = routePctText;
  }

  updateTicks(simMs, nowMs);

  const current = route.cities[santa.lastCityIndex];
  setText(el.latestMicro, `Latest delivery · ${current.region}`);
  setText(el.statusPlace, current.name);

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

  const complete = routeSec >= DAY_SECONDS - 0.01;
  if (complete !== lastComplete) {
    lastComplete = complete;
    el.statusCard.classList.toggle('is-complete', complete);
    setText(el.statusText, complete ? 'Mission complete' : 'In flight');
    el.finale.hidden = !complete;
    updateAvoidBoxes();
  }

  const gifts = Math.floor(TOTAL_GIFTS * clamp(routeSec / DAY_SECONDS, 0, 1));
  setText(el.statGifts, gifts.toLocaleString('en-US'));
  setText(el.statStops, `${santa.passedCount} / ${route.cities.length}`);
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
  const boxes = [el.statusCard, el.legend, el.mapTools, el.finale]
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

  // Live follows the real clock; replay advances toward now at the chosen speed.
  const nowMs = Date.now();
  if (state.live) {
    state.simMs = nowMs;
  } else if (state.playing && !state.scrubbing) {
    state.simMs += dt * state.speed * 1000;
    if (state.simMs >= nowMs) enterLive();
  }

  const simMs = state.live ? Date.now() : state.simMs;
  const routeSec = utcSecondsOfDay(simMs);
  const santa = positionAt(route, routeSec);
  updateCamera(dt, santa);

  const camNow = {
    lon: state.camera.lon,
    lat: state.camera.lat,
    zoom: state.camera.zoom,
  };
  const sun = solarPosition(simMs);

  earth.render({ camera: camNow, sun, timeSec: elapsedReal });

  const proj = createProjection(stageW, stageH, camNow);
  const windowSec = labelWindowSeconds(state.live ? 1 : state.speed);
  const heading = headingAt(route, routeSec);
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
  });
  overlay.drawSantaGlow(labelState.santaPoint, elapsedReal, stageW / 1920);

  updateHud(santa, simMs, nowMs, routeSec);
  if (timestamp - lastRealClockPaint > 200) {
    lastRealClockPaint = timestamp;
    updateRealClocks();
  }

  requestAnimationFrame(frame);
}

// ---------- Boot ----------

async function boot() {
  setText(el.brandSub, 'Live flight · 24-hour loop');
  buildTicks();
  updateRealClocks();
  syncSpeed();
  syncMode();
  syncTransport();
  resize();

  const { images, borders } = await loadAssets();
  setLoader(0.92, 'Charting the sleigh route…');

  earth = new EarthRenderer(el.earth, images);
  overlay = new OverlayRenderer(el.fx, borders);
  labels = new LabelLayer(el.labelLayer, route, Date.now());

  try {
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, 1600)),
    ]);
  } catch {
    /* fonts are optional */
  }

  // Seed the camera on Santa so the first painted frame is already composed.
  const santa0 = positionAt(route, utcSecondsOfDay(state.live ? Date.now() : state.simMs));
  const cam = state.camera;
  cam.zoom = cam.targetZoom;
  cam.lon = santa0.lonU;
  cam.lat = 0;
  cam.targetLon = santa0.lonU;
  cam.targetLat = 0;

  resize();
  setLoader(1, 'Cleared for takeoff');
  syncTransport();

  window.__santaDebug = {
    state,
    route,
    enterLive,
    exitLive,
    startReplay,
    resize,
  };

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
  console.error(error);
  el.loader.classList.add('is-error');
  el.loaderFill.style.width = '100%';
  setText(
    el.loaderMsg,
    `The flight map could not start: ${error.message}. Check that WebGL is enabled, then reload.`
  );
});
