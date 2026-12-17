const HEALTH_INTERVAL_MS = 4000;
const STARTUP_TIMEOUT_MS = 35000;
const STALL_MS = 20000;

/**
 * Unattended big-screen helpers for ?kiosk=1.
 *
 * Keeps the screen awake with the Screen Wake Lock API, hides the cursor,
 * returns to live after a delay away, and reloads after a failure or stall.
 */
export class KioskMode {
  constructor({
    enabled = false,
    getView,
    onReturnLive,
    returnLiveMs = 60 * 1000,
    reloadDelayMs = 12 * 1000,
  }) {
    this.enabled = Boolean(enabled);
    this.getView = getView;
    this.onReturnLive = onReturnLive;
    this.returnLiveMs = returnLiveMs;
    this.reloadDelayMs = reloadDelayMs;
    this.wakeLock = null;
    this.wakeLockSupported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
    this.wakeLockError = '';
    this.lastFrameMs = 0;
    this.offLiveMs = 0;
    this.lastUpdateMs = 0;
    this.startedAt = 0;
    this.reloadTimer = 0;
    this.reloadReason = '';
    this.healthTimer = 0;
    this.offLiveTimer = 0;
    this.onActivity = () => {
      this.offLiveMs = 0;
      this.lastUpdateMs = Date.now();
    };
    this.onVisibility = () => {
      if (!document.hidden) this.requestWakeLock();
    };
    this.onPageHide = () => this.releaseWakeLock();
  }

  start() {
    if (!this.enabled) return;
    const now = Date.now();
    this.startedAt = now;
    this.lastFrameMs = now;
    this.lastUpdateMs = now;
    document.documentElement.classList.add('is-kiosk');
    window.addEventListener('pointerdown', this.onActivity, true);
    window.addEventListener('keydown', this.onActivity, true);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('pagehide', this.onPageHide);
    window.addEventListener('error', () => this.scheduleReload('Uncaught error'));
    window.addEventListener('unhandledrejection', () =>
      this.scheduleReload('Unhandled failure')
    );
    this.requestWakeLock();
    this.offLiveTimer = setInterval(() => this.tick(), 500);
    this.healthTimer = setInterval(() => this.healthCheck(), HEALTH_INTERVAL_MS);
  }

  async requestWakeLock() {
    if (!this.enabled || document.hidden || this.wakeLock) return;
    if (!this.wakeLockSupported) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      this.wakeLock = lock;
      this.wakeLockError = '';
      lock.addEventListener('release', () => {
        if (this.wakeLock === lock) this.wakeLock = null;
      });
    } catch (error) {
      this.wakeLock = null;
      this.wakeLockError = error?.message || 'Wake lock request failed';
    }
  }

  releaseWakeLock() {
    if (!this.wakeLock) return;
    try {
      this.wakeLock.release();
    } catch {
      /* ignore */
    }
    this.wakeLock = null;
  }

  update(nowMs = Date.now()) {
    if (!this.enabled) return;
    this.lastFrameMs = nowMs;
  }

  tick() {
    if (!this.enabled) return;
    const now = Date.now();
    const view = this.getView ? this.getView() : { live: true, scrubbing: false };
    if (view.live || view.scrubbing) {
      this.offLiveMs = 0;
      this.lastUpdateMs = now;
      return;
    }
    if (!this.lastUpdateMs) this.lastUpdateMs = now;
    this.offLiveMs += Math.max(0, now - this.lastUpdateMs);
    this.lastUpdateMs = now;
    if (this.offLiveMs >= this.returnLiveMs) {
      this.offLiveMs = 0;
      this.lastUpdateMs = now;
      this.onReturnLive?.();
    }
  }

  scheduleReload(reason) {
    if (!this.enabled || this.reloadTimer) return;
    this.reloadReason = reason;
    this.reloadTimer = setTimeout(() => {
      this.reloadTimer = 0;
      window.location.reload();
    }, this.reloadDelayMs);
  }

  notifyFailure() {
    this.scheduleReload('Startup failure');
  }

  healthCheck() {
    if (!this.enabled || document.hidden) return;
    const now = Date.now();
    if (!window.__santaReady) {
      const loader = document.getElementById('loader');
      if (loader && loader.classList.contains('is-error')) {
        this.scheduleReload('Startup error');
      } else if (now - this.startedAt > STARTUP_TIMEOUT_MS) {
        this.scheduleReload('Startup timeout');
      }
      return;
    }
    if (now - this.lastFrameMs > STALL_MS) {
      this.scheduleReload('Render loop stalled');
    }
  }

  getState() {
    return {
      enabled: this.enabled,
      wakeLockSupported: this.wakeLockSupported,
      wakeLockActive: Boolean(this.wakeLock),
      wakeLockError: this.wakeLockError,
      returnLiveMs: this.returnLiveMs,
      offLiveMs: Math.round(this.offLiveMs),
      reloadScheduled: Boolean(this.reloadTimer),
      reloadReason: this.reloadReason,
      kioskClass: document.documentElement.classList.contains('is-kiosk'),
      cursor: getComputedStyle(document.body).cursor,
    };
  }
}
