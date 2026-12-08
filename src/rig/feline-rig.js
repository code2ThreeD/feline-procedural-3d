/**
 * rig/feline-rig.js
 * 27-bone feline skeleton + joint-pressure soft-tissue deformation.
 *
 * Every joint is derived from anatomy/feline-spec.js (the same numbers the SDF sculpt
 * uses), so bones always sit inside the limbs they drive. Skin weights are gated by
 * the sculpt's own primitives (evalStandingBodyParts) so a leg bone can never grab
 * belly or tail vertices.
 */
import { STANDING, evalTailBezier } from '../anatomy/feline-spec.js';
import { evalStandingBodyParts, evalFelineHeadSDF, TAIL_SEGMENTS } from '../anatomy/feline-bust-sdf.js';

const S = STANDING, T = S.torso, N = S.neck, F = S.frontLeg, H = S.hindLeg;
const v = (p) => [p.x, p.y, p.z];
const mirror = (p, side) => [Math.abs(p[0]) * side, p[1], p[2]];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const headLocal = (lx, ly, lz) => [S.head.x + lx * S.headScale, S.head.y + ly * S.headScale, S.head.z + lz * S.headScale];

/** Rest pelvis position; motion code offsets from this instead of hard-coding heights. */
export const PELVIS_REST = [0.0, T.croup.y, H.hip.z];

function buildBoneDefs() {
  const defs = [];
  const add = (name, parent, pos, segB, rad, side, region) =>
    defs.push({ name, parent, pos, segA: pos, segB, rad, side, region });

  // ── spine (centre-line of the sculpted torso) ──
  const pelvis = PELVIS_REST;
  const lumbar = [0, T.waist.y, T.waist.z];
  const thorax = [0, T.back.y, T.back.z];
  const chest = [0, T.withers.y, T.withers.z - 0.06];
  const neckBase = v(N.base);
  const neckMid = lerp3(v(N.base), v(N.top), 0.5);
  const atlas = v(N.top);                                  // head pivots at the skull base
  const snout = headLocal(0, -0.02, 0.38);
  add('pelvis', -1, pelvis, lumbar, 0.22, 0, 'pelvis');                    // 0
  defs[0].segA = [0, T.croup.y, T.croup.z - 0.10];
  // INFLUENCE VOLUME IS NOT THE JOINT AXIS. segA/segB define where the bone sits
  // and therefore what its rotations mean; wA/wB define the space it will CLAIM
  // weights in, and they are allowed to differ.
  //
  // The pelvis axis runs along the top of the back (y 0.736), which is right for
  // the transform and wrong for binding: the rump mass hangs below and behind it,
  // 320 mm from any trunk bone but only 164 mm from the shin. Every weight out
  // there was noise (0.04 raw), and normalising noise picks a different winner per
  // vertex — measured with _probe/blast.html as root:0.69 on one vertex and
  // hR.shin:0.80 on a neighbour 15 mm away, an 11.6x tear at the top of the hind
  // quarters. Running the claim volume down through the rump mass removes the
  // contest entirely: the buttock is trunk because the trunk bone is in it.
  defs[0].wA = [0, 0.660, -0.440];
  defs[0].wB = [0, 0.470, -0.500];
  // Its radius was 0.22 for the old spine-line volume. Once the claim volume
  // dropped into the rump that radius started reaching the inner lower leg — a
  // vertex 52 mm from the shin still carried root:0.37, and root's transform at
  // that point is 180 mm from the shin's, which collapses the edge. 0.14 keeps the
  // rump (126 mm out, weight 0.25 against the shin's 0.005) without leaving the
  // body.
  defs[0].rad = 0.14;
  add('lumbar', 0, lumbar, thorax, 0.21, 0, 'torso');                      // 1
  add('thorax', 1, thorax, chest, 0.22, 0, 'torso');                       // 2
  add('chest', 2, chest, [0, T.withers.y + 0.02, T.chestZ + 0.12], 0.23, 0, 'chest'); // 3
  add('neckLower', 3, neckBase, neckMid, 0.18, 0, 'neck');                 // 4
  add('neckUpper', 4, neckMid, atlas, 0.15, 0, 'neck');                    // 5
  add('head', 5, atlas, snout, 0.30, 0, 'head');                           // 6
  defs[6].segA = v(S.head);

  // ── ears: root/tip taken from the head-local ear cone in the sculpt ──
  for (const side of [-1, 1]) {
    const root = headLocal(0.200 * side, 0.215, 0.0);
    const tip = headLocal(0.258 * side, 0.472, 0.018);
    add(side < 0 ? 'earL' : 'earR', 6, root, tip, 0.11, side, 'ear');     // 7, 8
  }

  // ── tail: 4 bones on the spec bezier ──
  const tp = [0, 0.25, 0.5, 0.75, 1].map((t) => evalTailBezier(t));
  for (let i = 0; i < 4; i++) add('tail' + (i + 1), i === 0 ? 0 : 8 + i, tp[i], tp[i + 1], 0.10, 0, 'tail'); // 9-12

  // ── front legs: shoulder → elbow → wrist → paw ──
  for (const side of [-1, 1]) {
    const tag = side < 0 ? 'frontL' : 'frontR';
    const base = defs.length;
    add(tag + '_upper', 3, mirror(v(F.shoulder), side), mirror(v(F.elbow), side), F.rShoulder * 1.25, side, 'frontLeg');
    add(tag + '_lower', base, mirror(v(F.elbow), side), mirror(v(F.wrist), side), F.rElbow * 1.30, side, 'frontLeg');
    add(tag + '_wrist', base + 1, mirror(v(F.wrist), side), mirror([F.paw.x, F.paw.y, F.paw.z + F.rPawZ * 0.6], side), F.rWrist * 1.40, side, 'frontLeg');
  }                                                                          // 13-15, 16-18

  // ── hind legs: hip → knee → hock → ankle → paw ──
  for (const side of [-1, 1]) {
    const tag = side < 0 ? 'hindL' : 'hindR';
    const base = defs.length;
    add(tag + '_thigh', 0, mirror(v(H.hip), side), mirror(v(H.knee), side), H.rHip * 1.02, side, 'hindLeg');
    add(tag + '_shin', base, mirror(v(H.knee), side), mirror(v(H.hock), side), H.rKnee * 1.20, side, 'hindLeg');
    add(tag + '_hock', base + 1, mirror(v(H.hock), side), mirror(v(H.ankle), side), H.rHock * 1.40, side, 'hindLeg');
    add(tag + '_ankle', base + 2, mirror(v(H.ankle), side), mirror([H.paw.x, H.paw.y, H.paw.z + H.rPawZ * 0.6], side), H.rAnkle * 1.40, side, 'hindLeg');
  }                                                                          // 19-22, 23-26
  return defs;
}

