import { fetchCloudFrameTimes, fetchSatelliteCloudsAt } from './satellite-clouds.js';

const CLOUD_REFRESH_MS = 5 * 60 * 1000; // Check NOAA for a newer frame every 5 minutes.
const CLOUD_RETRY_MS = 2 * 60 * 1000;
const CLOUD_STORAGE_KEY = 'santa-tracker:clouds';
const LEGACY_ARCHIVE_DB = 'santa-tracker-clouds';

/** Remove cloud history saved by earlier versions of the app. */
function removeLegacyCloudArchive() {
  if (typeof indexedDB === 'undefined') return;
  try {
    const request = indexedDB.deleteDatabase(LEGACY_ARCHIVE_DB);
    request.onblocked = () => {};
    request.onerror = () => {};
  } catch {
    /* IndexedDB can be unavailable; there is nothing to remove. */
  }
}

/**
 * Current satellite cloud controller.
 *
 * Shows the newest NOAA cloud frame only while the map is live. Look-back and
 * preview views hide cloud cover. The controller checks NOAA every 5 minutes
 * and keeps the cloud cover updated as real time moves forward, without
 * recording a cloud history in the browser.
 */
export class CloudLayer {
  constructor({ button = null, legendItem = null, legendSource = null, getView }) {
    this.button = button;
    this.legendItem = legendItem;
    this.legendSource = legendSource;
    this.getView = getView;
    this.earth = null;
    this.fallbackSource = null;

    this.refreshTimer = 0;
    this.refreshInFlight = false;
    this.started = false;
    this.status = 'loading'; // 'loading' | 'live' | 'fallback'
    this.stamp = null;
    this.frameTimeMs = null;
    this.frameSource = null;
    this.frameKey = '';
    this.directSeq = 0;
    this.appliedKey = 'fallback';
    this.lastAttemptMs = 0;
    this.lastSuccessMs = 0;

    this.currentView = { kind: 'loading', live: true };
    this.viewSignature = '';

    this.enabled = true;
    try {
      if (window.localStorage.getItem(CLOUD_STORAGE_KEY) === 'off') this.enabled = false;
    } catch {
      /* localStorage can be unavailable; clouds default to on. */
    }

    this.fmtCloudTime = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    this.fmtTitleTime = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });

    if (this.button) {
      this.button.addEventListener('click', () => {
        if (!this.isLive()) return;
        this.setEnabled(!this.enabled);
      });
    }
    this.updateButton();
  }

  /** Attach the WebGL Earth renderer and the built-in fallback cloud texture. */
  attachEarth(earth, fallbackSource) {
    this.earth = earth;
    this.fallbackSource = fallbackSource;
    this.appliedKey = '';
    this.sync(Date.now());
  }

  /** Start checking NOAA for current clouds and keep the page's live state in sync. */
  start() {
    if (this.started) return;
    this.started = true;
    removeLegacyCloudArchive();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.isLive()) this.refreshIfStale();
    });
    window.addEventListener('online', () => {
      if (this.isLive()) this.refreshIfStale();
    });
    this.refresh();
  }

  isLive(nowMs = Date.now()) {
    const view = this.getView ? this.getView() : { live: true, simMs: nowMs, preview: false };
    return Boolean(view.live) && !view.preview;
  }

  getState() {
    const phase = this.currentView.live
      ? 'live'
      : this.getView?.().preview
        ? 'preview'
        : 'lookback';
    return {
      status: this.status,
      stamp: this.stamp,
      live: this.isLive(),
      cloudsVisible: Boolean(this.earth?.cloudsVisible),
      cloudsEnabled: this.enabled,
      frameTimeMs: this.frameTimeMs,
      lastSuccessMs: this.lastSuccessMs,
      viewKind: this.currentView.kind,
      viewPhase: this.currentView.live ? phase : null,
      viewTimeMs: this.currentView.timeMs ?? null,
      displayedKey: this.appliedKey,
      legend: this.legendSource?.textContent ?? '',
    };
  }

  setEnabled(enabled, { persist = true } = {}) {
    const next = Boolean(enabled);
    if (this.enabled === next) return;
    this.enabled = next;
    if (persist) this.persistPreference();
    this.viewSignature = '';
    this.sync(Date.now());
  }

  updateButton() {
    if (!this.button) return;
    const live = this.isLive();
    const active = live && this.enabled;
    this.button.disabled = !live;
    this.button.classList.toggle('is-active', active);
    this.button.setAttribute('aria-pressed', String(active));
    const title = !live
      ? 'Cloud cover is shown only in live view'
      : this.enabled
        ? 'Hide cloud cover'
        : 'Show cloud cover';
    this.button.title = title;
    this.button.setAttribute('aria-label', title);
  }

  persistPreference() {
    try {
      window.localStorage.setItem(CLOUD_STORAGE_KEY, this.enabled ? 'on' : 'off');
    } catch {
      /* preference storage is optional */
    }
  }

  // ---------- View selection ----------

  computeView(live) {
    if (!live) return { kind: 'off', reason: 'history', live: false };
    if (!this.enabled) return { kind: 'off', reason: 'user', live: true };
    if (this.frameSource && this.frameTimeMs !== null) {
      return {
        kind: 'frame',
        live: true,
        timeMs: this.frameTimeMs,
        key: this.frameKey,
      };
    }
    if (this.frameSource) {
      return { kind: 'direct', live: true, key: this.frameKey };
    }
    if (this.status === 'fallback') return { kind: 'fallback', live: true };
    return { kind: 'loading', live: true };
  }

  viewKey(view) {
    return [
      view.kind,
      view.reason || '',
      view.live ? 'live' : 'history',
      this.enabled ? 'on' : 'off',
      view.timeMs ?? '',
      view.key || '',
    ].join('|');
  }

  // ---------- Legend / button display ----------

  stampLabel(timeMs) {
    return `${this.fmtCloudTime.format(new Date(timeMs))} UTC`;
  }

  titleStamp(timeMs) {
    return this.fmtTitleTime.format(new Date(timeMs));
  }

  updateUi() {
    this.updateButton();
    if (!this.legendSource) return;
    const view = this.currentView;
    const off = view.kind === 'off';
    if (this.legendItem) this.legendItem.classList.toggle('is-off', off);

    if (!view.live) {
      this.legendSource.textContent = 'Satellite clouds · live only';
      this.legendSource.title =
        'Cloud cover is hidden while looking back or previewing another time. Return to live to see current clouds.';
      return;
    }
    if (off) {
      this.legendSource.textContent = 'Satellite clouds · off';
      this.legendSource.title =
        'Current satellite cloud cover is hidden. Use the cloud button to show it again.';
      return;
    }
    if (view.kind === 'frame') {
      const stamp = this.stampLabel(view.timeMs);
      this.legendSource.textContent = `Satellite clouds · ${stamp}`;
      this.legendSource.title = `Current cloud cover from NOAA/NESDIS GMGSI infrared satellite imagery, latest frame ${this.titleStamp(view.timeMs)}. Checked every 5 minutes while live.`;
    } else if (view.kind === 'fallback') {
      this.legendSource.textContent = 'Satellite clouds · fallback';
      this.legendSource.title =
        'Current NOAA satellite imagery is unavailable. Showing the built-in cloud layer and retrying every 2 minutes while live.';
    } else if (view.kind === 'direct') {
      this.legendSource.textContent = 'Satellite clouds · live';
      this.legendSource.title =
        'Current cloud cover from NOAA/NESDIS GMGSI infrared satellite imagery. Checked every 5 minutes while live.';
    } else {
      this.legendSource.textContent = 'Satellite clouds · loading';
      this.legendSource.title = 'Loading the latest NOAA satellite cloud imagery.';
    }
  }

  // ---------- Live-only sync ----------

  sync(nowMs = Date.now()) {
    const live = this.isLive(nowMs);
    const view = this.computeView(live);
    const signature = this.viewKey(view);
    if (signature !== this.viewSignature) {
      const becameLive = view.live && !this.currentView.live;
      this.viewSignature = signature;
      this.currentView = view;
      this.updateUi();
      if (becameLive) this.refreshIfStale();
    }
    if (!this.earth) return;

    if (view.kind === 'off') {
      this.earth.setCloudsVisible(false);
      return;
    }
    this.earth.setCloudsVisible(true);

    if (view.kind === 'fallback' || view.kind === 'loading') {
      if (this.appliedKey !== 'fallback' && this.fallbackSource) {
        this.earth.setClouds(this.fallbackSource, { live: false });
        this.appliedKey = 'fallback';
      }
      return;
    }
    if (view.kind === 'frame' || view.kind === 'direct') {
      if (this.appliedKey !== view.key) {
        this.earth.setClouds(this.frameSource, { live: true });
        this.appliedKey = view.key;
      }
    }
  }

  refreshIfStale() {
    if (this.refreshInFlight) return;
    const staleAfter = this.status === 'live' ? CLOUD_REFRESH_MS : CLOUD_RETRY_MS;
    if (Date.now() - this.lastAttemptMs >= staleAfter) this.refresh();
  }

  async refresh() {
    if (this.refreshInFlight) return;
    this.refreshInFlight = true;
    this.lastAttemptMs = Date.now();
    let nextDelay = CLOUD_REFRESH_MS;

    try {
      let times = null;
      try {
        times = await fetchCloudFrameTimes();
      } catch (error) {
        console.warn('NOAA cloud timestamps unavailable; requesting the latest map.', error);
      }
      const latest = times && times.length ? times[times.length - 1] : null;

      if (latest && this.frameTimeMs === latest.timeMs && this.frameSource) {
        this.status = 'live';
        this.stamp = latest.time;
      } else {
        const frame = await fetchSatelliteCloudsAt(latest ? latest.time : null);
        const timeMs = Number.isFinite(frame.timeMs) ? frame.timeMs : latest?.timeMs ?? null;
        this.frameSource = frame.canvas;
        this.frameTimeMs = timeMs;
        this.stamp = frame.time || latest?.time || null;
        this.frameKey =
          timeMs !== null ? `frame:${timeMs}` : `direct:${(this.directSeq += 1)}`;
        this.status = 'live';
      }
      this.lastSuccessMs = Date.now();
      this.viewSignature = '';
      this.sync(Date.now());
    } catch (error) {
      console.warn('Live satellite clouds unavailable; keeping the fallback layer.', error);
      nextDelay = CLOUD_RETRY_MS;
      if (this.status !== 'live') this.status = 'fallback';
      this.viewSignature = '';
      this.sync(Date.now());
    } finally {
      this.refreshInFlight = false;
      clearTimeout(this.refreshTimer);
      this.refreshTimer = setTimeout(() => this.refresh(), nextDelay);
    }
  }
}
