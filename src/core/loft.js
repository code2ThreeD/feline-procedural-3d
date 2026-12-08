/**
 * core/loft.js
 * Swept-ellipse implicit — the torso primitive.
 *
 * A chain of overlapping spheres soft-blended with smin inflates the isosurface
 * by k/4 at every seam (see SDF.smin). On a 0.19-radius torso that is a 16-18 %
 * radial bulge per joint, which is what made the old cat look like a caterpillar.
 *
 * This sweeps ONE vertical ellipse along a spine instead, so the surface is
 * continuous by construction and the silhouette is art-directed by the station
 * table rather than emerging from a blend accident.
 *
 * Stations are ordered front (+z) to rear (-z) and must be monotone in z:
 *   { z, top, bot, rx }   top/bot = back and belly height, rx = half-width
 *
 * The spline is Catmull-Rom in index space (C1, no flat spots at the stations).
 * A z-uniform lookup table is built once, so a distance query is O(1).
 */

/** Catmull-Rom through four control values at parameter t in [0,1]. */
function cr(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t +
                (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
                (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** Index-space spline evaluation with clamped ends. `s` in [0, n-1]. */
function sampleStations(stations, s, key) {
  const n = stations.length;
  if (n === 1) return stations[0][key];
  const i = Math.min(n - 2, Math.max(0, Math.floor(s)));
  const f = s - i;
  const p1 = stations[i][key];
  const p2 = stations[i + 1][key];
  const p0 = i > 0 ? stations[i - 1][key] : p1 - (p2 - p1);
  const p3 = i + 2 < n ? stations[i + 2][key] : p2 + (p2 - p1);
  return cr(p0, p1, p2, p3, f);
}

const _lutCache = new WeakMap();

/**
 * Build (or fetch) the z-uniform lookup table for a station table.
 * Returns { top, bot, rx, bins, zFront, zRear, step }.
 *
 * `endCap` rounds BOTH ends off with a quarter-ellipse instead of leaving the
 * loft as a cylinder with flat plates screwed on. A cat has no flat disc facing
 * forward at the chest and none facing backward at the rump, and a flat cap
 * shades as one flat tone — which is exactly the pale oval that used to sit on
 * the chest. The LUT spans [zRear - endCap, zFront + endCap] and the cross
 * section is scaled toward the end station's centre so the surface closes in a
 * dome.
 */
export function getSpineLut(stations, bins = 320, endCap = 0.0) {
  const cached = _lutCache.get(stations);
  if (cached && cached.bins === bins && cached.endCap === endCap) return cached;

  const n = stations.length;
  const zFront0 = stations[0].z;
  const zRear0 = stations[n - 1].z;
  const zFront = zFront0 + endCap;
  const zRear = zRear0 - endCap;
  const cap = endCap > 1e-6 ? endCap : 0;
  // A bare sqrt dome ends in a needle. Flooring the shrink factor leaves a small
  // disc at the very tip — sub-voxel, so it never shows.
  const CAP_FLOOR = 0.10;

  const top = new Float32Array(bins);
  const bot = new Float32Array(bins);
  const rx = new Float32Array(bins);

  // March the spline from the front station to the rear one, filling bins in
  // descending z. z(s) is monotone decreasing, so a single forward pass works.
  const ds = 0.0015;
  let s = 0;
  for (let b = bins - 1; b >= 0; b--) {
    const zb = zRear + (zFront - zRear) * (b + 0.5) / bins;
    let guard = 0;
    while (s + ds < n - 1 && sampleStations(stations, s + ds, 'z') >= zb && guard++ < 200000) {
      s += ds;
    }
    let t0 = sampleStations(stations, s, 'top');
    let b0 = sampleStations(stations, s, 'bot');
    let r0 = sampleStations(stations, s, 'rx');

    if (cap > 0) {
      let over = 0;
      if (zb > zFront0) over = (zb - zFront0) / cap;
      else if (zb < zRear0) over = (zRear0 - zb) / cap;
      if (over > 0) {
        const q = Math.min(1, over);
        const f = Math.max(CAP_FLOOR, Math.sqrt(Math.max(0, 1 - q * q)));
        const cy = (t0 + b0) * 0.5;
        t0 = cy + (t0 - cy) * f;
        b0 = cy + (b0 - cy) * f;
        r0 *= f;
      }
    }

    top[b] = t0;
    bot[b] = b0;
    rx[b] = r0;
  }

  const lut = { top, bot, rx, bins, zFront, zRear, step: (zFront - zRear) / bins, endCap };
  _lutCache.set(stations, lut);
  return lut;
}

/**
 * Signed distance to the swept torso.
 *
 * `loftDistance(x, y, z, lut, zMin, zMax)` — the optional zMin/zMax clamp the
 * axial extent, which is how the torso is sliced into chest / back / waist /
 * rump for skin-region gating.
 */
export function loftDistance(x, y, z, lut, zMin = -Infinity, zMax = Infinity) {
  const { top, bot, rx, bins, zFront, zRear, step } = lut;

  // Which station pair are we between? (inverse of zb = zRear + step*(b+0.5))
  const bb = (z - zRear) / step - 0.5;
  const bi = bb <= 0 ? 0 : bb >= bins - 1 ? bins - 1 : bb;
  const i0 = bi | 0;
  const i1 = i0 + 1 < bins ? i0 + 1 : bins - 1;
  const t = bi - i0;

  const cyTop = top[i0] + (top[i1] - top[i0]) * t;
  const cyBot = bot[i0] + (bot[i1] - bot[i0]) * t;
  const cx = rx[i0] + (rx[i1] - rx[i0]) * t;

  const cy = (cyTop + cyBot) * 0.5;
  const ry = Math.max(1e-4, (cyTop - cyBot) * 0.5);
  const rxx = Math.max(1e-4, cx);

  // Elliptical radial distance: (r-1) scaled by 1/|grad r| so the field stays
  // roughly metric and surface-nets interpolation behaves.
  const dx = x / rxx;
  const dy = (y - cy) / ry;
  const r2 = dx * dx + dy * dy;
  const r = Math.sqrt(r2);
  let dRadial;
  if (r < 1e-6) {
    dRadial = -Math.min(rxx, ry);
  } else {
    const gx = dx / rxx, gy = dy / ry;
    const grad = Math.sqrt(gx * gx + gy * gy) / r;
    dRadial = (r - 1) / (grad > 1e-9 ? grad : 1e-9);
  }

  // Axial term: signed distance beyond the (optionally clamped) range.
  const aMax = zMax < zFront ? zMax : zFront;
  const aMin = zMin > zRear ? zMin : zRear;
  const qy = Math.max(aMin - z, z - aMax);

  const qx = dRadial;
  const mx = qx > 0 ? qx : 0;
  const my = qy > 0 ? qy : 0;
  const inner = qx > qy ? qx : qy;
  return (inner < 0 ? inner : 0) + Math.sqrt(mx * mx + my * my);
}