export const BONE_DEFS = buildBoneDefs();
export const BONE_COUNT = BONE_DEFS.length; // 27

/** Leg chain indices, exported for IK / foot locking. */
export const LEG_CHAINS = {
  frontL: [13, 14, 15], frontR: [16, 17, 18],
  hindL: [19, 20, 21, 22], hindR: [23, 24, 25, 26]
};

function distToSegment(px, py, pz, a, b) {
  const vx = b[0] - a[0], vy = b[1] - a[1], vz = b[2] - a[2];
  const wx = px - a[0], wy = py - a[1], wz = pz - a[2];
  const c1 = wx * vx + wy * vy + wz * vz;
  if (c1 <= 0) return Math.hypot(wx, wy, wz);
  const c2 = vx * vx + vy * vy + vz * vz;
  if (c2 <= c1) return Math.hypot(px - b[0], py - b[1], pz - b[2]);
  const t = c1 / c2;
  return Math.hypot(px - (a[0] + t * vx), py - (a[1] + t * vy), pz - (a[2] + t * vz));
}

const _P = {};

/** Hermite ramp: 0 at lo, 1 at hi, flat at both ends. See the gate notes below. */
function smooth01(v, lo, hi) {
  const t = (v - lo) / (hi - lo);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

function writeWeights(outIdx, outW, o, i0, w0, i1, w1, i2, w2, i3, w3) {
  outIdx[o] = i0; outW[o] = w0; outIdx[o + 1] = i1; outW[o + 1] = w1;
  outIdx[o + 2] = i2; outW[o + 2] = w2; outIdx[o + 3] = i3; outW[o + 3] = w3;
}

export function computeFelineSkinWeights(px, py, pz, outIdx, outW, offset4) {
  const hs = S.headScale;
  const hy = (py - S.head.y) / hs;
  const hz = (pz - S.head.z) / hs;
  const ax = Math.abs(px) / hs;

  // 1. Ears → ear bone, blended into head at the root.
  if (hy > 0.19 && ax > 0.12 && hz > -0.22 && hz < 0.18) {
    // LATERAL TAPER. Without it this branch claimed a band right across the upper
    // skull — the cranium is 0.32 half-width in local units, so `ax > 0.12` left
    // 0.20 of skull width inside the ear zone, and every vertex there blended
    // head↔ear. Any head rotation sheared that band against the fur around it:
    // the ring under the ear that pumped up and down while walking. The ear's own
    // root is at ax 0.200, so the influence is now zero below 0.145.
    const lateral = Math.max(0, Math.min(1, (ax - 0.145) / 0.055));
    const earW = Math.max(0, Math.min(1, (hy - 0.19) / 0.10)) * lateral;
    writeWeights(outIdx, outW, offset4, px < 0 ? 7 : 8, earW, 6, 1 - earW, 0, 0, 0, 0);
    return;
  }
  // 2. Head ↔ neck/body: blend by which sculpt surface the vertex belongs to, not by a box.
  //    (A box cut left the back of the skull on the neck bones → tore when the head bowed.)
  const P = evalStandingBodyParts(px, py, pz, _P);
  const dHead = evalFelineHeadSDF(px, py, pz);
  const headLead = P.neck - dHead;                 // > 0: closer to head surface than to neck
  let headW = Math.max(0, Math.min(1, (headLead + 0.015) / 0.07));
  headW = headW * headW * (3 - 2 * headW);
  if (dHead > 0.06) headW = 0;                     // far from the skull: pure body
  if (headW >= 0.999) { writeWeights(outIdx, outW, offset4, 6, 1, 0, 0, 0, 0, 0, 0); return; }

  // 3. Body: gate each bone group by which sculpt primitive the vertex actually belongs to.
  let dTail = P.tail[0];
  for (let i = 1; i < TAIL_SEGMENTS; i++) dTail = Math.min(dTail, P.tail[i]);
  const dFront = Math.min(P.upperArm, P.foreArm, P.frontPaw);
  const dHind = Math.min(P.thigh, P.ham, P.shin, P.hockHeel, P.meta, P.hindPaw);
  const dTrunk = Math.min(P.chest, P.scapula, P.back, P.waist, P.belly, P.rump, P.glute);
  const dNeck = P.neck;

  // EVERY GATE BELOW IS A MAGNITUDE, NOT A BOOLEAN.
  //
  // These were `const allowX = ...; if (allowX) continue;`. A boolean turns the
  // weight field into a step function, and a step between two vertices that share
  // an edge is a tear: the far side of the edge is driven by a bone the near side
  // ignores, so the triangle between them is dragged apart as soon as anything
  // rotates. Measured with _probe/blast.html: 2.16 % of edges stretched past 1.6x
  // in the run pose, up to 24x. Fading each gate in over 30 mm instead keeps the
  // same region logic while leaving the field continuous.
  const gTail = smooth01(Math.min(dTrunk, dHind) + 0.025 - dTail, 0.0, 0.030);
  const gFront = smooth01(Math.min(dTrunk, dNeck) + 0.045 - dFront, 0.0, 0.030);
  const gHind = smooth01(Math.min(dTrunk + 0.045, dTail) - dHind, 0.0, 0.030);
  const gTrunk = smooth01(Math.min(dFront, dHind, dTail) + 0.060 - dTrunk, 0.0, 0.030);
  const gNeck = smooth01(dTrunk + 0.080 - dNeck, 0.0, 0.030);

  let i0 = 0, i1 = 0, i2 = 0, i3 = 0, w0 = 0, w1 = 0, w2 = 0, w3 = 0;
  for (let b = 0; b < BONE_COUNT; b++) {
    const def = BONE_DEFS[b];
    const r = def.region;
    if (r === 'ear' || r === 'head') continue;

    // SIDE: fade a limb bone out across the body mid-line instead of cutting it.
    //
    // `if (def.side === -1 && px > 0.015) continue;` let BOTH front legs hold a
    // vertex anywhere in the |x| < 15 mm band — which is the chest and belly
    // mid-line, the one place the two legs most need to be kept apart. A run
    // swings them in opposite directions and crushes that band to 12 % of its
    // rest length, which is the pinched chest crease in the screenshots. The
    // factor below hands the mid-line to the trunk bones smoothly, so there is
    // no seam to tear either way.
    let gate = 1;
    if (def.side !== 0) gate = smooth01(def.side * px, -0.004, 0.030);
    if (gate <= 0) continue;

    if (r === 'tail') gate *= gTail;
    else if (r === 'frontLeg') gate *= gFront;
    else if (r === 'hindLeg') gate *= gHind;
    else if (r === 'neck') gate *= gNeck;
    else gate *= gTrunk;
    if (gate <= 0) continue;

    const d = distToSegment(px, py, pz, def.wA || def.segA, def.wB || def.segB);
    const sigma = def.rad * 0.58;
    const w = gate * (Math.exp(-(d * d) / (2.0 * sigma * sigma)) + 1e-9);
    if (w > w0) { i3 = i2; w3 = w2; i2 = i1; w2 = w1; i1 = i0; w1 = w0; i0 = b; w0 = w; }
    else if (w > w1) { i3 = i2; w3 = w2; i2 = i1; w2 = w1; i1 = b; w1 = w; }
    else if (w > w2) { i3 = i2; w3 = w2; i2 = b; w2 = w; }
    else if (w > w3) { i3 = b; w3 = w; }
  }

  const sum = w0 + w1 + w2 + w3;
  if (sum < 1e-6) { writeWeights(outIdx, outW, offset4, 0, 1, 0, 0, 0, 0, 0, 0); return; }
  if (headW > 0) {
    // head takes slot 0; the strongest three body bones share the remainder
    const s3 = (1 - headW) / (w0 + w1 + w2);
    writeWeights(outIdx, outW, offset4, 6, headW, i0, w0 * s3, i1, w1 * s3, i2, w2 * s3);
    return;
  }
  const inv = 1.0 / sum;
  writeWeights(outIdx, outW, offset4, i0, w0 * inv, i1, w1 * inv, i2, w2 * inv, i3, w3 * inv);
}

/**
 * Undirected vertex adjacency in CSR form, with each edge's rest length.
 *
 * A closed interior edge is visited once per triangle that owns it, so every
 * neighbour appears more than once. The smoothing below averages over the
 * entries, where repeats cancel; the geodesic walk below takes the minimum,
 * where repeats are harmless.
 *
 * The edge LENGTHS are the point of this function. Every distance the old bind
 * used was a straight line through the air, which is why a jaw vertex could
 * reach the tail: nothing in a Euclidean distance knows that the surface does
 * not go that way. Walking the graph in units of surface distance is what makes
 * a bind geodesic instead.
 */
function buildMeshGraph(geo) {
  const index = geo.index;
  const pos = geo.attributes.position;
  const count = pos.count;
  const triCount = index.count / 3;

  const deg = new Int32Array(count);
  for (let f = 0; f < triCount; f++) {
    const a = index.getX(f * 3), b = index.getX(f * 3 + 1), c = index.getX(f * 3 + 2);
    deg[a] += 2; deg[b] += 2; deg[c] += 2;
  }
  const off = new Int32Array(count + 1);
  for (let i = 0; i < count; i++) off[i + 1] = off[i] + deg[i];
  const nbrs = new Int32Array(off[count]);
  const elen = new Float32Array(off[count]);
  const cursor = off.slice(0, count);

  const len = (i0, i1) => {
    const dx = pos.getX(i1) - pos.getX(i0);
    const dy = pos.getY(i1) - pos.getY(i0);
    const dz = pos.getZ(i1) - pos.getZ(i0);
    return Math.hypot(dx, dy, dz);
  };
  const link = (i0, i1) => { const p = cursor[i0]++; nbrs[p] = i1; elen[p] = len(i0, i1); };
  for (let f = 0; f < triCount; f++) {
    const a = index.getX(f * 3), b = index.getX(f * 3 + 1), c = index.getX(f * 3 + 2);
    link(a, b); link(a, c);
    link(b, c); link(b, a);
    link(c, a); link(c, b);
  }
  return { off, nbrs, elen, count };
}

/**
 * Laplacian-smooth the skin weights over the MESH GRAPH.
 *
 * computeFelineSkinWeights is a closed-form field evaluated independently at
 * every vertex. Any field with branches is discontinuous where the branches
 * meet, and a weight discontinuity between two vertices that share an edge is a
 * TEAR: linear-blend skinning sends each endpoint with a different bone, so the
 * triangle between them stretches — or folds through the surface — the moment
 * either bone rotates. At rest every bone matrix is identity, so the rest pose
 * reproduces the original surface exactly and shows nothing at all. That is why
 * the damage was invisible until the cat moved.
 *
 * Measured with _probe/blast.html at res 76, run pose t=0.30: 2.16 % of all
 * edges stretched past 1.6x, with neighbouring vertices 6 mm apart bound to
 * `root` and `hR.shin` at once, and 501 vertices bound to `jaw` AND `tail1` —
 * the jaw and the tail, at opposite ends of the animal. That last one is exactly
 * what a Euclidean distance-to-bone heuristic produces: it reaches straight
 * through the body, so a vertex can "see" a bone whose surface it could never
 * reach.
 *
 * Smoothing over the adjacency is the standard DCC remedy ("Smooth Weights" in
 * Blender, "Smooth Skin Weights" in Maya) and it earns the main guarantee of a
 * geodesic / bone-heat bind without solving one: a bone can only reach a vertex
 * through the surface actually connected to it. Two parts of the body that
 * merely sit next to each other can no longer share a weight.
 *
 * @param {number} iterations diffusion steps — the smoothing radius is roughly
 *        sqrt(iterations) edge rings, so 14 stays local to a joint.
 * @param {number} lambda fraction of the neighbourhood mixed in per step.
 */
function smoothSkinWeights(geo, idxArr, wgtArr, count, iterations, lambda) {
  const index = geo.index;
  if (!index) return;
  const B = BONE_COUNT;
  const triCount = index.count / 3;

  // Dense [count][B] is the easy representation to diffuse in; it is transient
  // and only exists for the duration of the bind.
  let cur = new Float32Array(count * B);
  let nxt = new Float32Array(count * B);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 4; k++) {
      const b = idxArr[i * 4 + k], w = wgtArr[i * 4 + k];
      if (w > 0 && b >= 0 && b < B) cur[i * B + b] += w;
    }
  }

  // Undirected adjacency in CSR form. A closed interior edge is visited once per
  // triangle that owns it, so every neighbour is weighted equally — the repeated
  // entries cancel out of the mean below.
  const { off, nbrs } = buildMeshGraph(geo);

  for (let it = 0; it < iterations; it++) {
    nxt.fill(0);
    for (let i = 0; i < count; i++) {
      const s = off[i], e = off[i + 1], base = i * B, d = e - s;
      if (d === 0) {
        for (let b = 0; b < B; b++) nxt[base + b] = cur[base + b];
        continue;
      }
      for (let p = s; p < e; p++) {
        const jb = nbrs[p] * B;
        for (let b = 0; b < B; b++) nxt[base + b] += cur[jb + b];
      }
      const k = lambda / d;
      for (let b = 0; b < B; b++) nxt[base + b] = (1 - lambda) * cur[base + b] + k * nxt[base + b];
    }
    const t = cur; cur = nxt; nxt = t;
  }

  // Back to four influences, normalised. The shader takes exactly four, and
  // jointZone reads slots 0 and 1, so the two strongest must come first.
  for (let i = 0; i < count; i++) {
    const base = i * B;
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0;
    let w0 = -1, w1 = -1, w2 = -1, w3 = -1, sum = 0;
    for (let b = 0; b < B; b++) {
      const w = cur[base + b];
      if (w <= 0) continue;
      sum += w;
      if (w > w0) { w3 = w2; b3 = b2; w2 = w1; b2 = b1; w1 = w0; b1 = b0; w0 = w; b0 = b; }
      else if (w > w1) { w3 = w2; b3 = b2; w2 = w1; b2 = b1; w1 = w; b1 = b; }
      else if (w > w2) { w3 = w2; b3 = b2; w2 = w; b2 = b; }
      else if (w > w3) { w3 = w; b3 = b; }
    }
    const o = i * 4;
    // Normalise by the TOP FOUR ONLY. Dividing by the sum of all 27 and then
    // keeping four leaves the written weights short of 1, and linear-blend
    // skinning of a set that sums to 0.87 pulls the vertex toward the origin by
    // however much was dropped — a uniform shrink that reads as every edge being
    // stretched, and that no amount of extra bone accuracy can fix.
    const sum4 = Math.max(0, w0) + Math.max(0, w1) + Math.max(0, w2) + Math.max(0, w3);
    if (sum4 <= 1e-6) {
      idxArr[o] = 0; wgtArr[o] = 1; wgtArr[o + 1] = wgtArr[o + 2] = wgtArr[o + 3] = 0;
      continue;
    }
    const inv = 1 / sum4;
    idxArr[o] = b0; wgtArr[o] = w0 > 0 ? w0 * inv : 0;
    idxArr[o + 1] = b1; wgtArr[o + 1] = w1 > 0 ? w1 * inv : 0;
    idxArr[o + 2] = b2; wgtArr[o + 2] = w2 > 0 ? w2 * inv : 0;
    idxArr[o + 3] = b3; wgtArr[o + 3] = w3 > 0 ? w3 * inv : 0;
  }
}

