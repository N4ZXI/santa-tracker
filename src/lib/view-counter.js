// Small public view counter for the "Views to date" line under the title.
// Self-contained entry: adds the line and its style, counts one view per
// browser per app version with the free, keyless Abacus API, and refreshes
// the total while the page stays open. The service stores only a number;
// the site sends no personal data.

const COUNTER_BASE = 'https://abacus.jasoncameron.dev';
const COUNTER_NAMESPACE = 'n4zxi.github.io';
const COUNTER_KEY = 'santa-tracker-views';
const SEEN_KEY = 'santa-tracker:views-version';
const PRODUCTION_HOST = 'n4zxi.github.io';
const REQUEST_TIMEOUT_MS = 6000;
const REFRESH_MS = 20000;

const LINE_STYLE = `
.brand-views {
  margin-top: 0.32rem;
  font-size: 0.5rem;
  font-weight: 500;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--dim);
  text-shadow: 0 0.1rem 0.5rem rgba(0, 0, 0, 0.7);
  white-space: nowrap;
}
.brand-views[hidden] { display: none; }
`;

function addCounterLine() {
  const brandCopy = document.querySelector('.brand-copy');
  if (!brandCopy) return null;

  const style = document.createElement('style');
  style.textContent = LINE_STYLE;
  document.head.append(style);

  const line = document.createElement('div');
  line.className = 'brand-views';
  line.id = 'view-count';
  line.hidden = true;
  line.append('Views to date · ');
  const value = document.createElement('span');
  value.id = 'view-count-value';
  value.textContent = '0';
  line.append(value);
  brandCopy.append(line);
  return { line, value };
}

// The built script and style URLs contain content hashes. They change when a
// new version is released, so each browser counts once per release.
function appVersion() {
  const parts = [new URL(import.meta.url).pathname];
  for (const node of document.querySelectorAll('script[type="module"][src], link[rel="stylesheet"][href]')) {
    parts.push(node.getAttribute('src') || node.getAttribute('href'));
  }
  return parts.join('|');
}

function canRemember() {
  try {
    const probe = '__santa_views_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

function seenVersion() {
  try {
    return window.localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
}

function rememberVersion(version) {
  try {
    window.localStorage.setItem(SEEN_KEY, version);
  } catch {
    /* Storage can be unavailable; the displayed total still updates. */
  }
}

async function requestCount(path) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(
      `${COUNTER_BASE}/${path}/${COUNTER_NAMESPACE}/${COUNTER_KEY}`,
      { signal: controller.signal, cache: 'no-store' }
    );
    if (!response.ok) throw new Error(`Counter request failed (${response.status})`);
    const data = await response.json();
    if (!Number.isFinite(data?.value)) throw new Error('Counter value missing');
    return data.value;
  } finally {
    clearTimeout(timer);
  }
}

// Adds one view per browser and app version on the live site, then refreshes
// the total every 20 seconds (and when the tab becomes visible again).
// On other hosts (local preview) and when storage is blocked, it only reads
// the total, so refreshes cannot add counts. Fails quietly: the line stays
// hidden until a request succeeds.
async function initViewCounter({ line, value }) {
  const isLiveSite = window.location.hostname === PRODUCTION_HOST;
  const version = appVersion();
  const storageWorks = canRemember();
  let inFlight = false;

  async function update(countPath, remember) {
    const count = await requestCount(countPath);
    if (remember) rememberVersion(version);
    value.textContent = Math.max(0, Math.floor(count)).toLocaleString('en-US');
    line.hidden = false;
  }

  async function refresh() {
    if (inFlight) return;
    inFlight = true;
    try {
      const shouldCount = isLiveSite && storageWorks && seenVersion() !== version;
      await update(shouldCount ? 'hit' : 'get', shouldCount);
    } catch {
      /* The counter is optional; try again on the next refresh. */
    } finally {
      inFlight = false;
    }
  }

  await refresh();
  setInterval(() => {
    if (document.visibilityState !== 'hidden') refresh();
  }, REFRESH_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
}

const ui = addCounterLine();
if (ui) initViewCounter(ui);
