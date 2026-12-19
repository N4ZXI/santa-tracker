// Small public view counter for the "Views to date" line under the title.
// Self-contained entry: adds the line and its style, then counts with the
// free, keyless Abacus API. The service stores only a number; the site sends
// no personal data.

const COUNTER_BASE = 'https://abacus.jasoncameron.dev';
const COUNTER_NAMESPACE = 'n4zxi.github.io';
const COUNTER_KEY = 'santa-tracker-views';
const COUNTED_KEY = 'santa-tracker:view-counted';
const PRODUCTION_HOST = 'n4zxi.github.io';
const REQUEST_TIMEOUT_MS = 6000;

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

function wasCounted() {
  try {
    return window.sessionStorage.getItem(COUNTED_KEY) === '1';
  } catch {
    return false;
  }
}

function rememberCounted() {
  try {
    window.sessionStorage.setItem(COUNTED_KEY, '1');
  } catch {
    /* sessionStorage can be unavailable; the count still works. */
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

// Adds one view on the live site (once per browser tab session) and shows the total.
// On other hosts (local preview) it only reads the total. Fails quietly: the line stays hidden.
async function initViewCounter({ line, value }) {
  const isLiveSite = window.location.hostname === PRODUCTION_HOST;
  const shouldCount = isLiveSite && !wasCounted();
  try {
    const count = await requestCount(shouldCount ? 'hit' : 'get');
    if (shouldCount) rememberCounted();
    value.textContent = Math.max(0, Math.floor(count)).toLocaleString('en-US');
    line.hidden = false;
  } catch {
    /* The counter is optional; keep the line hidden. */
  }
}

const ui = addCounterLine();
if (ui) initViewCounter(ui);
