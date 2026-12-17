import './styles.css';
import { EarthRenderer } from './map/earth.js';
import { OverlayRenderer } from './map/overlay.js';
import { LabelLayer } from './ui/labels.js';
import {
  DAY_SECONDS,
  TOTAL_GIFTS,
  buildRoute,
  formatDuration,
  getSession,
  headingAt,
  positionAt,
  formatClock,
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
const session = getSession();
const params = new URLSearchParams(window.location.search);

const state = {
  t: 6 * 60, // Open on a lively 00:06 UTC view above London; press play to fly.
  playing: false,
  speed: 600,
  live: false,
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
let lastPassed = -1;
let lastComplete = null;
let lastRealClockPaint = -1;
let lastPctText = '';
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

const tParam = parseClockParam(params.get('t'));
if (tParam !== null) state.t = tParam;

const speedParam = Number(params.get('speed'));
if (SPEEDS.includes(speedParam)) state.speed = speedParam;
if (params.get('play') === '1') state.playing = true;
if (params.get('follow') === '0') state.camera.follow = false;

const zoomParam = Number(params.get('zoom'));
if (Number.isFinite(zoomParam)) {
  state.camera.zoom = state.camera.targetZoom = clamp(zoomParam, MIN_ZOOM, MAX_ZOOM);
}

// ---------- Mode / transport sync ----------

function syncMode() {
  el.modeBadge.classList.toggle('is-live', state.live);
  setText(el.modeText, state.live ? 'Live clock · Christmas Day' : 'Entertainment simulation');
  el.modeBadge.title = state.live
    ? 'Sleigh synced to the real UTC clock. Entertainment only.'
    : 'An entertainment simulation, not a real flight';
  el.liveBtn.hidden = !session.liveAvailable || state.live;
}

function syncSpeed() {
  for (const button of el.speedChips) {
    const active = Number(button.dataset.speed) === state.speed;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  setText(el.speedNote, SPEED_NOTES[state.speed] || `${state.speed}×`);
}

function syncTransport() {
  const playing = state.playing && !state.scrubbing;
  const atEnd = state.t >= DAY_SECONDS - 0.01 && !playing;
  el.btnPlay.classList.toggle('is-playing', playing);
  el.btnPlay.classList.toggle('is-hint', !playing && state.t < 1 && !state.live);
  el.btnPlay.setAttribute('aria-label', playing ? 'Pause' : atEnd ? 'Replay from 00:00' : 'Play');
  el.btnPlay.title = playing ? 'Pause (Space)' : atEnd ? 'Replay (Space)' : 'Play (Space)';

  el.btnFollow.classList.toggle('is-active', state.camera.follow);
  el.btnFollow.setAttribute('aria-pressed', String(state.camera.follow));
  el.btnFollow.title = state.camera.follow
    ? 'Following Santa — click for free look'
    : 'Free look — click to follow Santa';
}

function enterLive() {
  if (!session.liveAvailable) return false;
  state.live = true;
  state.speed = 1;
  state.playing = true;
  state.t = clamp(session.liveOffset, 0, DAY_SECONDS);
  syncMode();
  syncSpeed();
  syncTransport();
  return true;
}

function exitLive() {
  if (!state.live) return;
  state.live = false;
  syncMode();
}

// Live mode is the default if the page is opened during Christmas Day (UTC) with no demo parameters.
const hasDemoParams = params.has('t') || params.has('play') || params.has('speed') || params.has('live');
if (session.liveAvailable && (params.get('live') === '1' || !hasDemoParams)) {
  enterLive();
}

// ---------- Timeline ticks ----------

function buildTicks() {
  const fragment = document.createDocumentFragment();
  route.cities.forEach((city, index) => {
    const tick = document.createElement('span');
    const major = index === 0 || index === route.cities.length - 1 || index % 5 === 0;
    tick.className = 'tick' + (major ? ' is-major' : '') + (index === route.cities.length - 1 ? ' is-end' : '');
    tick.style.left = `${(city.tSec / DAY_SECONDS) * 100}%`;
    fragment.appendChild(tick);
  });
  el.trackTicks.replaceChildren(fragment);
  lastPassed = -1;
}

function updateTicks(passedCount) {
  if (passedCount === lastPassed) return;
  const ticks = el.trackTicks.children;
  for (let i = 0; i < ticks.length; i += 1) {
    ticks[i].classList.toggle('is-passed', i < passedCount);
  }
  lastPassed = passedCount;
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
    state.playing = false;
    syncTransport();
    return;
  }
  if (state.playing) {
    state.playing = false;
  } else {
    if (state.t >= DAY_SECONDS - 0.01) state.t = 0;
    state.playing = true;
  }
  syncTransport();
}

el.btnPlay.addEventListener('click', togglePlay);

el.btnRestart.addEventListener('click', () => {
  if (state.live) exitLive();
  state.t = 0;
  syncTransport();
});

for (const button of el.speedChips) {
  button.addEventListener('click', () => {
    if (state.live) exitLive();
    state.speed = Number(button.dataset.speed);
    if (!SPEEDS.includes(state.speed)) state.speed = 600;
    syncSpeed();
    syncTransport();
  });
}

el.liveBtn.addEventListener('click', () => enterLive());

// ---------- Timeline scrub + hover tooltip ----------

function timeFromClientX(clientX) {
  const rect = el.trackWrap.getBoundingClientRect();
  const frac = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
  return frac * DAY_SECONDS;
}

function updateTrackTip(clientX) {
  const rect = el.trackWrap.getBoundingClientRect();
  const localX = clamp(clientX - rect.left, 0, rect.width);
  const frac = localX / Math.max(1, rect.width);
  const t = frac * DAY_SECONDS;

  let nearest = null;
  let best = Infinity;
  for (const city of route.cities) {
    const px = (city.tSec / DAY_SECONDS) * rect.width;
    const dist = Math.abs(px - localX);
    if (dist < 11 && dist < best) {
      best = dist;
      nearest = city;
    }
  }

  el.trackTip.innerHTML = nearest
    ? `<b>${formatClock(nearest.tSec)} UTC</b> · ${nearest.name}`
    : `<b>${formatClock(t)} UTC</b>`;
  el.trackTip.style.left = `${clamp(frac * 100, 5, 95)}%`;
  el.trackTip.hidden = false;
}

el.trackWrap.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  event.preventDefault();
  scrub.active = true;
  scrub.wasPlaying = state.playing && !state.live;
  if (state.live) exitLive();
  state.playing = false;
  state.scrubbing = true;
  state.t = timeFromClientX(event.clientX);
  if (state.t >= DAY_SECONDS - 1e-9) state.t = DAY_SECONDS;
  syncTransport();
  updateTrackTip(event.clientX);
  el.trackWrap.setPointerCapture(event.pointerId);
});