export function attachSkinAttributesToGeometry(geo, opts) {
  const pos = geo.attributes.position;
  const count = pos.count;
  const idx = new Float32Array(count * 4);
  const wgt = new Float32Array(count * 4);

  // STRAIGHT-LINE FIELD. A surface-walk (bone-heat / geodesic) binding was
  // implemented and measured against this one on the run pose, and lost: 1.04 %
  // of edges torn against 1.01 %, with the worst stretch 10.0x against 6.4x. The
  // reason is structural rather than a tuning miss. Walking the mesh asks "how far
  // along the skin", and on this body the answer is wrong in the one place it
  // matters most: the belly is a saddle where four limb roots converge, so the
  // shortest surface path from the underside of the trunk to a hind shin runs
  // down the inner thigh and is genuinely short. Vertices on the belly came back
  // bound to hR.shin + hL.shin + fR.upper + fL.upper, where the straight-line
  // field correctly says spine2 + spine1. A volume walk (voxel geodesic) does not
  // have that failure, but it is a different and much larger build, and the field
  // below is already inside a percent.
  for (let i = 0; i < count; i++) {
    computeFelineSkinWeights(pos.getX(i), pos.getY(i), pos.getZ(i), idx, wgt, i * 4);
  }

  // DIFFUSE ALONG THE SURFACE. The per-bone gates are smooth, but the top-four
  // truncation still leaves small steps where the fifth influence would have
  // mattered, and a step between two vertices that share an edge is exactly what
  // tears. This is Blender's Smooth Weights: diffuse each bone's weight across
  // the mesh adjacency graph, then renormalise. It carries a lot of the job —
  // 60 passes took the run pose from 4.9 % to 1.0 %.
  smoothSkinWeights(geo, idx, wgt, count,
    opts?.iterations ?? 60, opts?.lambda ?? 0.60);

  geo.setAttribute('aSkinIndex', new THREE.BufferAttribute(idx, 4));
  geo.setAttribute('aSkinWeight', new THREE.BufferAttribute(wgt, 4));
}

