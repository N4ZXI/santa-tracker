#!/usr/bin/env node
/**
 * Prepares the source imagery, country borders, and fonts used by the tracker.
 *
 * Sources are public-domain NASA imagery (via the three-globe examples), Natural Earth
 * borders, and SIL OFL fonts. Downloads are cached in .asset-cache/ so repeat runs are fast.
 * Outputs go to public/assets/ and src/assets/fonts/ and are not committed.
 *
 * Run with: npm run assets
 */
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = path.join(ROOT, '.asset-cache');
const OUT_ASSETS = path.join(ROOT, 'public', 'assets');
const OUT_FONTS = path.join(ROOT, 'src', 'assets', 'fonts');

const BROWSER_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

const SOURCES = {
  day: 'https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg',
  night: 'https://unpkg.com/three-globe/example/img/earth-night.jpg',
  clouds: 'https://unpkg.com/three-globe/example/clouds/clouds.png',
  water: 'https://unpkg.com/three-globe/example/img/earth-water.png',
  borders:
    'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson',
};

const FONTS = [
  {
    file: 'sora-latin.woff2',
    url: 'https://fonts.gstatic.com/s/sora/v17/xMQbuFFYT72XzQUpDg.woff2',
  },
  {
    file: 'dm-mono-400-latin.woff2',
    url: 'https://fonts.gstatic.com/s/dmmono/v16/aFTU7PB1QTsUX8KYthqQBA.woff2',
  },
  {
    file: 'dm-mono-500-latin.woff2',
    url: 'https://fonts.gstatic.com/s/dmmono/v16/aFTR7PB1QTsUX8KYvumzEYOtbQ.woff2',
  },
];

const LICENSES = [
  {
    file: 'OFL-Sora.txt',
    url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/sora/OFL.txt',
  },
  {
    file: 'OFL-DM-Mono.txt',
    url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/dmmono/OFL.txt',
  },
];

async function fileExists(file) {
  try {
    const info = await stat(file);
    return info.size > 0;
  } catch {
    return false;
  }
}

/** Download a URL once into .asset-cache/ and return the cached path. */
async function cachedDownload(url, filename, { required = true } = {}) {
  const cacheFile = path.join(CACHE_DIR, filename);
  if (await fileExists(cacheFile)) return cacheFile;

  try {
    const response = await fetch(url, {
      redirect: 'follow',
      headers: { 'User-Agent': BROWSER_UA },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length === 0) throw new Error('empty response');
    await writeFile(cacheFile, bytes);
    return cacheFile;
  } catch (error) {
    if (required) throw new Error(`Could not download ${url}: ${error.message}`);
    console.warn(`  ! Optional download skipped (${filename}): ${error.message}`);
    return null;
  }
}

async function prepareDay(sourcePath) {
  await sharp(sourcePath)
    .flatten({ background: '#000000' })
    .jpeg({ quality: 88, mozjpeg: true })
    .toFile(path.join(OUT_ASSETS, 'earth-day.jpg'));
}

async function prepareWater(sourcePath) {
  await sharp(sourcePath)
    .flatten({ background: '#000000' })
    .resize(2048, 1024, { fit: 'fill', kernel: 'lanczos3' })
    .jpeg({ quality: 88, mozjpeg: true })
    .toFile(path.join(OUT_ASSETS, 'earth-water.jpg'));
}

/**
 * Estimate population density from the night texture:
 * warm/bright city pixels are kept; the blue ocean/land glow is removed.
 */
async function prepareLights(sourcePath) {
  const { data, info } = await sharp(sourcePath)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  if (info.channels !== 3) throw new Error(`Unexpected night texture channels: ${info.channels}`);

  const pixels = info.width * info.height;
  const out = Buffer.alloc(pixels);
  for (let i = 0, j = 0; i < pixels; i += 1, j += 3) {
    // In 0..255 units: r*0.70 + g*0.34 - b*0.66, minus a small background floor.
    const key = Math.max(0, data[j] * 0.70 + data[j + 1] * 0.34 - data[j + 2] * 0.66 - 1.53);
    out[i] = Math.round(Math.min(1, (key * 5.0) / 255) ** 0.68 * 255);
  }

  await sharp(out, { raw: { width: info.width, height: info.height, channels: 1 } })
    .jpeg({ quality: 90, mozjpeg: true })
    .toFile(path.join(OUT_ASSETS, 'earth-lights.jpg'));
}

/** Use the alpha channel of the cloud image as a soft cloud-density mask. */
async function prepareClouds(sourcePath) {
  const { data, info } = await sharp(sourcePath)
    .ensureAlpha()
    .extractChannel(3)
    .resize(2048, 1024, { fit: 'fill', kernel: 'lanczos3' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  if (info.channels !== 1) throw new Error(`Unexpected cloud mask channels: ${info.channels}`);

  const pixels = info.width * info.height;
  const out = Buffer.alloc(pixels);
  for (let i = 0; i < pixels; i += 1) {
    const density = Math.max(0, Math.min(1, (data[i] / 255 - 0.10) * 1.35));
    out[i] = Math.round(density * 255);
  }

  await sharp(out, { raw: { width: info.width, height: info.height, channels: 1 } })
    .jpeg({ quality: 86, mozjpeg: true })
    .toFile(path.join(OUT_ASSETS, 'earth-clouds.jpg'));
}

/** Iterative Douglas–Peucker simplification for a single ring. */
function simplifyRing(points, epsilon) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  const eps2 = epsilon * epsilon;

  while (stack.length) {
    const [start, end] = stack.pop();
    if (end <= start + 1) continue;
    const ax = points[start][0];
    const ay = points[start][1];
    const bx = points[end][0];
    const by = points[end][1];
    const dx = bx - ax;
    const dy = by - ay;
    const den = dx * dx + dy * dy;
    let maxDist = -1;
    let maxIndex = -1;

    for (let i = start + 1; i < end; i += 1) {
      const px = points[i][0];
      const py = points[i][1];
      let dist;
      if (den === 0) {
        dist = (px - ax) ** 2 + (py - ay) ** 2;
      } else {
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / den));
        const qx = ax + t * dx;
        const qy = ay + t * dy;
        dist = (px - qx) ** 2 + (py - qy) ** 2;
      }
      if (dist > maxDist) {
        maxDist = dist;
        maxIndex = i;
      }
    }

    if (maxDist > eps2) {
      keep[maxIndex] = 1;
      stack.push([start, maxIndex], [maxIndex, end]);
    }
  }

  return points.filter((_, index) => keep[index]);
}

