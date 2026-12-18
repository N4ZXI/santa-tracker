import { ROUTE_MS } from './route.js';

export const DEMO_SPEED = 60; // Simulated time runs 60 times faster than real time.

/**
 * Hidden demo transport: plays the 26-hour Christmas route at 60x speed.
 * A full trek takes 26 minutes of real time.
 */
export class DemoTrek {
  constructor({ speed = DEMO_SPEED, durationMs = ROUTE_MS } = {}) {
    this.speed = speed;
    this.durationMs = durationMs;
    this.active = false;
    this.startMs = 0;
    this.startRealMs = 0;
  }

  start(startMs, realNowMs = Date.now()) {
    this.active = true;
    this.startMs = startMs;
    this.startRealMs = realNowMs;
  }

  stop() {
    this.active = false;
  }

  sample(realNowMs = Date.now()) {
    if (!this.active) return { active: false, ms: 0, done: false };
    const elapsed = Math.max(0, realNowMs - this.startRealMs) * this.speed;
    const ms = this.startMs + Math.min(elapsed, this.durationMs);
    return { active: true, ms, done: elapsed >= this.durationMs };
  }

  getState(realNowMs = Date.now()) {
    const sample = this.sample(realNowMs);
    return {
      active: this.active,
      speed: this.speed,
      startMs: this.startMs,
      ms: sample.ms,
      done: sample.done,
    };
  }
}
