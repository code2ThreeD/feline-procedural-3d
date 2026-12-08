/**
 * core/sdf-math.js
 * Precision Signed Distance Field (SDF) primitives and organic blending operators.
 */
export const SDF = {
  smin(a, b, k) {
    const h = Math.max(k - Math.abs(a - b), 0.0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  },
  ssub(base, cut, k) {
    return -this.smin(-base, cut, k);
  },
  smax(a, b, k) {
    return -this.smin(-a, -b, k);
  },
  sphere(px, py, pz, cx, cy, cz, r) {
    const dx = px - cx, dy = py - cy, dz = pz - cz;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
  },
  ellipsoid(px, py, pz, cx, cy, cz, rx, ry, rz) {
    const dx = px - cx, dy = py - cy, dz = pz - cz;
    const k0x = dx / rx, k0y = dy / ry, k0z = dz / rz;
    const k0 = Math.sqrt(k0x * k0x + k0y * k0y + k0z * k0z);
    if (k0 < 1e-6) return -Math.min(rx, ry, rz);
    const k1x = dx / (rx * rx), k1y = dy / (ry * ry), k1z = dz / (rz * rz);
    const k1 = Math.sqrt(k1x * k1x + k1y * k1y + k1z * k1z);
    return k0 * (k0 - 1.0) / k1;
  },
  capsule(px, py, pz, ax, ay, az, bx, by, bz, r) {
    const pax = px - ax, pay = py - ay, paz = pz - az;
    const bax = bx - ax, bay = by - ay, baz = bz - az;
    const baDot = bax * bax + bay * bay + baz * baz;
    const h = Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / Math.max(1e-6, baDot)));
    const dx = pax - bax * h, dy = pay - bay * h, dz = paz - baz * h;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
  },
  roundCone(px, py, pz, ax, ay, az, bx, by, bz, r1, r2) {
    const bax = bx - ax, bay = by - ay, baz = bz - az;
    const l2 = bax * bax + bay * bay + baz * baz;
    const rr = r1 - r2;
    const a2 = l2 - rr * rr;
    const il2 = 1.0 / Math.max(1e-6, l2);
    const pax = px - ax, pay = py - ay, paz = pz - az;
    const y = pax * bax + pay * bay + paz * baz;
    const z = y - l2;
    const x2 = (pax * l2 - bax * y) ** 2 + (pay * l2 - bay * y) ** 2 + (paz * l2 - baz * y) ** 2;
    const y2 = y * y * l2;
    const z2 = z * z * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
  },
  normal(fn, x, y, z, eps = 0.004) {
    const nx = fn(x + eps, y, z) - fn(x - eps, y, z);
    const ny = fn(x, y + eps, z) - fn(x, y - eps, z);
    const nz = fn(x, y, z + eps) - fn(x, y, z - eps);
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1.0;
    return [nx / len, ny / len, nz / len];
  }
};
