export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const lerp = (a, b, t) => a + (b - a) * t;

export const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Wrap a longitude into [-180, 180). */
export const wrapLon = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180;

/** Shortest longitude difference: lon - reference, in [-180, 180). */
export const lonDelta = (lon, reference) => wrapLon(lon - reference);

/** Great-circle interpolation between two lat/lon points. */
export function slerpLatLon(lat1, lon1, lat2, lon2, f) {
  if (f <= 0) return { lat: lat1, lon: wrapLon(lon1) };
  if (f >= 1) return { lat: lat2, lon: wrapLon(lon2) };

  const p1 = lat1 * DEG;
  const l1 = lon1 * DEG;
  const p2 = lat2 * DEG;
  const l2 = lon2 * DEG;

  const x1 = Math.cos(p1) * Math.cos(l1);
  const y1 = Math.cos(p1) * Math.sin(l1);
  const z1 = Math.sin(p1);
  const x2 = Math.cos(p2) * Math.cos(l2);
  const y2 = Math.cos(p2) * Math.sin(l2);
  const z2 = Math.sin(p2);

  const dot = clamp(x1 * x2 + y1 * y2 + z1 * z2, -1, 1);
  const omega = Math.acos(dot);

  if (omega < 1e-7) {
    return { lat: lerp(lat1, lat2, f), lon: wrapLon(lerp(lon1, lon2, f)) };
  }

  const sinOmega = Math.sin(omega);
  const a = Math.sin((1 - f) * omega) / sinOmega;
  const b = Math.sin(f * omega) / sinOmega;

  const x = a * x1 + b * x2;
  const y = a * y1 + b * y2;
  const z = a * z1 + b * z2;

  return {
    lat: Math.atan2(z, Math.sqrt(x * x + y * y)) * RAD,
    lon: Math.atan2(y, x) * RAD,
  };
}

/**
 * Build an equirectangular projector for the current camera.
 * All coordinates are CSS pixels inside the 16:9 stage.
 */
export function createProjection(width, height, camera) {
  const pxPerDeg = (width / 360) * camera.zoom;
  const cx = width / 2;
  const cy = height / 2;

  return {
    width,
    height,
    pxPerDeg,
    cx,
    cy,
    camera,
    /** Project a wrapped lon/lat to the nearest copy on screen. */
    project(lat, lon) {
      const dLon = lonDelta(lon, camera.lon);
      return {
        x: cx + dLon * pxPerDeg,
        y: cy - (lat - camera.lat) * pxPerDeg,
        dLon,
        dx: dLon * pxPerDeg,
        dy: -(lat - camera.lat) * pxPerDeg,
      };
    },
    /** Project a continuously unwrapped longitude (used for route trails). */
    screen(lonUnwrapped, lat) {
      return {
        x: cx + (lonUnwrapped - camera.lon) * pxPerDeg,
        y: cy - (lat - camera.lat) * pxPerDeg,
      };
    },
  };
}