el.trackWrap.addEventListener('pointermove', (event) => {
  if (scrub.active) {
    state.t = timeFromClientX(event.clientX);
    if (state.t >= DAY_SECONDS - 1e-9) state.t = DAY_SECONDS;
  }
  updateTrackTip(event.clientX);
});

function endScrub(event, resume) {
  if (!scrub.active) return;
  scrub.active = false;
  state.scrubbing = false;
  if (resume && scrub.wasPlaying && state.t < DAY_SECONDS) state.playing = true;
  syncTransport();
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
    if (state.live) exitLive();
    const step = event.shiftKey ? 1800 : 300;
    state.t = clamp(state.t + (event.key === 'ArrowRight' ? step : -step), 0, DAY_SECONDS);
    if (state.t >= DAY_SECONDS) state.playing = false;
    syncTransport();
    event.preventDefault();
  } else if (event.key === 'Home') {
    if (state.live) exitLive();
    state.t = 0;
    syncTransport();
    event.preventDefault();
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

function updateHud(santa) {
  const t = state.t;
  const clock = formatClock(t);
  setText(el.simClock, clock);

  const pct = clamp(t / DAY_SECONDS, 0, 1) * 100;
  const pctText = `${pct.toFixed(3)}%`;
  if (pctText !== lastPctText) {
    lastPctText = pctText;
    el.trackFill.style.width = pctText;
    el.trackThumb.style.left = pctText;
    el.routeFill.style.width = pctText;
    el.trackWrap.setAttribute('aria-valuenow', String(Math.round(t / 60)));
    el.trackWrap.setAttribute('aria-valuetext', `${clock} UTC, ${state.live ? 'live' : 'simulation'}`);
  }

  updateTicks(santa.passedCount);

  const current = route.cities[santa.lastCityIndex];
  setText(el.latestMicro, `Latest delivery · ${current.region}`);
  setText(el.statusPlace, current.name);

  if (santa.nextCityIndex >= 0) {
    const next = route.cities[santa.nextCityIndex];
    setText(el.nextK, 'Next');
    setText(el.nextStop, `${next.name}, ${next.region}`);
    el.nextDot.hidden = false;
    el.nextEta.hidden = false;
    setText(el.nextEta, `in ${formatDuration(next.tSec - t)}`);
  } else {
    setText(el.nextK, 'Route');
    setText(el.nextStop, `All ${route.cities.length} stops complete`);
    el.nextDot.hidden = true;
    el.nextEta.hidden = true;
  }

  const complete = t >= DAY_SECONDS - 0.01;
  if (complete !== lastComplete) {
    lastComplete = complete;
    el.statusCard.classList.toggle('is-complete', complete);
    setText(el.statusText, complete ? 'Mission complete' : 'In flight');
    el.finale.hidden = !complete;
    updateAvoidBoxes();
  }

  const gifts = Math.floor(TOTAL_GIFTS * clamp(t / DAY_SECONDS, 0, 1));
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

  // Advance simulation time (live clock or playback).
  if (state.live) {
    const liveSec = (Date.now() - session.startMs) / 1000;
    if (liveSec >= DAY_SECONDS) {
      state.t = DAY_SECONDS;
      state.live = false;
      state.playing = false;
      syncMode();
      syncTransport();
    } else {
      state.t = Math.max(0, liveSec);
    }
  } else if (state.playing && !state.scrubbing) {
    state.t += dt * state.speed;
    if (state.t >= DAY_SECONDS) {
      state.t = DAY_SECONDS;
      state.playing = false;
      syncTransport();
    }
  }

  const santa = positionAt(route, state.t);
  updateCamera(dt, santa);

  const camNow = {
    lon: state.camera.lon,
    lat: state.camera.lat,
    zoom: state.camera.zoom,
  };
  const sun = solarPosition(session.startMs + state.t * 1000);

  earth.render({ camera: camNow, sun, timeSec: elapsedReal });

  const proj = createProjection(stageW, stageH, camNow);
  const windowSec = labelWindowSeconds(state.speed);
  const heading = headingAt(route, state.t);
  const labelState = labels.update({
    t: state.t,
    windowSec,
    project: (lat, lon) => proj.project(lat, lon),
    screen: (lonU, lat) => proj.screen(lonU, lat),
    santa,
    heading,
  });

  overlay.draw({
    t: state.t,
    route,
    camera: camNow,
    windowSec,
    placed: labelState.placed,
    active: labelState.active,
    realTime: elapsedReal,
  });
  overlay.drawSantaGlow(labelState.santaPoint, elapsedReal, stageW / 1920);

  updateHud(santa);
  if (timestamp - lastRealClockPaint > 200) {
    lastRealClockPaint = timestamp;
    updateRealClocks();
  }

  requestAnimationFrame(frame);
}

// ---------- Boot ----------

async function boot() {
  if (el.simDate) setText(el.simDate, '25 DEC');
  setText(el.brandSub, `Christmas Day · 25 December ${session.year}`);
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
  labels = new LabelLayer(el.labelLayer, route, session.startMs);

  try {
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, 1600)),
    ]);
  } catch {
    /* fonts are optional */
  }

  // Seed the camera on Santa so the first painted frame is already composed.
  const santa0 = positionAt(route, state.t);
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
    session,
    enterLive,
    exitLive,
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
