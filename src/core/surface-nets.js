/**
 * core/surface-nets.js
 * Adaptive Axis-Warped Surface Nets Isosurface Extractor + Taubin Volume-Preserving Smoothing.
 * Compresses voxel density 2.2x around the feline head, ears, nose, eyelids & mouth
 * for razor-sharp craniofacial sculpting inside a single watertight mesh.
 */
import { SDF } from './sdf-math.js';

function buildAxisCoords(minV, maxV, N, focusCenter, focusWidth, focusStrength) {  // Build monotonic warped 1D coordinates with higher density around focusCenter
  const weights = new Float32Array(N);
  let sum = 0;
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N;
    const v = minV + u * (maxV - minV);
    const d = (v - focusCenter) / focusWidth;
    // Higher density => smaller step size => inverse weight
    const density = 1.0 + focusStrength * Math.exp(-d * d);
    const stepW = 1.0 / density;
    weights[i] = stepW;
    sum += stepW;
  }
  const coords = new Float32Array(N + 1);
  coords[0] = minV;
  let acc = 0;
  for (let i = 0; i < N; i++) {
    acc += weights[i];
    coords[i + 1] = minV + (acc / sum) * (maxV - minV);
  }
  coords[N] = maxV;
  return coords;
}

export function buildSurfaceNetsGeometry(sdfFn, bounds, resolution = 66, focus = null) {
  const [minX, minY, minZ] = bounds.min;
  const [maxX, maxY, maxZ] = bounds.max;
  const N = resolution;

  const xs = focus
    ? buildAxisCoords(minX, maxX, N, focus.x, focus.rx, focus.sx)
    : buildAxisCoords(minX, maxX, N, 0, 1, 0);
  const ys = focus
    ? buildAxisCoords(minY, maxY, N, focus.y, focus.ry, focus.sy)
    : buildAxisCoords(minY, maxY, N, 0, 1, 0);
  const zs = focus
    ? buildAxisCoords(minZ, maxZ, N, focus.z, focus.rz, focus.sz)
    : buildAxisCoords(minZ, maxZ, N, 0, 1, 0);

  const strideY = N + 1;
  const strideZ = (N + 1) * (N + 1);
  // Conservative voxel size (the coarsest of the three base steps). The axes are
  // non-uniformly warped, so this is an upper bound used only to clamp the
  // surface re-projection step.
  const voxelSize = Math.min(
    (xs[N] - xs[0]) / N,
    (ys[N] - ys[0]) / N,
    (zs[N] - zs[0]) / N
  );
  const field = new Float32Array((N + 1) * (N + 1) * (N + 1));

  for (let k = 0; k <= N; k++) {
    const z = zs[k];
    for (let j = 0; j <= N; j++) {
      const y = ys[j];
      const baseIdx = k * strideZ + j * strideY;
      for (let i = 0; i <= N; i++) {
        field[baseIdx + i] = sdfFn(xs[i], y, z);
      }
    }
  }

  const cellVert = new Int32Array(N * N * N).fill(-1);
  const verts = [];
  const edges = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
  const cornerOff = [[0,0,0],[1,0,0],[0,1,0],[1,1,0],[0,0,1],[1,0,1],[0,1,1],[1,1,1]];
  const vVals = new Float32Array(8);

  for (let k = 0; k < N; k++) {
    const z0 = zs[k], dz = zs[k + 1] - z0;
    for (let j = 0; j < N; j++) {
      const y0 = ys[j], dy = ys[j + 1] - y0;
      for (let i = 0; i < N; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const [ox, oy, oz] = cornerOff[c];
          const val = field[(k + oz) * strideZ + (j + oy) * strideY + (i + ox)];
          vVals[c] = val;
          if (val < 0) mask |= (1 << c);
        }
        if (mask === 0 || mask === 255) continue;

        let cx = 0, cy = 0, cz = 0, count = 0;
        for (let e = 0; e < 12; e++) {
          const a = edges[e][0], b = edges[e][1];
          const va = vVals[a], vb = vVals[b];
          if ((va < 0) === (vb < 0)) continue;
          const t = va / (va - vb);
          const ca = cornerOff[a], cb = cornerOff[b];
          cx += ca[0] + (cb[0] - ca[0]) * t;
          cy += ca[1] + (cb[1] - ca[1]) * t;
          cz += ca[2] + (cb[2] - ca[2]) * t;
          count++;
        }
        if (count > 0) {
          const inv = 1.0 / count;
          const x0 = xs[i], dx = xs[i + 1] - x0;
          cellVert[k * N * N + j * N + i] = verts.length / 3;
          verts.push(x0 + cx * inv * dx, y0 + cy * inv * dy, z0 + cz * inv * dz);
        }
      }
    }
  }

  const indices = [];
  const cIdx = (i, j, k) => cellVert[k * N * N + j * N + i];

  for (let k = 1; k < N; k++) {
    for (let j = 1; j < N; j++) {
      for (let i = 1; i < N; i++) {
        const v0 = field[k * strideZ + j * strideY + i];
        const vx = field[k * strideZ + j * strideY + (i + 1)];
        if ((v0 < 0) !== (vx < 0)) {
          const a = cIdx(i, j - 1, k - 1), b = cIdx(i, j, k - 1), c = cIdx(i, j, k), d = cIdx(i, j - 1, k);
          if (a >= 0 && b >= 0 && c >= 0 && d >= 0) {
            if (v0 < 0) indices.push(a, b, c, a, c, d);
            else indices.push(a, c, b, a, d, c);
          }
        }
        const vy = field[k * strideZ + (j + 1) * strideY + i];
        if ((v0 < 0) !== (vy < 0)) {
          const a = cIdx(i - 1, j, k - 1), b = cIdx(i - 1, j, k), c = cIdx(i, j, k), d = cIdx(i, j, k - 1);
          if (a >= 0 && b >= 0 && c >= 0 && d >= 0) {
            if (v0 < 0) indices.push(a, b, c, a, c, d);
            else indices.push(a, c, b, a, d, c);
          }
        }
        const vz = field[(k + 1) * strideZ + j * strideY + i];
        if ((v0 < 0) !== (vz < 0)) {
          const a = cIdx(i - 1, j - 1, k), b = cIdx(i, j - 1, k), c = cIdx(i, j, k), d = cIdx(i - 1, j, k);
          if (a >= 0 && b >= 0 && c >= 0 && d >= 0) {
            if (v0 < 0) indices.push(a, b, c, a, c, d);
            else indices.push(a, c, b, a, d, c);
          }
        }
      }
    }
  }

  // Volume-preserving Taubin smoothing (gentle on high-res facial creases!)
  const vCount = verts.length / 3;
  const posArr = new Float32Array(verts);
  const adjSum = new Float32Array(verts.length);
  const adjCnt = new Uint16Array(vCount);

  const smoothPass = (lambda) => {
    adjSum.fill(0);
    adjCnt.fill(0);
    for (let t = 0; t < indices.length; t += 3) {
      const i0 = indices[t], i1 = indices[t + 1], i2 = indices[t + 2];
      const pairs = [[i0, i1], [i1, i2], [i2, i0]];
      for (let p = 0; p < 3; p++) {
        const u = pairs[p][0], v = pairs[p][1];
        adjSum[u * 3] += posArr[v * 3]; adjSum[u * 3 + 1] += posArr[v * 3 + 1]; adjSum[u * 3 + 2] += posArr[v * 3 + 2]; adjCnt[u]++;
        adjSum[v * 3] += posArr[u * 3]; adjSum[v * 3 + 1] += posArr[u * 3 + 1]; adjSum[v * 3 + 2] += posArr[u * 3 + 2]; adjCnt[v]++;
      }
    }
    for (let i = 0; i < vCount; i++) {
      const cnt = adjCnt[i];
      if (!cnt) continue;
      const inv = 1.0 / cnt;
      posArr[i * 3] += (adjSum[i * 3] * inv - posArr[i * 3]) * lambda;
      posArr[i * 3 + 1] += (adjSum[i * 3 + 1] * inv - posArr[i * 3 + 1]) * lambda;
      posArr[i * 3 + 2] += (adjSum[i * 3 + 2] * inv - posArr[i * 3 + 2]) * lambda;
    }
  };
  // Taubin λ/μ smoothing, correctly PAIRED: every positive (shrink) pass is
  // followed by a matching negative (grow) pass, so the net volume change is
  // ~zero and fine creases survive. The old 0.35 / -0.37 / +0.24 sequence left
  // +0.22 of uncancelled smoothing, which erased anything under ~3 voxels.
  smoothPass(0.50);
  smoothPass(-0.53);

  // Re-project the smoothed vertices back onto the isosurface. DAMPED and
  // half-voxel clamped: after smin blending the field is not a true Euclidean
  // distance (|grad| != 1), so a full Newton step overshoots and throws
  // vertices around — that produced the mottled bib on the chest.
  const normals = new Float32Array(verts.length);
  const colors = new Float32Array(verts.length);
  const maxStep = 0.5 * voxelSize;
  for (let i = 0; i < vCount; i++) {
    let px = posArr[i * 3], py = posArr[i * 3 + 1], pz = posArr[i * 3 + 2];
    const n = SDF.normal(sdfFn, px, py, pz, 0.004);
    const d = sdfFn(px, py, pz);
    const step = Math.max(-maxStep, Math.min(maxStep, d * 0.5));
    px -= step * n[0]; py -= step * n[1]; pz -= step * n[2];
    posArr[i * 3] = px; posArr[i * 3 + 1] = py; posArr[i * 3 + 2] = pz;

    normals[i * 3] = n[0]; normals[i * 3 + 1] = n[1]; normals[i * 3 + 2] = n[2];

    // Subtle dermal vertex color (warm pink inside ear concha, neutral everywhere else)
    const hOffY = (focus && focus.headY !== undefined) ? focus.headY : 1.48;
    const hOffZ = (focus && focus.headZ !== undefined) ? focus.headZ : 0.34;
    const hScale = (focus && focus.headScale !== undefined) ? focus.headScale : 1.0;
    const ax = Math.abs(px) / hScale, hy = (py - hOffY) / hScale, hz = (pz - hOffZ) / hScale;
    // FEATHERED, not boxed. This was a hard in/out test, so the concha colour
    // stopped on a razor line that followed the ear as it moved — a second
    // flickering edge on top of the fur one. Six overlapping ramps give the
    // membrane a soft rim that the surrounding fur can grow over.
    const sstep = (a, b, v) => {
      const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const inEar = sstep(0.20, 0.26, hy) * sstep(0.47, 0.41, hy)
                * sstep(0.15, 0.19, ax) * sstep(0.31, 0.27, ax)
                * sstep(-0.04, 0.00, hz) * sstep(0.14, 0.10, hz)
                * sstep(0.50, 0.66, n[2]);
    // Desaturated from (0.92, 0.68, 0.66): at full mask that base blew out to the
    // bright salmon the cup was reading as. Mucous membrane is a duller rose.
    colors[i * 3] = 1.0 + (0.87 - 1.0) * inEar;
    colors[i * 3 + 1] = 1.0 + (0.71 - 1.0) * inEar;
    colors[i * 3 + 2] = 1.0 + (0.69 - 1.0) * inEar;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}
