import { clamp, createProjection } from '../lib/geo.js';
import { moonPhaseName } from '../lib/astro.js';
import { RECENT_TRAIL_SECONDS, TRAIL_SAMPLES, pointAlongSegment } from '../lib/route.js';

const TAU = Math.PI * 2;

function hash(n) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Small four-point star, drawn in the current fill style. */
function fourPointStar(ctx, x, y, radius, waist, rotation) {
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const r = i % 2 === 0 ? radius : radius * waist;
    const angle = rotation + (i * Math.PI) / 4;
    const px = x + Math.cos(angle) * r;
    const py = y + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

/** Rounded rectangle path for small map badges. */
function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/**
 * Canvas layer above the WebGL Earth:
 * country borders, graticule, golden sparkle trail, arrival rings, leader lines and Santa's glow.
 */
export class OverlayRenderer {
  constructor(canvas, borders) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.borderLines = borders?.lines || [];
    this.w = 1;
    this.h = 1;
    this.dpr = 1;
  }

  resize(width, height, dpr) {
    this.w = width;
    this.h = height;
    this.dpr = dpr;
    const bw = Math.max(1, Math.round(width * dpr));
    const bh = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }
  }

  draw({ t, route, camera, windowSec, placed, active, realTime, sun, santaActive = true }) {
    const { ctx, w, h } = this;
    const u = w / 1920; // 1.0 at the 1920x1080 design size; scales with the stage
    const proj = createProjection(w, h, camera);
    this.proj = proj;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    this.drawGraticule(proj, u);
    this.drawBorders(proj, u);

    if (santaActive) {
      const tailStart = Math.max(0, t - RECENT_TRAIL_SECONDS);
      const trail = this.buildTrail(route, tailStart, t);

      const zoomAmp = clamp(1 + 0.16 * (camera.zoom - 1), 1, 1.7);
      const sparkAmp = clamp(1 + 0.12 * (camera.zoom - 1), 1, 1.6);
      if (trail.length >= 2) this.drawFadingTrail(proj, trail, u, zoomAmp, tailStart, t);

      this.drawStardust(route, t, realTime, u, proj, sparkAmp);
      this.drawCityMarks(active, placed, t, windowSec, realTime, u, proj);
    }

    if (sun) {
      this.drawSunMarker(sun, proj, u, realTime);
      if (sun.moon) this.drawMoonMarker(sun.moon, sun, proj, u, realTime);
    }
  }

  buildTrail(route, fromT, toT) {
    const points = [];
    const push = (seg, f) => {
      const p = pointAlongSegment(seg, f);
      const time = seg.t0 + f * seg.dur;
      const last = points[points.length - 1];
      if (
        !last ||
        Math.abs(last.lat - p.lat) > 1e-7 ||
        Math.abs(last.lonU - p.lonU) > 1e-7
      ) {
        points.push({ lat: p.lat, lonU: p.lonU, time });
      }
    };

    for (const seg of route.segments) {
      if (seg.t1 <= fromT) continue;
      if (seg.t0 >= toT) break;

      const f0 = clamp((Math.max(fromT, seg.t0) - seg.t0) / seg.dur, 0, 1);
      const f1 = clamp((toT - seg.t0) / seg.dur, 0, 1);
      if (f1 <= f0) continue;

      if (points.length === 0) push(seg, f0);

      for (let k = 1; k < TRAIL_SAMPLES; k += 1) {
        const f = k / TRAIL_SAMPLES;
        if (f > f0 + 1e-6 && f < f1 - 1e-6) push(seg, f);
      }

      push(seg, f1);
    }
    return points;
  }

  /** Draw the last hour of trail in time slices so it fades to nothing at the tail. */
  drawFadingTrail(proj, points, u, amp, tailStart, t) {
    const duration = Math.max(1e-6, t - tailStart);
    const chunks = 12;
    for (let c = 0; c < chunks; c += 1) {
      const a = tailStart + duration * (c / chunks);
      const b = tailStart + duration * ((c + 1) / chunks);
      const sub = [];
      for (let i = 0; i < points.length - 1; i += 1) {
        const p = points[i];
        const q = points[i + 1];
        if (q.time < a || p.time > b) continue;
        const t0 = Math.max(p.time, a);
        const t1 = Math.min(q.time, b);
        if (t1 < t0) continue;
        const span = q.time - p.time;
        const f0 = span > 1e-9 ? (t0 - p.time) / span : 0;
        const f1 = span > 1e-9 ? (t1 - p.time) / span : 0;
        const p0 = { lat: p.lat + (q.lat - p.lat) * f0, lonU: p.lonU + (q.lonU - p.lonU) * f0 };
        const p1 = { lat: p.lat + (q.lat - p.lat) * f1, lonU: p.lonU + (q.lonU - p.lonU) * f1 };
        const last = sub[sub.length - 1];
        if (!last || Math.abs(last.lat - p0.lat) > 1e-7 || Math.abs(last.lonU - p0.lonU) > 1e-7) {
          sub.push(p0);
        }
        sub.push(p1);
      }
      if (sub.length < 2) continue;
      const fade = clamp(((a + b) / 2 - tailStart) / duration, 0, 1);
      const strength = Math.pow(fade, 1.35);
      if (strength > 0.015) this.strokeTrail(proj, sub, u, strength, amp, false);
    }
  }

  strokeTrail(proj, points, u, strength, amp = 1, withShadow = true) {
    const { ctx } = this;
    const tracePath = () => {
      ctx.beginPath();
      const jumpLimit = proj.width / 2;
      let prevX = null;
      for (let i = 0; i < points.length; i += 1) {
        const p = proj.project(points[i].lat, points[i].lonU);
        if (i === 0 || (prevX !== null && Math.abs(p.x - prevX) > jumpLimit)) {
          ctx.moveTo(p.x, p.y);
        } else {
          ctx.lineTo(p.x, p.y);
        }
        prevX = p.x;
      }
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Dark underlay keeps the gold readable over bright city lights and daylight clouds.
    tracePath();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.58 * strength;
    ctx.strokeStyle = '#130c04';
    ctx.lineWidth = 6.4 * u * amp;
    if (withShadow) {
      ctx.shadowColor = 'rgba(8, 6, 2, 0.9)';
      ctx.shadowBlur = 11 * u * amp;
    }
    ctx.stroke();

    // Wide amber aura
    tracePath();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.46 * strength;
    ctx.strokeStyle = '#ffb54a';
    ctx.lineWidth = 8.4 * u * amp;
    if (withShadow) {
      ctx.shadowColor = 'rgba(255, 170, 64, 0.95)';
      ctx.shadowBlur = 22 * u * amp;
    }
    ctx.stroke();

    // Inner gold glow
    tracePath();
    ctx.globalAlpha = 0.70 * strength;
    ctx.strokeStyle = '#ffd17a';
    ctx.lineWidth = 2.8 * u * amp;
    if (withShadow) {
      ctx.shadowColor = 'rgba(255, 196, 100, 0.9)';
      ctx.shadowBlur = 10 * u * amp;
    }
    ctx.stroke();

    // Bright core
    tracePath();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.97 * Math.min(1, strength + 0.1);
    ctx.strokeStyle = '#fff4d6';
    ctx.lineWidth = 1.55 * u * amp;
    ctx.shadowBlur = 0;
    ctx.stroke();
    ctx.restore();
  }

  drawStardust(route, t, realTime, u, proj, sparkAmp = 1) {
    const { ctx, w, h } = this;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const tailStart = Math.max(0, t - RECENT_TRAIL_SECONDS);
    for (const seg of route.segments) {
      if (seg.t0 > t) break;
      if (seg.t1 < tailStart) continue;
      const fStart = clamp((tailStart - seg.t0) / seg.dur, 0, 1);
      const fEnd = clamp((t - seg.t0) / seg.dur, 0, 1);

      for (let k = 0; k <= 8; k += 1) {
        const f = k / 8;
        if (f < fStart - 1e-6 || f > fEnd + 1e-6) continue;
        const age = Math.max(0, t - (seg.t0 + f * seg.dur));
        if (age > RECENT_TRAIL_SECONDS) continue;
        const fade = Math.pow(clamp(1 - age / RECENT_TRAIL_SECONDS, 0, 1), 1.25);
        if (fade < 0.02) continue;
        const count = 4;

        const geo = pointAlongSegment(seg, f);
        const base = proj.project(geo.lat, geo.lonU);

        for (let j = 0; j < count; j += 1) {
          const seed = seg.index * 97.13 + k * 13.7 + j * 7.31 + 1.7;
          const h1 = hash(seed);
          const h2 = hash(seed + 1.37);
          const h3 = hash(seed + 2.91);
          const h4 = hash(seed + 4.19);

          const side = h1 < 0.5 ? -1 : 1;
          const dist = (2.5 + h2 * Math.sqrt(h2) * 27) * u * sparkAmp;
          const x = base.x + side * dist + (h3 - 0.5) * 9 * u;
          const y = base.y + (h4 - 0.5) * 18 * u - (1 + h3 * 7) * u;
          if (x < -24 || x > w + 24 || y < -24 || y > h + 24) continue;

          const twinkle = 0.55 + 0.45 * Math.sin(realTime * (1.2 + h3 * 2.6) + h1 * 30 + j * 1.9);
          const alpha = Math.max(0.1, 0.35 + 0.65 * twinkle) * fade;
          const r = (1.25 + h4 * 2.8) * u * sparkAmp;
          const flare = h2 > 0.80 ? 1.7 : 1;

          ctx.globalAlpha = Math.min(1, alpha);
          ctx.fillStyle = h3 > 0.62 ? '#ffd27a' : h3 > 0.28 ? '#ffe4a8' : '#fff1cf';
          if (r * flare > 1.9 * u || h2 > 0.84) {
            fourPointStar(ctx, x, y, r * flare * 1.25, 0.2, h1 * 3.14 + realTime * 0.2 * (h3 - 0.5));
          } else {
            ctx.beginPath();
            ctx.arc(x, y, r, 0, TAU);
            ctx.fill();
          }
        }
      }
    }
    ctx.restore();
  }

  drawCityMarks(active, placed, t, windowSec, realTime, u, proj) {
    const { ctx, w, h } = this;
    ctx.save();

    // Thin leader lines from each city dot to its callout card.
    if (placed && placed.length) {
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(0.75, 1.0 * u);
      ctx.strokeStyle = 'rgba(255, 226, 166, 0.52)';
      for (const item of placed) {
        ctx.beginPath();
        ctx.moveTo(item.px, item.py);
        ctx.lineTo(item.cx, item.cy);
        ctx.stroke();
      }
    }

    ctx.globalCompositeOperation = 'lighter';
    for (const city of active) {
      const p = proj.project(city.lat, city.lon);
      if (p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) continue;

      const age = Math.max(0, t - city.tSec);
      const freshWindow = Math.max(15 * 60, windowSec * 0.55);
      const fresh = t >= city.tSec && age <= freshWindow;
      const stale = clamp(age / Math.max(1, windowSec), 0, 1);

      // Expanding delivery pulse for recent arrivals.
      if (fresh) {
        for (let k = 0; k < 2; k += 1) {
          const phase = (realTime * 0.62 + k * 0.5 + city.id * 0.19) % 1;
          const radius = (5 + phase * 25) * u;
          ctx.globalAlpha = (1 - phase) * (1 - phase) * 0.6 * (1 - stale * 0.5);
          ctx.strokeStyle = '#ffd98a';
          ctx.lineWidth = 1.4 * u;
          ctx.beginPath();
          ctx.arc(p.x, p.y, radius, 0, TAU);
          ctx.stroke();
        }
      }

      // Solid pin at the city.
      const pulse = 0.82 + 0.18 * Math.sin(realTime * 2.4 + city.id);
      ctx.globalAlpha = 0.95 * (1 - stale * 0.35);
      ctx.fillStyle = '#ffe7b0';
      fourPointStar(ctx, p.x, p.y, 5.6 * u * pulse, 0.24, Math.PI / 4);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fffaf0';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.1 * u, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Small SUN badge at the subsolar point (where the sun is at high noon). */
  drawSunMarker(sun, proj, u, realTime) {
    const { ctx, w, h } = this;
    const p = proj.project(sun.declDeg, sun.subLonDeg);
    const margin = 46 * u;
    if (p.x < margin || p.x > w - margin || p.y < margin || p.y > h - margin) return;

    ctx.save();
    const pulse = 0.94 + 0.06 * Math.sin(realTime * 1.7);

    const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 34 * u);
    glow.addColorStop(0, 'rgba(255, 228, 154, 0.46)');
    glow.addColorStop(0.45, 'rgba(255, 190, 90, 0.16)');
    glow.addColorStop(1, 'rgba(255, 170, 60, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 34 * u, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = '#ffe2a0';
    ctx.lineWidth = 1.6 * u;
    ctx.lineCap = 'round';
    for (let i = 0; i < 8; i += 1) {
      const angle = (i * Math.PI) / 4 + realTime * 0.06;
      const r0 = 9.5 * u * pulse;
      const r1 = (i % 2 === 0 ? 15.5 : 13) * u * pulse;
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(angle) * r0, p.y + Math.sin(angle) * r0);
      ctx.lineTo(p.x + Math.cos(angle) * r1, p.y + Math.sin(angle) * r1);
      ctx.stroke();
    }

    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6.4 * u * pulse, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff8e0';
    ctx.beginPath();
    ctx.arc(p.x - 1.4 * u, p.y - 1.4 * u, 2.4 * u, 0, TAU);
    ctx.fill();

    const label = 'SUN';
    ctx.font = `700 ${9.5 * u}px Sora, "Segoe UI", sans-serif`;
    const textW = ctx.measureText(label).width;
    const pillW = textW + 14 * u;
    const pillH = 17 * u;
    const pillX = p.x - pillW / 2;
    const pillY = p.y + 19 * u;
    ctx.fillStyle = 'rgba(6, 12, 24, 0.84)';
    ctx.strokeStyle = 'rgba(255, 214, 130, 0.58)';
    ctx.lineWidth = 1 * u;
    roundRect(ctx, pillX, pillY, pillW, pillH, 8.5 * u);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffe9b2';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, p.x, pillY + pillH / 2 + 0.5 * u);
    ctx.restore();
  }

  /** MOON badge at the sublunar point: a small disc drawn with the current phase. */
  drawMoonMarker(moon, sun, proj, u, realTime) {
    const { ctx, w, h } = this;
    const p = proj.project(moon.declDeg, moon.subLonDeg);
    const margin = 46 * u;
    if (p.x < margin || p.x > w - margin || p.y < margin || p.y > h - margin) return;

    ctx.save();
    const pulse = 0.95 + 0.05 * Math.sin(realTime * 1.3);
    const r = 8.2 * u * pulse;

    const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 30 * u);
    glow.addColorStop(0, 'rgba(198, 216, 255, 0.32)');
    glow.addColorStop(0.5, 'rgba(160, 186, 240, 0.11)');
    glow.addColorStop(1, 'rgba(140, 170, 230, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 30 * u, 0, TAU);
    ctx.fill();

    // Dark side of the moon.
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, TAU);
    ctx.fillStyle = 'rgba(22, 30, 48, 0.92)';
    ctx.fill();
    ctx.lineWidth = 1.1 * u;
    ctx.strokeStyle = 'rgba(190, 208, 242, 0.55)';
    ctx.stroke();

    // Lit side: a half circle closed by the terminator ellipse.
    const k = clamp(moon.illumination, 0, 1);
    const rx = Math.max(0.001, r * Math.abs(1 - 2 * k));
    ctx.beginPath();
    if (moon.waxing) {
      ctx.arc(p.x, p.y, r, -Math.PI / 2, Math.PI / 2, false);
      if (k >= 0.5) ctx.ellipse(p.x, p.y, rx, r, 0, Math.PI / 2, Math.PI * 1.5, false);
      else ctx.ellipse(p.x, p.y, rx, r, 0, Math.PI / 2, -Math.PI / 2, true);
    } else {
      ctx.arc(p.x, p.y, r, Math.PI / 2, Math.PI * 1.5, false);
      if (k >= 0.5) ctx.ellipse(p.x, p.y, rx, r, 0, Math.PI * 1.5, Math.PI / 2, false);
      else ctx.ellipse(p.x, p.y, rx, r, 0, Math.PI * 1.5, Math.PI / 2, true);
    }
    ctx.closePath();
    const lit = ctx.createLinearGradient(p.x - r, p.y - r, p.x + r, p.y + r);
    lit.addColorStop(0, '#fdfbf2');
    lit.addColorStop(1, '#d7def2');
    ctx.fillStyle = lit;
    ctx.fill();

    // Pill label with the phase name; sits above the moon when the sun is close.
    const label = `MOON \u00b7 ${moonPhaseName(moon.phase).toUpperCase()}`;
    ctx.font = `700 ${9.5 * u}px Sora, "Segoe UI", sans-serif`;
    const textW = ctx.measureText(label).width;
    const pillW = textW + 14 * u;
    const pillH = 17 * u;
    const pillX = p.x - pillW / 2;
    let pillY = p.y + 19 * u;
    if (sun) {
      const sp = proj.project(sun.declDeg, sun.subLonDeg);
      if (Math.hypot(sp.x - p.x, sp.y - p.y) < 58 * u) pillY = p.y - 19 * u - pillH;
    }
    ctx.fillStyle = 'rgba(6, 12, 24, 0.84)';
    ctx.strokeStyle = 'rgba(186, 206, 246, 0.58)';
    ctx.lineWidth = 1 * u;
    roundRect(ctx, pillX, pillY, pillW, pillH, 8.5 * u);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#dbe6ff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, p.x, pillY + pillH / 2 + 0.5 * u);
    ctx.restore();
  }

  drawSantaGlow(point, realTime, u) {
    const { ctx, w, h } = this;
    const { x, y } = point;
    if (x < -80 || x > w + 80 || y < -80 || y > h + 80) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const glow = ctx.createRadialGradient(x, y, 0, x, y, 52 * u);
    glow.addColorStop(0, 'rgba(255, 224, 154, 0.42)');
    glow.addColorStop(0.36, 'rgba(255, 184, 86, 0.17)');
    glow.addColorStop(1, 'rgba(255, 160, 60, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 52 * u, 0, TAU);
    ctx.fill();

    const pulse = 0.72 + 0.28 * Math.sin(realTime * 2.1);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#fff4d4';
    fourPointStar(ctx, x, y, (21 + 5 * pulse) * u, 0.075, realTime * 0.22);
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#ffd68c';
    fourPointStar(ctx, x, y, (12 + 3 * pulse) * u, 0.07, realTime * 0.22 + Math.PI / 4);

    // Drifting golden embers around the sleigh.
    for (let i = 0; i < 18; i += 1) {
      const seed = i * 11.7 + 3.1;
      const period = 1.9 + hash(seed) * 2.0;
      const phase = ((realTime + hash(seed + 1) * period) / period) % 1;
      const angle = hash(seed + 2) * TAU;
      const drift = (7 + phase * 38) * u;
      const ex = x + Math.cos(angle) * drift + Math.sin(realTime * 1.3 + i) * 3 * u;
      const ey = y + Math.sin(angle) * drift * 0.72 - phase * 12 * u;
      const alpha = (1 - phase) * (0.35 + 0.65 * hash(seed + 3));
      const r = (0.9 + hash(seed + 4) * 1.6) * u;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#ffe2a0';
      if (i % 5 === 0) {
        fourPointStar(ctx, ex, ey, r * 2.7, 0.2, realTime * 0.5 + i);
      } else {
        ctx.beginPath();
        ctx.arc(ex, ey, r, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawGraticule(proj, u) {
    const { ctx, w, h } = this;
    const { camera, pxPerDeg, cx, cy } = proj;
    if (camera.zoom < 1.02) return;

    const latTop = camera.lat + h / 2 / pxPerDeg;
    const latBottom = camera.lat - h / 2 / pxPerDeg;
    const minLat = Math.max(-85, latBottom);
    const maxLat = Math.min(85, latTop);

    ctx.save();
    ctx.strokeStyle = 'rgba(188, 216, 255, 0.05)';
    ctx.lineWidth = Math.max(0.6, 0.9 * u);

    // Latitude circles
    for (let lat = -60; lat <= 60; lat += 30) {
      const y = cy - (lat - camera.lat) * pxPerDeg;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Longitude meridians
    const centerIndex = Math.round(camera.lon / 30);
    for (let i = -12; i <= 12; i += 1) {
      const lonU = (centerIndex + i) * 30;
      const x = cx + (lonU - camera.lon) * pxPerDeg;
      if (x < -2 || x > w + 2) continue;
      const y1 = cy - (maxLat - camera.lat) * pxPerDeg;
      const y2 = cy - (minLat - camera.lat) * pxPerDeg;
      ctx.beginPath();
      ctx.moveTo(x, y1);
      ctx.lineTo(x, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawBorders(proj, u) {
    const { ctx } = this;
    const { camera, pxPerDeg, cx, cy } = proj;
    if (!this.borderLines.length) return;

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 238, 205, 0.115)';
    ctx.lineWidth = Math.max(0.55, 0.72 * u);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();

    const pad = 40;
    for (const line of this.borderLines) {
      const shift = 360 * Math.round((camera.lon - line[0][0]) / 360);
      let prevLon = line[0][0] + shift;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      const projected = [];

      for (let i = 0; i < line.length; i += 1) {
        const rawLon = line[i][0];
        const lat = line[i][1];
        let lonU;
        if (i === 0) {
          lonU = rawLon + shift;
        } else {
          lonU = rawLon + 360 * Math.round((prevLon - rawLon) / 360);
        }
        prevLon = lonU;
        const x = cx + (lonU - camera.lon) * pxPerDeg;
        const y = cy - (lat - camera.lat) * pxPerDeg;
        projected.push(x, y);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }

      if (maxX < -pad || minX > this.w + pad || maxY < -pad || minY > this.h + pad) continue;

      ctx.moveTo(projected[0], projected[1]);
      for (let i = 2; i < projected.length; i += 2) {
        ctx.lineTo(projected[i], projected[i + 1]);
      }
    }
    ctx.stroke();
    ctx.restore();
  }
}