/** Turn Natural Earth admin-0 polygons into compact border polylines. */
async function prepareBorders(sourcePath) {
  const geo = JSON.parse(await readFile(sourcePath, 'utf8'));
  const lines = [];
  const round2 = (value) => Math.round(value * 100) / 100;
  const epsilon = 0.06;
  let pointCount = 0;

  for (const feature of geo.features || []) {
    const geometry = feature.geometry;
    if (!geometry) continue;
    const polygons =
      geometry.type === 'Polygon'
        ? [geometry.coordinates]
        : geometry.type === 'MultiPolygon'
          ? geometry.coordinates
          : [];

    for (const polygon of polygons) {
      for (const ring of polygon) {
        let points = ring.map(([x, y]) => [round2(x), round2(y)]);
        if (points.length >= 4) points = simplifyRing(points, epsilon);
        if (points.length >= 4) {
          lines.push(points);
          pointCount += points.length;
        }
      }
    }
  }

  await writeFile(path.join(OUT_ASSETS, 'borders.json'), JSON.stringify({ lines }));
  return { lines: lines.length, points: pointCount };
}

async function main() {
  const started = Date.now();
  await mkdir(CACHE_DIR, { recursive: true });
  await mkdir(OUT_ASSETS, { recursive: true });
  await mkdir(OUT_FONTS, { recursive: true });

  console.log('Preparing Santa Tracker assets…');

  // Download everything in parallel (cached after the first run).
  const [day, night, clouds, water, borders, ...fontPaths] = await Promise.all([
    cachedDownload(SOURCES.day, 'earth-blue-marble.jpg'),
    cachedDownload(SOURCES.night, 'earth-night.jpg'),
    cachedDownload(SOURCES.clouds, 'clouds.png'),
    cachedDownload(SOURCES.water, 'earth-water.png'),
    cachedDownload(SOURCES.borders, 'ne_50m_admin_0_countries.geojson'),
    ...FONTS.map((font) => cachedDownload(font.url, font.file)),
    ...LICENSES.map((license) =>
      cachedDownload(license.url, license.file, { required: false })
    ),
  ]);

  // Fonts and licenses are copied straight into the source tree.
  for (let i = 0; i < FONTS.length; i += 1) {
    const destination = path.join(OUT_FONTS, FONTS[i].file);
    await writeFile(destination, await readFile(fontPaths[i]));
  }
  for (let i = 0; i < LICENSES.length; i += 1) {
    const cached = fontPaths[FONTS.length + i];
    if (cached) {
      const destination = path.join(OUT_FONTS, LICENSES[i].file);
      await writeFile(destination, await readFile(cached));
    }
  }

  // Image and border preparation.
  await prepareDay(day);
  await prepareWater(water);
  await prepareLights(night);
  await prepareClouds(clouds);
  const borderStats = await prepareBorders(borders);

  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`  Earth textures ready (day, city lights, clouds, water).`);
  console.log(`  Borders ready (${borderStats.lines} lines, ${borderStats.points} points).`);
  console.log(`  Fonts ready (${FONTS.length} files).`);
  console.log(`Done in ${seconds}s.`);
}

main().catch((error) => {
  console.error('\nAsset preparation failed:', error.message);
  console.error('Check your internet connection and run "npm run assets" again.');
  process.exit(1);
});
