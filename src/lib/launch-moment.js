import { isChristmasNight, nextChristmasStart } from './route.js';

const LAUNCH_WINDOW_MS = 90 * 1000;
const LAUNCH_SHOW_MS = 12 * 1000;

/**
 * Shows the golden launch banner when the viewed time is at the start of
 * the Christmas flight. It plays once per Christmas launch in a page session.
 */
export class LaunchMoment {
  constructor({ banner = null, onChange = null } = {}) {
    this.banner = banner;
    this.onChange = onChange;
    this.shownKey = '';
    this.hideTimer = 0;
  }

  update(referenceMs) {
    if (!this.banner || !isChristmasNight(referenceMs)) return;
    const start = nextChristmasStart(referenceMs);
    const since = referenceMs - start;
    if (since < 0 || since > LAUNCH_WINDOW_MS || this.shownKey === start) return;
    this.shownKey = start;
    this.show();
  }

  show() {
    if (!this.banner) return;
    this.banner.hidden = false;
    this.onChange?.();
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => this.hide(), LAUNCH_SHOW_MS);
  }

  hide() {
    this.hideTimer = 0;
    if (!this.banner) return;
    this.banner.hidden = true;
    this.onChange?.();
  }

  getState() {
    return {
      visible: Boolean(this.banner && !this.banner.hidden),
      shownKey: this.shownKey,
    };
  }
}
