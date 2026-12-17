import { localArrivalTime } from '../lib/route.js';

/**
 * City callouts + Santa's sleigh marker.
 * Labels are DOM cards so they stay crisp; positions are set every frame from the map camera.
 * A small collision solver keeps nearby calls (for example the Florida cluster) readable.
 */
export class LabelLayer {
  constructor(layerEl, route, referenceMs) {
    this.layer = layerEl;
    this.route = route;
    this.w = 1;
    this.h = 1;
    this.rem = 16;
    this.placed = [];
    this.avoidBoxes = [];
    this.els = [];
    this.metrics = [];
    this.wasShown = [];

    const cityData = new Map(route.cities.map((c) => [c.id, c]));

    if (typeof document !== 'undefined') {
      for (const city of route.cities) {
        if (!city.highlight) continue;
        const el = document.createElement('div');
        el.className = `city-label${city.special ? ' is-special' : ''}`;
        el.dataset.city = String(city.id);
        const local = localArrivalTime(city, referenceMs);
        el.innerHTML = `
          <div class="city-card">
            <span class="city-name">${city.name}</span>
            <span class="city-meta">${city.region.toUpperCase()} <i>·</i> ${city.special ? 'HOME FOR CHRISTMAS' : `${local} LOCAL`}</span>
          </div>
        `;
        layerEl.appendChild(el);
        this.els[city.id] = el;
        this.metrics[city.id] = { w: 140, h: 44 };
        this.wasShown[city.id] = false;
      }

      // Santa marker
      const santa = document.createElement('div');
      santa.className = 'santa-marker';
      santa.id = 'santa-marker';
      santa.setAttribute('aria-hidden', 'true');
      santa.innerHTML = `
        <span class="santa-halo"></span>
        <span class="santa-ring santa-ring-a"></span>
        <span class="santa-ring santa-ring-b"></span>
        <span class="santa-badge">
          <svg class="santa-sleigh" viewBox="0 0 64 48" aria-hidden="true">
            <path d="M7 38h36c7.5 0 12-4.5 13.5-10.5" fill="none" stroke="#ffe1a0" stroke-width="3.4" stroke-linecap="round"/>
            <path d="M7 38c-3 0-4.5-2-4-5" fill="none" stroke="#ffe1a0" stroke-width="3.4" stroke-linecap="round"/>
            <path d="M22 38v-8M36 38v-8" fill="none" stroke="#ffe1a0" stroke-width="2.4" stroke-linecap="round"/>
            <path d="M16 30c.7-8.5 5.5-13 15-13h10.5c3.8 0 5.3-2.6 3.3-5.2 3.8.4 6.7 3 6.7 6.5 0 8.4-4.2 11.7-12.5 11.7H16z" fill="#ffd47c"/>
            <path d="M22 17c1-7 6-10 11.5-10 5.4 0 9.5 3.5 10 10-6-2.7-14-2.7-21.5 0z" fill="#fff0c8"/>
            <path d="M27 15.2c1.7-4 5.4-5.2 8.2-4.8" fill="none" stroke="#d99a3a" stroke-width="1.6" stroke-linecap="round"/>
            <path d="M53 7l1.5 3.4 3.7.4-2.8 2.5.8 3.7-3.2-2-3.2 2 .8-3.7-2.8-2.5 3.7-.4z" fill="#fff0c8"/>
          </svg>
        </span>
        <span class="santa-tag">SANTA</span>
      `;
      layerEl.appendChild(santa);
      this.santaEl = santa;
    }

    this.cityData = cityData;
    this.referenceMs = referenceMs;
  }

  setSize(width, height) {
    this.w = width;
    this.h = height;
    this.rem = width / 120; // Must match :root font-size in CSS (stage width / 120).
    this.measure();
  }

  setAvoidBoxes(boxes) {
    this.avoidBoxes = boxes;
  }

  measure() {
    for (let i = 0; i < this.els.length; i += 1) {
      const el = this.els[i];
      if (!el) continue;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (w > 0 && h > 0) this.metrics[i] = { w, h };
    }
  }

