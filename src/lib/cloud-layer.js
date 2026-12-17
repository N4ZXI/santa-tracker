import { fetchCloudFrameTimes, fetchSatelliteCloudsAt } from './satellite-clouds.js';
import { readCloudArchive, putCloudFrame, deleteCloudFrames } from './cloud-archive.js';

const CLOUD_REFRESH_MS = 5 * 60 * 1000; // Check NOAA for new imagery every 5 minutes.
const CLOUD_RETRY_MS = 2 * 60 * 1000;
const CLOUD_ARCHIVE_KEEP_MS = 25 * 60 * 60 * 1000; // 24-hour slider plus an hour of overlap.
const CLOUD_CACHE_SIZE = 6;
const CLOUD_STORAGE_KEY = 'santa-tracker:clouds';

/**
 * Satellite cloud layer controller.
 *
 * Keeps a rolling, browser-local archive of NOAA cloud masks, matches the
 * look-back slider to recorded frames, and handles the cloud on/off button.
 * NOAA's global mosaic updates hourly; the controller checks for new frames
 * every 5 minutes and saves each new frame it finds.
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
    this.status = 'loading'; // 'loading' | 'live' | 'fallback'
    this.stamp = null;
    this.latestTimeMs = null;
    this.direct = null;
    this.storeWarningShown = false;

    this.archiveTimes = [];
    this.frameBlobs = new Map();
    this.sourceCache = new Map();
    this.failedFrames = new Set();
    this.seedQueue = [];
    this.seedQueued = new Set();
    this.seedActive = false;
    this.emptyCanvas = null;

    this.currentView = { kind: 'off' };
    this.viewSignature = '';
    this.appliedKey = 'fallback';
    this.requestKey = '';
    this.requestSeq = 0;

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
      this.button.addEventListener('click', () => this.setEnabled(!this.enabled));
    }
    this.updateButton();
  }

  /** Attach the WebGL Earth renderer and the built-in fallback cloud texture. */
  attachEarth(earth, fallbackSource) {
    this.earth = earth;
    this.fallbackSource = fallbackSource;
    earth.setCloudsVisible(this.enabled);
    this.sync(Date.now());
  }

  /** Start the NOAA refresh loop and load saved frames without delaying startup. */
  start() {
    this.refresh();
    this.initArchive();
  }

  getState() {
    return {
      status: this.status,
      stamp: this.stamp,
      live: Boolean(this.earth?.cloudsLive),
      cloudsVisible: Boolean(this.earth?.cloudsVisible),
      cloudsEnabled: this.enabled,
      archiveCount: this.archiveTimes.length,
      archiveTimes: [...this.archiveTimes],
      seeding: this.seedQueue.length + (this.seedActive ? 1 : 0),
      viewKind: this.currentView.kind,
      viewPhase: this.currentView.phase ?? null,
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
    this.updateButton();
    this.viewSignature = '';
    this.sync(Date.now());
  }

  updateButton() {
    if (!this.button) return;
    const title = this.enabled ? 'Hide cloud cover' : 'Show cloud cover';
    this.button.classList.toggle('is-active', this.enabled);
    this.button.setAttribute('aria-pressed', String(this.enabled));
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

  // ---------- Archive bookkeeping ----------

  hasArchiveTime(timeMs) {
    let lo = 0;
    let hi = this.archiveTimes.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const value = this.archiveTimes[mid];
      if (value === timeMs) return true;
      if (value < timeMs) lo = mid + 1;
      else hi = mid - 1;
    }
    return false;
  }

  addArchiveTime(timeMs) {
    if (this.hasArchiveTime(timeMs)) return false;
    let lo = 0;
    let hi = this.archiveTimes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.archiveTimes[mid] < timeMs) lo = mid + 1;
      else hi = mid;
    }
    this.archiveTimes.splice(lo, 0, timeMs);
    return true;
  }

  latestArchiveTime() {
    return this.archiveTimes.length
      ? this.archiveTimes[this.archiveTimes.length - 1]
      : null;
  }

  archiveFloor(targetMs) {
    let lo = 0;
    let hi = this.archiveTimes.length - 1;
    let found = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.archiveTimes[mid] <= targetMs) {
        found = this.archiveTimes[mid];
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return found;
  }

  // ---------- View selection ----------

  currentContext(nowMs = Date.now()) {
    const ctx = this.getView ? this.getView() : { live: true, simMs: nowMs, preview: false };
    return {
      live: Boolean(ctx.live),
      preview: Boolean(ctx.preview),
      simMs: ctx.live ? nowMs : ctx.simMs,
    };
  }

  currentViewFor(nowMs = Date.now()) {
    const ctx = this.currentContext(nowMs);
    return this.computeView(ctx.simMs, ctx.live, ctx.preview);
  }

  computeView(simMs, live, preview) {
    if (!this.enabled) return { kind: 'off' };
    const latestTime = this.latestArchiveTime();
    if (latestTime === null) {
      if (this.direct) return { kind: 'direct', phase: live ? 'live' : 'lookback' };
      if (this.status === 'fallback') return { kind: 'fallback' };
      return { kind: 'loading' };
    }
    if (live) {
      if (this.failedFrames.has(latestTime)) return { kind: 'missing' };
      return { kind: 'frame', timeMs: latestTime, phase: 'live' };
    }
    const floor = this.archiveFloor(simMs);
    if (preview) {
      if (floor !== null && !this.failedFrames.has(floor)) {
        return {
          kind: 'frame',
          timeMs: floor,
          phase: simMs > latestTime ? 'preview' : 'lookback',
        };
      }
      if (!this.failedFrames.has(latestTime)) {
        return { kind: 'frame', timeMs: latestTime, phase: 'preview' };
      }
      return { kind: 'missing' };
    }
    if (floor === null || this.failedFrames.has(floor)) return { kind: 'missing' };
    return { kind: 'frame', timeMs: floor, phase: 'lookback' };
  }

  viewKey(view) {
    return [
      this.status,
      this.enabled ? 'on' : 'off',
      view.kind,
      view.phase || '',
      view.timeMs ?? '',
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
    if (!this.legendSource) return;
    const view = this.currentView;
    const off = !this.enabled || view.kind === 'off';
    if (this.legendItem) this.legendItem.classList.toggle('is-off', off);
    if (off) {
      this.legendSource.textContent = 'Satellite clouds · off';
      this.legendSource.title =
        'Satellite cloud cover is hidden. Use the cloud button to show it again.';
      return;
    }
    if (view.kind === 'frame') {
      const stamp = this.stampLabel(view.timeMs);
      this.legendSource.textContent = `Satellite clouds · ${stamp}`;
      const titleStamp = this.titleStamp(view.timeMs);
      const count = this.archiveTimes.length;
      if (view.phase === 'live') {
        const archiveNote = count
          ? ` ${count} frame${count === 1 ? '' : 's'} stored for the last 24 h.`
          : '';
        this.legendSource.title = `Cloud cover from NOAA/NESDIS GMGSI infrared satellite imagery, latest frame ${titleStamp}.${archiveNote}`;
      } else if (view.phase === 'preview') {
        this.legendSource.title = `Preview uses the latest available NOAA/NESDIS GMGSI satellite frame, ${titleStamp}.`;
      } else {
        this.legendSource.title =
          `Recorded NOAA/NESDIS GMGSI frame from ${titleStamp}, the latest recorded frame at or before the time you are viewing. ` +
          'Cloud frames are checked every 5 minutes while this page stays open and kept for 24 hours; the NOAA global mosaic itself updates hourly.';
      }
    } else if (view.kind === 'missing') {
      this.legendSource.textContent = 'Satellite clouds · no frame';
      this.legendSource.title =
        'No satellite cloud frame was recorded for this time. Cloud frames are checked every 5 minutes while this page stays open and kept for 24 hours; the NOAA global mosaic itself updates hourly.';
    } else if (view.kind === 'fallback') {
      this.legendSource.textContent = 'Satellite clouds · fallback';
      this.legendSource.title =
        'Live NOAA satellite imagery is unavailable. Showing the built-in cloud layer.';
    } else if (view.kind === 'direct') {
      this.legendSource.textContent = 'Satellite clouds · live';
      this.legendSource.title =
        'Cloud cover from the latest NOAA/NESDIS GMGSI infrared satellite imagery.';
    } else {
      this.legendSource.textContent = 'Satellite clouds · loading';
      this.legendSource.title = 'Loading the latest NOAA satellite cloud imagery.';
    }
  }

  // ---------- Frame storage & memory cache ----------

  closeSource(source) {
    if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) {
      try {
        source.close();
      } catch {
        /* ignore */
      }
    }
  }

  cacheSource(timeMs, source) {
    const existing = this.sourceCache.get(timeMs);
    if (existing && existing !== source) this.closeSource(existing);
    this.sourceCache.delete(timeMs);
    this.sourceCache.set(timeMs, source);
    while (this.sourceCache.size > CLOUD_CACHE_SIZE) {
      const [oldTime, oldSource] = this.sourceCache.entries().next().value;
      this.sourceCache.delete(oldTime);
      if (oldTime !== timeMs) this.closeSource(oldSource);
    }
  }

  getCachedSource(timeMs) {
    const source = this.sourceCache.get(timeMs);
    if (!source) return null;
    this.sourceCache.delete(timeMs);
    this.sourceCache.set(timeMs, source);
    return source;
  }

  emptySource() {
    if (!this.emptyCanvas) {
      this.emptyCanvas = document.createElement('canvas');
      this.emptyCanvas.width = 2;
      this.emptyCanvas.height = 2;
      const ctx = this.emptyCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, 2, 2);
      }
    }
    return this.emptyCanvas;
  }

  warnStoreOnce(message, error) {
    if (this.storeWarningShown) return;
    this.storeWarningShown = true;
    console.warn(message, error);
  }

  addFrame(timeMs, source) {
    if (!Number.isFinite(timeMs) || !source) return;
    this.addArchiveTime(timeMs);
    this.failedFrames.delete(timeMs);
    this.cacheSource(timeMs, source);
    if (source.toBlob && !this.frameBlobs.has(timeMs)) {
      source.toBlob(
        (blob) => {
          if (!blob) return;
          this.frameBlobs.set(timeMs, blob);
          putCloudFrame(timeMs, blob).catch((error) => {
            this.warnStoreOnce('Cloud recordings will last for this page session only.', error);
          });
        },
        'image/jpeg',
        0.86
      );
    }
  }

  pruneArchive(nowMs = Date.now()) {
    const cutoff = nowMs - CLOUD_ARCHIVE_KEEP_MS;
    const removed = [];
    for (let i = this.archiveTimes.length - 1; i >= 0; i -= 1) {
      if (this.archiveTimes[i] < cutoff) {
        removed.push(this.archiveTimes[i]);
        this.archiveTimes.splice(i, 1);
      }
    }
    if (!removed.length) return;
    for (const timeMs of removed) {
      this.frameBlobs.delete(timeMs);
      this.failedFrames.delete(timeMs);
      const cached = this.sourceCache.get(timeMs);
      if (cached) {
        this.sourceCache.delete(timeMs);
        this.closeSource(cached);
      }
    }
    deleteCloudFrames(removed).catch((error) => {
      this.warnStoreOnce('Could not remove old cloud recordings.', error);
    });
    this.viewSignature = '';
  }

  async blobToSource(blob) {
    if (typeof createImageBitmap === 'function') return createImageBitmap(blob);
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Could not decode a recorded cloud frame'));
      };
      image.src = url;
    });
  }

  async loadSource(timeMs) {
    const cached = this.getCachedSource(timeMs);
    if (cached) return cached;
    const blob = this.frameBlobs.get(timeMs);
    if (!blob) throw new Error('Recorded cloud frame is not available yet');
    const source = await this.blobToSource(blob);
    this.cacheSource(timeMs, source);
    return source;
  }

  async applyFrame(timeMs, key, seq) {
    try {
      const source = await this.loadSource(timeMs);
      if (seq !== this.requestSeq) return;
      if (!this.enabled || !this.earth) {
        if (this.requestKey === key) this.requestKey = '';
        return;
      }
      const view = this.currentViewFor();
      if (view.kind !== 'frame' || view.timeMs !== timeMs) {
        if (this.requestKey === key) this.requestKey = '';
        return;
      }
      this.earth.setClouds(source, { live: true });
      this.appliedKey = key;
      this.requestKey = '';
    } catch (error) {
      if (seq !== this.requestSeq || this.requestKey !== key) return;
      console.warn('Could not load a recorded cloud frame.', error);
      this.failedFrames.add(timeMs);
      this.requestKey = '';
      this.viewSignature = '';
    }
  }

  // ---------- Per-frame sync ----------

  sync(nowMs = Date.now()) {
    const view = this.currentViewFor(nowMs);
    const signature = this.viewKey(view);
    if (signature !== this.viewSignature) {
      this.viewSignature = signature;
      this.currentView = view;
      this.updateUi();
    }
    if (!this.earth) return;
    if (!this.enabled || view.kind === 'off') {
      this.earth.setCloudsVisible(false);
      return;
    }
    this.earth.setCloudsVisible(true);

    if (view.kind === 'fallback') {
      if (this.appliedKey !== 'fallback' && this.fallbackSource) {
        this.earth.setClouds(this.fallbackSource, { live: false });
        this.appliedKey = 'fallback';
      }
      return;
    }
    if (view.kind === 'loading') {
      if (
        this.appliedKey !== 'fallback' &&
        this.fallbackSource &&
        this.archiveTimes.length === 0 &&
        !this.direct
      ) {
        this.earth.setClouds(this.fallbackSource, { live: false });
        this.appliedKey = 'fallback';
      }
      return;
    }
    if (view.kind === 'direct') {
      if (this.direct && this.appliedKey !== 'direct') {
        this.earth.setClouds(this.direct, { live: true });
        this.appliedKey = 'direct';
      }
      return;
    }
    if (view.kind === 'missing') {
      if (this.appliedKey !== 'missing') {
        this.earth.setClouds(this.emptySource(), { live: true });
        this.appliedKey = 'missing';
        this.requestKey = '';
        this.requestSeq += 1;
      }
      return;
    }

    const key = `frame:${view.timeMs}`;
    if (this.appliedKey === key || this.requestKey === key) return;
    this.requestKey = key;
    this.requestSeq += 1;
    this.applyFrame(view.timeMs, key, this.requestSeq);
  }

  // ---------- NOAA refresh / seeding ----------

  seedFrames(times) {
    const nowMs = Date.now();
    let queued = false;
    for (const entry of times) {
      if (!entry || !Number.isFinite(entry.timeMs)) continue;
      if (entry.timeMs < nowMs - CLOUD_ARCHIVE_KEEP_MS) continue;
      if (this.hasArchiveTime(entry.timeMs) || this.seedQueued.has(entry.timeMs)) continue;
      this.seedQueued.add(entry.timeMs);
      this.seedQueue.push(entry);
      queued = true;
    }
    if (queued && !this.seedActive) this.runSeedQueue();
  }

  async runSeedQueue() {
    if (this.seedActive) return;
    this.seedActive = true;
    try {
      while (this.seedQueue.length) {
        const entry = this.seedQueue.shift();
        const queuedTime = entry.timeMs;
        if (this.hasArchiveTime(queuedTime) || queuedTime < Date.now() - CLOUD_ARCHIVE_KEEP_MS) {
          this.seedQueued.delete(queuedTime);
          continue;
        }
        try {
          const frame = await fetchSatelliteCloudsAt(entry.time);
          const frameTimeMs = Number.isFinite(frame.timeMs) ? frame.timeMs : queuedTime;
          this.addFrame(frameTimeMs, frame.canvas);
        } catch (error) {
          console.warn(`Older satellite cloud frame ${entry.time} is unavailable.`, error);
        } finally {
          this.seedQueued.delete(queuedTime);
        }
      }
    } finally {
      this.seedActive = false;
    }
  }

  async initArchive() {
    try {
      const records = await readCloudArchive();
      for (const record of records) {
        this.frameBlobs.set(record.timeMs, record.blob);
        this.addArchiveTime(record.timeMs);
      }
    } catch (error) {
      console.warn(
        'Cloud archive storage is unavailable; recordings will last for this page session only.',
        error
      );
    }
    this.pruneArchive(Date.now());
    this.viewSignature = '';
    this.sync(Date.now());
  }

  async refresh() {
    if (this.refreshInFlight) return;
    this.refreshInFlight = true;
    let nextDelay = CLOUD_REFRESH_MS;

    try {
      let times = null;
      try {
        times = await fetchCloudFrameTimes();
      } catch (error) {
        console.warn('NOAA cloud timestamps unavailable; requesting the latest map.', error);
      }

      if (times && times.length) {
        const latest = times[times.length - 1];
        if (!this.hasArchiveTime(latest.timeMs)) {
          const frame = await fetchSatelliteCloudsAt(latest.time);
          const frameTimeMs = Number.isFinite(frame.timeMs) ? frame.timeMs : latest.timeMs;
          this.addFrame(frameTimeMs, frame.canvas);
          this.latestTimeMs = frameTimeMs;
          this.stamp = frame.time || latest.time;
        } else {
          this.latestTimeMs = latest.timeMs;
          this.stamp = latest.time;
        }
        this.direct = null;
        this.status = 'live';
        this.seedFrames(times);
        this.pruneArchive(Date.now());
      } else {
        const frame = await fetchSatelliteCloudsAt(null);
        if (Number.isFinite(frame.timeMs)) {
          this.latestTimeMs = frame.timeMs;
          this.stamp = frame.time;
          this.direct = null;
          this.addFrame(frame.timeMs, frame.canvas);
        } else {
          this.direct = frame.canvas;
          this.stamp = null;
        }
        this.status = 'live';
      }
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