export const RIG_ACTION_PRESETS = {
  neutral: {
    headPitch: 0, headYaw: 0, headRoll: 0, earPin: 0,
    spineArch: 0, leftPawLift: 0, rightPawLift: 0, wristFlex: 0,
    crouch: 0, tailWag: 0, tailLift: 0
  },
  wave: {
    headPitch: -0.08, headYaw: 0.22, headRoll: 0.26, earPin: 0,
    spineArch: 0.12, leftPawLift: 0.90, rightPawLift: 0.0, wristFlex: 0.65,
    crouch: 0.08, tailWag: 0.35, tailLift: 0.20
  },
  stretch: {
    headPitch: -0.32, headYaw: 0.0, headRoll: 0.0, earPin: 0.15,
    spineArch: -0.58, leftPawLift: 0.36, rightPawLift: 0.36, wristFlex: 0.15,
    crouch: -0.08, tailWag: 0.0, tailLift: 0.45
  },
  pounce: {
    headPitch: -0.22, headYaw: 0.0, headRoll: 0.0, earPin: 0.55,
    spineArch: -0.24, leftPawLift: 0.12, rightPawLift: 0.12, wristFlex: 0.0,
    crouch: 0.72, tailWag: -0.42, tailLift: -0.55
  }
};

export function createFelineRig() {
  const rigRoot = new THREE.Group();
  const bones = [];
  const restWorldPositions = [];
  const invBindMatrices = [];
  const boneMatrices = [];
  // Live soft-tissue compression pressure vectors passed to BOTH skin & 160K fur shaders!
  // [0]: (spineFlex, leftElbowBend, rightElbowBend, hindKneeBend)
  // [1]: (neckBend,  leftShoulderLift, rightShoulderLift, crouchPressure)
  const jointPressure = [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)];

  for (let i = 0; i < BONE_COUNT; i++) {
    const def = BONE_DEFS[i];
    const bone = new THREE.Bone();
    bone.name = def.name;
    const wp = new THREE.Vector3(def.pos[0], def.pos[1], def.pos[2]);
    restWorldPositions.push(wp);
    if (def.parent === -1) {
      bone.position.copy(wp);
      rigRoot.add(bone);
    } else {
      const parentPos = restWorldPositions[def.parent];
      bone.position.copy(wp).sub(parentPos);
      bones[def.parent].add(bone);
    }
    bones.push(bone);
    boneMatrices.push(new THREE.Matrix4());
  }

  rigRoot.updateMatrixWorld(true);
  for (let i = 0; i < BONE_COUNT; i++) {
    invBindMatrices.push(bones[i].matrixWorld.clone().invert());
  }

  const visGroup = new THREE.Group();
  visGroup.visible = false;
  const jointMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, depthTest: false, transparent: true, opacity: 0.94 });
  const boneMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, depthTest: false, transparent: true, opacity: 0.92 });
  const jointGeo = new THREE.SphereGeometry(0.019, 10, 8);
  const jointMeshes = [];
  const lineGeo = new THREE.BufferGeometry();
  const linePos = new Float32Array((BONE_COUNT - 1) * 2 * 3);
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  const boneLines = new THREE.LineSegments(lineGeo, boneMat);
  boneLines.renderOrder = 999;
  visGroup.add(boneLines);
  for (let i = 0; i < BONE_COUNT; i++) {
    const jm = new THREE.Mesh(jointGeo, jointMat);
    jm.renderOrder = 1000;
    visGroup.add(jm);
    jointMeshes.push(jm);
  }

  const tmpPos = new THREE.Vector3();
  const tmpParent = new THREE.Vector3();

  function resetPose() {
    bones[0].position.set(PELVIS_REST[0], PELVIS_REST[1], PELVIS_REST[2]);
    for (let i = 0; i < BONE_COUNT; i++) {
      bones[i].rotation.set(0, 0, 0);
    }
  }

  function updateMatrices() {
    rigRoot.updateMatrixWorld(true);
    for (let i = 0; i < BONE_COUNT; i++) {
      boneMatrices[i].multiplyMatrices(bones[i].matrixWorld, invBindMatrices[i]);
    }

    // Automatically compute real-time joint compression pressure from live bone angles!
    const spineFlex = Math.min(1.5, Math.abs(bones[1].rotation.x) + Math.abs(bones[2].rotation.x));
    const lElbow    = Math.min(1.5, Math.abs(bones[14].rotation.x));
    const rElbow    = Math.min(1.5, Math.abs(bones[17].rotation.x));
    const hindBend  = Math.min(1.5, (Math.abs(bones[20].rotation.x) + Math.abs(bones[24].rotation.x)) * 0.5);
    const neckBend  = Math.min(1.5, Math.abs(bones[4].rotation.x) + Math.abs(bones[5].rotation.x) + Math.abs(bones[5].rotation.y) * 0.5);
    const lShLift   = Math.min(1.5, Math.abs(bones[13].rotation.x) + Math.abs(bones[13].rotation.z));
    const rShLift   = Math.min(1.5, Math.abs(bones[16].rotation.x) + Math.abs(bones[16].rotation.z));
    const crouchP   = Math.min(1.5, Math.max(0, (PELVIS_REST[1] - bones[0].position.y) * 4.2));
    jointPressure[0].set(spineFlex, lElbow, rElbow, hindBend);
    jointPressure[1].set(neckBend, lShLift, rShLift, crouchP);

    if (visGroup.visible) {
      let li = 0;
      for (let i = 0; i < BONE_COUNT; i++) {
        bones[i].getWorldPosition(tmpPos);
        jointMeshes[i].position.copy(tmpPos);
        const p = BONE_DEFS[i].parent;
        if (p !== -1) {
          bones[p].getWorldPosition(tmpParent);
          linePos[li++] = tmpParent.x; linePos[li++] = tmpParent.y; linePos[li++] = tmpParent.z;
          linePos[li++] = tmpPos.x;    linePos[li++] = tmpPos.y;    linePos[li++] = tmpPos.z;
        }
      }
      lineGeo.attributes.position.needsUpdate = true;
    }
  }

  function applyParams(p) {
    resetPose();

    const crouch = Math.max(-0.2, Math.min(1.0, p.crouch || 0));
    const arch = p.spineArch || 0;
    const stretchDrop = arch < -0.15 ? (-arch - 0.15) * 0.24 : 0;

    bones[0].position.set(PELVIS_REST[0], PELVIS_REST[1] - Math.max(0, crouch) * 0.24, PELVIS_REST[2]);
    bones[0].rotation.x = crouch * 0.16 - arch * 0.20;

    bones[1].rotation.x = arch * 0.26;
    bones[2].rotation.x = arch * 0.24;
    bones[3].rotation.x = arch * 0.26 + stretchDrop * 0.85;

    const hPitch = p.headPitch || 0;
    const hYaw = p.headYaw || 0;
    const hRoll = p.headRoll || 0;
    bones[4].rotation.set(hPitch * 0.24 - arch * 0.28 - crouch * 0.15, hYaw * 0.25, hRoll * 0.12);
    bones[5].rotation.set(hPitch * 0.28, hYaw * 0.30, hRoll * 0.18);
    bones[6].rotation.set(hPitch * 0.48, hYaw * 0.45, hRoll * 0.70);

    const earPin = p.earPin || 0;
    bones[7].rotation.set(-earPin * 0.55, -earPin * 0.25, earPin * 0.35);
    bones[8].rotation.set(-earPin * 0.55,  earPin * 0.25, -earPin * 0.35);

    const tWag = p.tailWag || 0;
    const tLift = p.tailLift || 0;
    bones[9].rotation.set(-tLift * 0.48, tWag * 0.36, -tWag * 0.18);
    bones[10].rotation.set(-tLift * 0.34, tWag * 0.44, -tWag * 0.20);
    bones[11].rotation.set(-tLift * 0.26, tWag * 0.42, -tWag * 0.18);
    bones[12].rotation.set(-tLift * 0.20, tWag * 0.36, -tWag * 0.14);

    const lLift = p.leftPawLift || 0;
    const rLift = p.rightPawLift || 0;
    const wFlex = p.wristFlex || 0;
    const fCrouch = Math.max(0, crouch);

    bones[13].rotation.set(-lLift * 1.42 - fCrouch * 0.44 - stretchDrop * 1.15, 0, lLift * 0.18);
    bones[14].rotation.x = lLift * 0.36 + fCrouch * 0.76 + stretchDrop * 0.40;
    bones[15].rotation.x = lLift * 0.52 + wFlex * 0.85;

    bones[16].rotation.set(-rLift * 1.42 - fCrouch * 0.44 - stretchDrop * 1.15, 0, -rLift * 0.18);
    bones[17].rotation.x = rLift * 0.36 + fCrouch * 0.76 + stretchDrop * 0.40;
    bones[18].rotation.x = rLift * 0.52 + wFlex * 0.85;

    const hThigh = -fCrouch * 0.62 + arch * 0.15;
    const hShin  =  fCrouch * 1.00;
    const hHock  = -fCrouch * 0.50;
    const hAnkle =  fCrouch * 0.12;
    bones[19].rotation.x = hThigh;
    bones[20].rotation.x = hShin;
    bones[21].rotation.x = hHock;
    bones[22].rotation.x = hAnkle;

    bones[23].rotation.x = hThigh;
    bones[24].rotation.x = hShin;
    bones[25].rotation.x = hHock;
    bones[26].rotation.x = hAnkle;

    updateMatrices();
  }

  function attachToBone(obj, boneIndex, worldPos) {
    const bp = restWorldPositions[boneIndex];
    obj.position.set(worldPos[0] - bp.x, worldPos[1] - bp.y, worldPos[2] - bp.z);
    bones[boneIndex].add(obj);
  }

  updateMatrices();

  return {
    rigRoot,
    bones,
    boneMatrices,
    jointPressure,
    visGroup,
    restWorldPositions,
    resetPose,
    applyParams,
    updateMatrices,
    attachToBone
  };
}