  /**
   * @param {object} params
   * @param {number} params.t simulated seconds
   * @param {number} params.windowSec how long a callout lives after arrival
   * @param {object} params.camera current camera
   * @param {object} params.santa current Santa position (with lonU)
   * @param {function} params.project (lat, lon) => {x, y}
   * @param {function} params.screen (lonU, lat) => {x, y}
   * @param {number} params.heading radians (screen heading)
   */
  update({ t, windowSec, project, screen, santa, heading }) {
    const { w, h, rem, route } = this;

    if (!santa) {
      for (const city of route.cities) {
        const el = this.els[city.id];
        if (!el) continue;
        if (this.wasShown[city.id]) {
          el.classList.remove('show');
          this.wasShown[city.id] = false;
        }
      }
      if (this.santaEl) this.santaEl.classList.add('is-hidden');
      this.placed = [];
      return { active: [], placed: [], santaPoint: null };
    }
    if (this.santaEl) this.santaEl.classList.remove('is-hidden');

    // 1. Which highlighted cities are in their callout window?
    const active = [];
    for (const city of route.cities) {
      if (city.highlight && t + 1e-6 >= city.tSec && t < city.tSec + windowSec) active.push(city);
    }
    active.sort((a, b) => b.tSec - a.tSec || a.id - b.id); // newest stop gets first pick

    // 2. Reserve space already used by Santa and HUD panels.
    const santaPoint = screen(santa.lonU, santa.lat);
    const occupied = this.avoidBoxes.map((b) => ({ ...b }));
    const sr = 2.1 * rem;
    if (santaPoint.x > -sr && santaPoint.x < w + sr && santaPoint.y > -sr && santaPoint.y < h + sr) {
      occupied.push({
        x1: santaPoint.x - sr,
        x2: santaPoint.x + sr,
        y1: santaPoint.y - sr,
        y2: santaPoint.y + sr,
      });
    }

    const topSafe = 6.3 * rem;
    const bottomSafe = 8.0 * rem;
    const edgePad = 0.9 * rem;
    const gap = 0.72 * rem;
    const clearance = 0.36 * rem;

    const dirs = [
      [1, -1],
      [-1, -1],
      [1, 1],
      [-1, 1],
      [1, 0],
      [-1, 0],
      [0, -1],
      [0, 1],
    ];

    const placed = [];
    const display = new Set();

    for (const city of active) {
      const metric = this.metrics[city.id] || { w: 140, h: 44 };
      const lw = metric.w;
      const lh = metric.h;
      const p = project(city.lat, city.lon);

      let chosen = null;
      const onMap = p.x > -8 && p.x < w + 8 && p.y > -8 && p.y < h + 8;

      if (onMap) {
        const stepY = lh + 0.82 * rem;
        const stepX = 2.4 * rem;

        outer: for (let ring = 0; ring < 7; ring += 1) {
          for (const [dx, dy] of dirs) {
            let ox;
            let oy;

            if (dx !== 0 && dy !== 0) {
              ox = dx * (lw / 2 + gap + ring * stepX);
              oy = dy * (lh / 2 + gap + ring * stepY);
            } else if (dy !== 0) {
              ox = 0;
              oy = dy * (lh / 2 + gap + ring * stepY);
            } else {
              // East / west candidates alternate upward and downward for outer rings.
              const row = ring === 0 ? 0 : (ring % 2 === 1 ? -1 : 1) * Math.ceil(ring / 2);
              ox = dx * (lw / 2 + gap + ring * stepX * 1.5);
              oy = row * (lh * 0.74 + 0.2 * rem);
            }

            const cx = p.x + ox;
            const cy = p.y + oy;

            if (cx - lw / 2 < edgePad) continue;
            if (cx + lw / 2 > w - edgePad) continue;
            if (cy - lh / 2 < topSafe) continue;
            if (cy + lh / 2 > h - bottomSafe) continue;

            const box = {
              x1: cx - lw / 2 - clearance,
              x2: cx + lw / 2 + clearance,
              y1: cy - lh / 2 - clearance,
              y2: cy + lh / 2 + clearance,
            };

            let hits = false;
            for (const b of occupied) {
              if (box.x1 < b.x2 && box.x2 > b.x1 && box.y1 < b.y2 && box.y2 > b.y1) {
                hits = true;
                break;
              }
            }
            if (!hits) {
              chosen = { city, cx, cy, px: p.x, py: p.y, box, lw, lh };
              break outer;
            }
          }
        }
      }

      if (chosen) {
        occupied.push(chosen.box);
        placed.push(chosen);
        display.add(city.id);
      }
    }

    // 3. Update DOM callouts.
    for (const city of route.cities) {
      const el = this.els[city.id];
      if (!el) continue;
      const shouldShow = display.has(city.id);
      if (shouldShow !== this.wasShown[city.id]) {
        el.classList.toggle('show', shouldShow);
        this.wasShown[city.id] = shouldShow;
      }
      if (shouldShow) {
        const item = placed.find((x) => x.city.id === city.id);
        el.style.left = `${item.cx.toFixed(2)}px`;
        el.style.top = `${item.cy.toFixed(2)}px`;
      }
    }
    // Newest callouts sit on top of older ones.
    placed.forEach((item, idx) => {
      const el = this.els[item.city.id];
      if (el) el.style.zIndex = String(50 - idx);
    });

    // 4. Move Santa's marker.
    if (this.santaEl) {
      this.santaEl.style.transform = `translate(${santaPoint.x.toFixed(2)}px, ${santaPoint.y.toFixed(2)}px)`;
      this.santaEl.style.setProperty('--heading', `${heading}rad`);
    }

    this.placed = placed;
    return { active, placed, santaPoint };
  }

  /** Return the fresh callouts for drawing their leader lines on the canvas. */
  getPlaced() {
    return this.placed;
  }
}
