/**
 * Live global cloud cover from NOAA/NESDIS GMGSI longwave infrared satellite imagery.
 *
 * NOAA nowCOAST serves an hourly 2048x1024 world mosaic through a CORS-enabled WMS.
 * The infrared image is bright where cloud tops are cold and dark over warm land and sea,
 * so it is converted into a soft cloud-density mask for the Earth shader.
 *
 * The global mosaic itself updates hourly. The app checks for new frames every 5 minutes
 * and keeps a rolling archive in the browser for look-back clouds.
 */

const NOAA_WMS = 'https://nowcoast.noaa.gov/geoserver/satellite/wms';
const CLOUD_LAYER = 'global_longwave_imagery_mosaic';
const CAPABILITIES_URL = `${NOAA_WMS}?service=WMS&request=GetCapabilities`;

const CAPABILITIES_TIMEOUT_MS = 8000;
const IMAGE_TIMEOUT_MS = 20000;

const MASK_WIDTH = 2048;
const MASK_HEIGHT = 1024;

// Infrared brightness thresholds (0..1). Warm ocean and land stay below CLOUD_LO;
// cold cloud tops rise through CLOUD_LO..CLOUD_HI.
const CLOUD_LO = 0.54;
const CLOUD_HI = 0.82;

const smoothstep = (edge0, edge1, x) => {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function readCloudFrameTimes() {
  const response = await fetch(CAPABILITIES_URL, { cache: 'no-store' });
  if (!response.ok) throw new Error(`NOAA capabilities HTTP ${response.status}`);
  const xml = await response.text();
  const doc = new DOMParser().parseFromString(xml, 'application/xml');

  const layers = [...doc.getElementsByTagName('Layer')];
  const layer = layers.find((node) => {
    const name = node.getElementsByTagName('Name')[0];
    return name && name.textContent.trim() === CLOUD_LAYER;
  });
  if (!layer) return [];

  const dimension = [...layer.getElementsByTagName('Dimension')].find(
    (node) => (node.getAttribute('name') || '').toLowerCase() === 'time'
  );
  if (!dimension) return [];

  const values = dimension.textContent
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const fallback = (dimension.getAttribute('default') || '').trim();
  if (fallback) values.push(fallback);

  const seen = new Set();
  const frames = [];
  for (const value of values) {
    const timeMs = Date.parse(value);
    if (!Number.isFinite(timeMs) || seen.has(timeMs)) continue;
    seen.add(timeMs);
    frames.push({ time: value, timeMs });
  }
  return frames.sort((a, b) => a.timeMs - b.timeMs);
}

/** Read the available WMS frame timestamps, oldest first. */
export function fetchCloudFrameTimes() {
  return withTimeout(readCloudFrameTimes(), CAPABILITIES_TIMEOUT_MS, 'NOAA capabilities timed out');
}

function cloudMapUrl(time) {
  const parts = [
    'service=WMS',
    'version=1.1.1',
    'request=GetMap',
    `layers=${CLOUD_LAYER}`,
    'styles=',
    'format=image/jpeg',
    'srs=EPSG:4326',
    'bbox=-180,-90,180,90',
    `width=${MASK_WIDTH}`,
    `height=${MASK_HEIGHT}`,
  ];
  if (time) parts.push(`time=${encodeURIComponent(time)}`);
  return `${NOAA_WMS}?${parts.join('&')}`;
}

function loadCorsImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.decoding = 'async';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('NOAA satellite image timed out'));
    }, IMAGE_TIMEOUT_MS);

    image.onload = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(image);
    };
    image.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error('Could not load the NOAA satellite image'));
    };
    image.src = url;
  });
}

/**
 * Convert the infrared mosaic into a grayscale cloud-density canvas for WebGL.
 * Missing polar data and cold polar surfaces are faded out near ±60–68° latitude.
 */
export function buildCloudMaskCanvas(image) {
  const canvas = document.createElement('canvas');
  canvas.width = MASK_WIDTH;
  canvas.height = MASK_HEIGHT;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas is not available to process satellite clouds');

  ctx.drawImage(image, 0, 0, MASK_WIDTH, MASK_HEIGHT);
  const frame = ctx.getImageData(0, 0, MASK_WIDTH, MASK_HEIGHT);
  const pixels = frame.data;

  // The NOAA WMS output has a 1px white border on its left edge. Replace it with
  // the adjacent column so the texture wraps cleanly at the International Date Line.
  for (let y = 0; y < MASK_HEIGHT; y += 1) {
    const row = y * MASK_WIDTH * 4;
    pixels[row] = pixels[row + 4];
    pixels[row + 1] = pixels[row + 5];
    pixels[row + 2] = pixels[row + 6];
    pixels[row + 3] = 255;
  }

  const fade = new Float32Array(MASK_HEIGHT);
  for (let y = 0; y < MASK_HEIGHT; y += 1) {
    const lat = 90 - ((y + 0.5) / MASK_HEIGHT) * 180;
    fade[y] = 1 - smoothstep(60, 68, Math.abs(lat));
  }

  for (let y = 0; y < MASK_HEIGHT; y += 1) {
    const rowFade = fade[y];
    let i = y * MASK_WIDTH * 4;
    for (let x = 0; x < MASK_WIDTH; x += 1, i += 4) {
      const lum =
        (pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114) / 255;
      const density = smoothstep(CLOUD_LO, CLOUD_HI, lum) * rowFade;
      const value = Math.round(density * 255);
      pixels[i] = value;
      pixels[i + 1] = value;
      pixels[i + 2] = value;
      pixels[i + 3] = 255;
    }
  }

  ctx.putImageData(frame, 0, 0);
  return canvas;
}

/** Fetch and prepare the cloud mask for one WMS time, or the latest frame when time is null. */
export async function fetchSatelliteCloudsAt(time = null) {
  const image = await loadCorsImage(cloudMapUrl(time));
  const canvas = buildCloudMaskCanvas(image);
  const parsed = time ? Date.parse(time) : NaN;
  return {
    canvas,
    time: time || null,
    timeMs: Number.isFinite(parsed) ? parsed : null,
  };
}

/** Load the newest cloud frame together with all timestamps NOAA currently lists. */
export async function fetchLatestSatelliteClouds() {
  let frames = [];
  try {
    frames = await fetchCloudFrameTimes();
  } catch (error) {
    console.warn('NOAA cloud timestamps unavailable; requesting the latest map.', error);
  }
  const latest = frames[frames.length - 1] || null;
  const frame = await fetchSatelliteCloudsAt(latest ? latest.time : null);
  return { ...frame, times: frames };
}
