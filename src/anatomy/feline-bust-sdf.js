/**
 * anatomy/feline-bust-sdf.js
 * V2.1 Refined Adult Domestic Feline Anatomy:
 * - Balanced adult head-to-body ratio (headScale = 0.88 in standing, synchronized across organs/fur/ears)
 * - Tall, proud, level front & hind limbs (graceful feline S-curve hind leg, zero frog-crouch ugliness!)
 * - Silky 6-segment Bezier tapered plush tail (zero kinks, zero raccoon rings!)
 */
import { SDF } from '../core/sdf-math.js';
import { getSpineLut, loftDistance } from '../core/loft.js';
import { STANDING, evalTailBezier as evalSpecTail } from './feline-spec.js';

/** Clamp to [0,1]. Module scope: getFelineGroomInfo runs once per fur strand. */
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Smooth membership test: 1 well inside [lo, hi], 0 outside, ramped over `w`
 * on each side. Pass a huge `hi` (or tiny `lo`) for a one-sided bound.
 *
 * Every groom region boundary MUST be built from this rather than from a bare
 * comparison. Groom is evaluated per strand at a point, so a boolean region
 * translates into a line of strands whose length and comb differ sharply across
 * it; seen at a grazing angle that line is a visible seam, and because the
 * strands are skinned it slides over the surface as the cat moves. Ramping the
 * membership makes the two regions fade into one another instead.
 */
const band = (v, lo, hi, w) => clamp01(Math.min((v - lo) / w, (hi - v) / w));

export const FELINE_POSES = {
  standing: {
    name: 'standing',
    modeInt: 1,
    headScale: STANDING.headScale,
    head: { x: STANDING.head.x, y: STANDING.head.y, z: STANDING.head.z },
    bounds: { min: [...STANDING.bounds.min], max: [...STANDING.bounds.max] },
    headFocus: {
      x: 0.0, y: STANDING.head.y + 0.02, z: STANDING.head.z + 0.07,
      headY: STANDING.head.y, headZ: STANDING.head.z, headScale: STANDING.headScale,
      rx: STANDING.headFocus.rx, ry: STANDING.headFocus.ry, rz: STANDING.headFocus.rz,
      sx: STANDING.headFocus.sx, sy: STANDING.headFocus.sy, sz: STANDING.headFocus.sz
    },
    paws: {
      front: { x: STANDING.frontLeg.paw.x, z: STANDING.frontLeg.paw.z + 0.004, yaw: 0.04 },
      hind:  { x: STANDING.hindLeg.paw.x,  z: STANDING.hindLeg.paw.z  + 0.006, yaw: 0.05 }
    },
    // Retargeted to the rescaled animal. These were still aimed at the old
    // 1.18-high head and a 1.8x-larger body, so the "head" preset framed empty
    // air above it — which is why the face kept being judged from a bad angle.
    camera: {
      full:    { yaw: -0.92, pitch: 0.07, dist: 2.20, targetY: 0.46, targetZ: 0.00 },
      profile: { yaw: -1.55, pitch: 0.03, dist: 2.14, targetY: 0.46, targetZ: 0.00 },
      head:    { yaw: 0.20,  pitch: 0.02, dist: 0.72, targetY: 0.678, targetZ: 0.606 }
    }
  },
  seated: {
    name: 'seated',
    modeInt: 0,
    headScale: 0.94,
    head: { x: 0.0, y: 1.48, z: 0.34 },
    bounds: { min: [-0.82, -0.05, -0.72], max: [0.82, 2.15, 0.96] },
    headFocus: { x: 0.0, y: 1.50, z: 0.44, headY: 1.48, headZ: 0.34, headScale: 0.94, rx: 0.42, ry: 0.44, rz: 0.42, sx: 1.15, sy: 1.45, sz: 1.25 },
    paws: {
      front: { x: 0.128, z: 0.412, yaw: 0.06 },
      hind:  { x: 0.228, z: 0.195, yaw: 0.09 }
    },
    camera: {
      full:    { yaw: -0.72, pitch: 0.12, dist: 3.10, targetY: 0.88, targetZ: 0.08 },
      profile: { yaw: -1.52, pitch: 0.06, dist: 3.05, targetY: 0.85, targetZ: 0.05 },
      head:    { yaw: 0.24,  pitch: 0.06, dist: 1.92, targetY: 1.48, targetZ: 0.34 }
    }
  }
};

export const HEAD_OFFSET = { x: STANDING.head.x, y: STANDING.head.y, z: STANDING.head.z };
let ACTIVE_POSE = FELINE_POSES.standing;

export function getActiveFelinePose() {
  return ACTIVE_POSE;
}

export function setFelinePose(poseName = 'standing') {
  ACTIVE_POSE = FELINE_POSES[poseName] || FELINE_POSES.standing;
  HEAD_OFFSET.x = ACTIVE_POSE.head.x;
  HEAD_OFFSET.y = ACTIVE_POSE.head.y;
  HEAD_OFFSET.z = ACTIVE_POSE.head.z;
  return ACTIVE_POSE;
}

// Tail geometry now lives in anatomy/feline-spec.js (single source of truth).

/**
 * Every primitive of the standing body, evaluated once. The sculpt (evalFelineBustSDF)
 * and the skin binder (rig/feline-rig.js) both consume this, so skin weights always
 * follow the exact sculpted anatomy.  `out` is filled in place and returned.
 */
export const TAIL_SEGMENTS = 12;
const SPINE_LUT = getSpineLut(STANDING.spine, 320, STANDING.spineEndCap);

export function evalStandingBodyParts(x, y, z, out = {}) {
  const ax = Math.abs(x);
  const S = STANDING, N = S.neck, F = S.frontLeg, H = S.hindLeg;

  // Torso is ONE swept ellipse. Every legacy landmark key aliases the same
  // field so downstream region-gating keeps working.
  const dTorso = loftDistance(x, y, z, SPINE_LUT);
  out.torso = dTorso;
  out.chest = dTorso;
  out.back = dTorso;
  out.waist = dTorso;
  out.belly = dTorso;
  out.rump = dTorso;
  out.glute = dTorso;

  out.neck = SDF.roundCone(x, y, z, N.base.x, N.base.y, N.base.z, N.top.x, N.top.y, N.top.z, N.rBase, N.rTop);
  // Shoulder blade: a shallow capsule, blended in gently, so the withers read
  // as anatomy instead of a smooth tube. Kept fully UNDER the back line and
  // INSIDE the ribcage half-width — the blade is what widened the front view.
  out.scapula = SDF.capsule(ax, y, z, 0.094, 0.660, 0.198, 0.108, 0.586, 0.262, 0.046);

  // Pectoral mass: the front of the chest between and behind the forelegs. The
  // loft's front dome gives the broad shape; this gives the sternum its drop.
  const PC = S.pectoral;
  out.pectoral = SDF.ellipsoid(ax, y, z, PC.x, PC.y, PC.z, PC.rx, PC.ry, PC.rz);

  out.upperArm = SDF.roundCone(ax, y, z, F.shoulder.x, F.shoulder.y, F.shoulder.z, F.elbow.x, F.elbow.y, F.elbow.z, F.rShoulder, F.rElbow);
  const TR = F.triceps;
  out.triceps = SDF.ellipsoid(ax, y, z, TR.x, TR.y, TR.z, TR.rx, TR.ry, TR.rz);
  out.foreArm = SDF.roundCone(ax, y, z, F.elbow.x, F.elbow.y, F.elbow.z, F.wrist.x, F.wrist.y, F.wrist.z, F.rElbow, F.rWrist);
  const CA = F.carpus;
  out.carpus = SDF.ellipsoid(ax, y, z, CA.x, CA.y, CA.z, CA.rx, CA.ry, CA.rz);
  out.frontPaw = SDF.ellipsoid(ax, y, z, F.paw.x, F.paw.y, F.paw.z, F.rPawX, F.rPawY, F.rPawZ);

  out.thigh = SDF.roundCone(ax, y, z, H.hip.x, H.hip.y, H.hip.z, H.knee.x, H.knee.y, H.knee.z, H.rHip, H.rKnee);
  // Hamstring mass, tucked behind the thigh so the flank has a real hip.
  // Reaching 40 mm lower than it did: with the tibia now steep, the thigh has to
  // cover more of the leg or the bare shin reads as a long thin stick under a ball.
  out.ham = SDF.ellipsoid(ax, y, z, 0.116, H.hip.y - 0.128, H.hip.z - 0.048, 0.090, 0.142, 0.110);
  // Buttock: the round mass above and behind the hamstring. Without it the rear
  // is the loft's dome alone, which reads as a balloon.
  const BT = S.buttock;
  out.buttock = SDF.ellipsoid(ax, y, z, BT.x, BT.y, BT.z, BT.rx, BT.ry, BT.rz);
  out.shin = SDF.roundCone(ax, y, z, H.knee.x, H.knee.y, H.knee.z, H.hock.x, H.hock.y, H.hock.z, H.rKnee, H.rHock);
  out.hockHeel = SDF.ellipsoid(ax, y, z, H.hock.x, H.hock.y - 0.008, H.hock.z - 0.012, 0.032, 0.034, 0.038);
  out.meta = SDF.roundCone(ax, y, z, H.hock.x, H.hock.y, H.hock.z, H.ankle.x, H.ankle.y, H.ankle.z, H.rHock, H.rAnkle);
  out.hindPaw = SDF.ellipsoid(ax, y, z, H.paw.x, H.paw.y, H.paw.z, H.rPawX, H.rPawY, H.rPawZ);

  // Tail: tangent-matched round cones along the spec bezier, continuous radii.
  // Consecutive cones are soft-blended, not hard-min'd: every roundCone carries
  // an end sphere, and on the outside of a bend those spheres poke through the
  // union as a lump. That is what made the tail read as a kinked pipe cleaner.
  const tail = out.tail || (out.tail = new Float64Array(TAIL_SEGMENTS));
  let prev = evalSpecTail(0);
  for (let i = 1; i <= TAIL_SEGMENTS; i++) {
    const t0 = (i - 1) / TAIL_SEGMENTS, t1 = i / TAIL_SEGMENTS;
    const cur = evalSpecTail(t1);
    const r0 = S.tail.rBase + (S.tail.rTip - S.tail.rBase) * t0;
    const r1 = S.tail.rBase + (S.tail.rTip - S.tail.rBase) * t1;
    tail[i - 1] = SDF.roundCone(x, y, z, prev[0], prev[1], prev[2], cur[0], cur[1], cur[2], r0, r1);
    prev = cur;
  }
  return out;
}

/** Head (cranium, face, ears) distance in world units for the ACTIVE pose. */
export function evalFelineHeadSDF(x, y, z) {
  const hs = ACTIVE_POSE.headScale || 1.0;
  const invS = 1.0 / hs;
  const hx = (x - HEAD_OFFSET.x) * invS;
  const hax = Math.abs(hx);
  const hy = (y - HEAD_OFFSET.y) * invS;
  const hz = (z - HEAD_OFFSET.z) * invS;
  return evalHeadLocal(hx, hax, hy, hz) * hs;
}

const _parts = {};
export function evalFelineBustSDF(x, y, z) {
  const ax = Math.abs(x);
  const dHead = evalFelineHeadSDF(x, y, z);
  let dBody;
  if (ACTIVE_POSE.name === 'standing') {
    const P = evalStandingBodyParts(x, y, z, _parts);
    // Blend radii stay small: smin inflates the surface by k/4 at each seam, so
    // on a 0.17-radius torso anything above ~0.03 reads as a bulge.
    dBody = SDF.smin(P.torso, P.neck, 0.045);
    dBody = SDF.smin(dBody, P.scapula, 0.030);
    dBody = SDF.smin(dBody, P.pectoral, 0.052);

    // Front limb: triceps -> upper arm -> forearm -> carpus -> paw. The carpus
    // makes the forearm NECK IN and then swell over the paw; without it the whole
    // leg is one straight cone from the chest to the ground.
    let dFrontLeg = SDF.smin(P.upperArm, P.triceps, 0.030);
    dFrontLeg = SDF.smin(dFrontLeg, P.foreArm, 0.026);
    // The joint blends are now narrower than the limb itself. At 0.018 against a
    // 0.030-radius wrist the carpus blend was wider than the bone it joined, so
    // the wrist could not neck in at all.
    dFrontLeg = SDF.smin(dFrontLeg, P.carpus, 0.012);
    dFrontLeg = SDF.smin(dFrontLeg, P.frontPaw, 0.012);
    // 0.036, not 0.048: smin inflates by k/4 (0.012 here), and on top of a
    // 0.066-radius shoulder that alone was adding 18 % to the front-view width.
    dBody = SDF.smin(dBody, P.upperArm, 0.036);
    dBody = SDF.smin(dBody, P.triceps, 0.044);
    dBody = Math.min(dBody, dFrontLeg);

    const thighMass = SDF.smin(SDF.smin(P.thigh, P.ham, 0.042), P.buttock, 0.040);
    let dHindLeg = SDF.smin(thighMass, P.shin, 0.026);
    dHindLeg = SDF.smin(dHindLeg, P.hockHeel, 0.012);
    dHindLeg = SDF.smin(dHindLeg, P.meta, 0.014);
    dHindLeg = SDF.smin(dHindLeg, P.hindPaw, 0.012);
    // 0.054, not 0.044: at the tight radius the flank fold printed as a hard
    // crease running down the outside of the thigh.
    dBody = SDF.smin(dBody, thighMass, 0.054);
    dBody = Math.min(dBody, dHindLeg);

    let dTail = P.tail[0];
    for (let i = 1; i < TAIL_SEGMENTS; i++) dTail = SDF.smin(dTail, P.tail[i], 0.028);
    // k 0.032, not 0.050. smin inflates by k/4, and k/4 = 0.0125 on a 0.062-radius
    // tail is a 20 % radial bulge right at the root — the sphere that sat on the
    // rump. The tail now also starts INSIDE the croup, so it leaves the body as a
    // continuous taper instead of being glued onto the rear face.
    dBody = SDF.smin(dBody, dTail, 0.032);
  } else {
    dBody = evalSeatedBody(x, y, z, ax);
  }
  let d = SDF.smin(dHead, dBody, 0.055);
  // FLOOR CLAMP. A soft max rounds the paw-to-ground junction inward by k/4, so
  // at k = 0.025 the pad's underside stops ~6 mm above y = 0. Kept at 0.025 on
  // purpose: the sit and lie pelvis offsets in rig/feline-motion.js were tuned
  // against exactly this number, and tightening it here would trade a 6 mm
  // standing gap for a body that sinks through the floor in both seated poses.
  // If this ever needs to go tighter, retune P.pelvis for sit and lie with it.
  d = SDF.smax(d, -y, 0.025);
  return d;
}

/**
 * Head-local sculpt, in head units (multiplied by headScale by the caller).
 *
 * This is the ORIGINAL V2.1 face recipe, restored. I re-derived the face from
 * skull measurements earlier and made it worse: the mouth lost all its volume,
 * the eyes were buried under brow fur, the ears went narrow and rabbit-like, and
 * the head became a tall oval. The original is rounder, wider, has fat whisker
 * pads and a real mouth line. Ported verbatim, including the coordinate set the
 * eye/whisker/mouth groom zones were written against — do not "improve" these
 * numbers without re-rendering a head close-up next to cmp-orig.png.
 */
function evalHeadLocal(hx, hax, hy, hz) {
  // ── 1. CRANIUM + FULL MID-FACE ────────────────────────────────────────
  let d = SDF.ellipsoid(hx, hy, hz, 0.0, 0.04, -0.03, 0.32, 0.275, 0.335);
  const midFace = SDF.ellipsoid(hax, hy, hz, 0.132, -0.074, 0.205, 0.132, 0.088, 0.132);
  d = SDF.smin(d, midFace, 0.095);
  const cheek = SDF.ellipsoid(hax, hy, hz, 0.195, -0.058, 0.105, 0.150, 0.135, 0.165);
  d = SDF.smin(d, cheek, 0.110);
  const brow = SDF.capsule(hax, hy, hz, 0.064, 0.108, 0.275, 0.178, 0.120, 0.205, 0.052);
  d = SDF.smin(d, brow, 0.068);
  const bridge = SDF.roundCone(hx, hy, hz, 0.0, 0.082, 0.242, 0.0, -0.026, 0.376, 0.064, 0.046);
  d = SDF.smin(d, bridge, 0.062);

  // ── 2. MUZZLE, WHISKER PADS, TEARDROP CHIN + THROAT ───────────────────
  const wPad = SDF.ellipsoid(hax, hy, hz, 0.060, -0.082, 0.332, 0.065, 0.046, 0.064);
  d = SDF.smin(d, wPad, 0.046);
  // Throat: a narrow tube down the front of the neck. It used to end at r 0.165 —
  // 0.086 in world units at headScale 0.52 — which is a cone hanging under the
  // jaw that the white-muzzle mask then painted. That was the "beard". A jaw
  // needs a chin, then a THIN throat; the neck mass belongs to the neck.
  const chin = SDF.ellipsoid(hx, hy, hz, 0.0, -0.134, 0.300, 0.062, 0.044, 0.066);
  const throat = SDF.roundCone(hx, hy, hz, 0.0, -0.134, 0.275, 0.0, -0.150, 0.060, 0.066, 0.096);
  d = SDF.smin(d, SDF.smin(chin, throat, 0.058), 0.056);
  // Jaw line: a shallow groove under the mandible. Without it the chin, the jaw
  // and the throat are one continuous mass and the lower face has no edge to
  // read as a jaw — which is what made the chin look like a beard.
  const jawLine = SDF.capsule(hx, hy, hz, 0.0, -0.164, 0.296, 0.0, -0.158, 0.128, 0.013);
  d = SDF.ssub(d, jawLine, 0.014);

  const phil = SDF.capsule(hx, hy, hz, 0.0, -0.050, 0.396, 0.0, -0.088, 0.386, 0.004);
  d = SDF.ssub(d, phil, 0.008);

  // ── 3. TILTED ALMOND ORBITAL SOCKETS ──────────────────────────────────
  const ox = hax - 0.124;
  const oy = hy - 0.034;
  const almondY = oy - ox * 0.21;
  const cornerPinch = Math.max(0.55, 1.0 - Math.abs(ox) * 4.5);
  const orbitCut = SDF.ellipsoid(ox, almondY / cornerPinch, hz - 0.266, 0.0, 0.0, 0.0, 0.068, 0.048, 0.064);
  d = SDF.ssub(d, orbitCut, 0.018);

  // ── 4. EARS ───────────────────────────────────────────────────────────
  const earT = Math.max(0, Math.min(1, (hy - 0.18) / 0.30));
  const earX = hax - earT * earT * 0.028;
  const earZ = hz + earT * 0.022;
  // EAR TIP. The cone ended in a 0.022-radius ball — 10 mm in world units, and
  // the ear sits far enough from the head focus that a voxel up there is ~8 mm.
  // Measured on the x=0.115 slice, the silhouette held a constant 35-40 mm width
  // from y 0.87 all the way to 0.94 and then stopped dead: the tip was never
  // resolved, so Surface Nets capped it flat. 0.040 at the same apex height gives
  // a dome about three voxels across, which rounds instead of clipping.
  const earMain = SDF.roundCone(earX, hy, earZ, 0.175, 0.195, -0.02, 0.258, 0.454, 0.018, 0.132, 0.040);
  const earOuter = SDF.roundCone(earX, hy, earZ, 0.238, 0.205, -0.038, 0.272, 0.381, 0.004, 0.076, 0.036);
  let earShell = SDF.smin(earMain, earOuter, 0.048);
  const earBack = SDF.ellipsoid(earX, hy, earZ, 0.235, 0.345, -0.155, 0.20, 0.22, 0.11);
  earShell = SDF.ssub(earShell, earBack, 0.032);
  const earConcha = SDF.roundCone(earX, hy, earZ, 0.188, 0.232, 0.084, 0.250, 0.421, 0.076, 0.090, 0.026);
  earShell = SDF.ssub(earShell, earConcha, 0.024);
  const antiTragus = SDF.capsule(hax, hy, hz, 0.228, 0.215, 0.045, 0.268, 0.285, 0.035, 0.017);
  earShell = SDF.smin(earShell, antiTragus, 0.018);
  const henryCrease = SDF.capsule(hax, hy, hz, 0.312, 0.245, 0.025, 0.318, 0.310, 0.020, 0.011);
  earShell = SDF.ssub(earShell, henryCrease, 0.014);
  d = SDF.smin(d, earShell, 0.064);

  return d;
}

/** Seated pose keeps its own hand-tuned body; the standing pose is spec-driven. */
function evalSeatedBody(x, y, z, ax) {
  let dBody = SDF.roundCone(x, y, z, 0.0, 1.36, 0.22, 0.0, 0.96, 0.20, 0.20, 0.26);
  const chest = SDF.ellipsoid(x, y, z, 0.0, 0.86, 0.16, 0.31, 0.33, 0.31);
  dBody = SDF.smin(dBody, chest, 0.14);
  const shoulder = SDF.ellipsoid(ax, y, z, 0.20, 0.88, 0.14, 0.17, 0.20, 0.18);
  dBody = SDF.smin(dBody, shoulder, 0.11);
  const scapula = SDF.capsule(ax, y, z, 0.16, 1.04, 0.06, 0.21, 0.82, 0.20, 0.088);
  dBody = SDF.smin(dBody, scapula, 0.09);

  const backMid = SDF.roundCone(x, y, z, 0.0, 0.94, 0.04, 0.0, 0.46, -0.22, 0.245, 0.320);
  dBody = SDF.smin(dBody, backMid, 0.15);
  const rump = SDF.ellipsoid(x, y, z, 0.0, 0.27, -0.26, 0.335, 0.285, 0.325);
  dBody = SDF.smin(dBody, rump, 0.14);
  const glute = SDF.ellipsoid(ax, y, z, 0.165, 0.28, -0.265, 0.205, 0.235, 0.235);
  dBody = SDF.smin(dBody, glute, 0.12);

  const thigh = SDF.roundCone(ax, y, z, 0.182, 0.46, -0.28, 0.232, 0.485, 0.125, 0.172, 0.102);
  const tibia = SDF.roundCone(ax, y, z, 0.232, 0.485, 0.125, 0.226, 0.115, -0.345, 0.098, 0.060);
  const hockHeel = SDF.ellipsoid(ax, y, z, 0.226, 0.105, -0.358, 0.056, 0.062, 0.068);
  const metatarsus = SDF.roundCone(ax, y, z, 0.226, 0.084, -0.340, 0.228, 0.066, 0.165, 0.060, 0.055);
  let dLowerHind = SDF.smin(tibia, hockHeel, 0.028);
  dLowerHind = SDF.smin(dLowerHind, metatarsus, 0.032);
  const dHindLeg = SDF.smin(thigh, dLowerHind, 0.046);
  dBody = SDF.smin(dBody, thigh, 0.092);
  dBody = Math.min(dBody, dHindLeg);
  const hindPaw = SDF.ellipsoid(ax, y, z, 0.228, 0.050, 0.180, 0.050, 0.044, 0.056);
  dBody = SDF.smin(dBody, hindPaw, 0.024);

  const upperArm = SDF.roundCone(ax, y, z, 0.185, 0.84, 0.27, 0.148, 0.46, 0.31, 0.112, 0.082);
  const foreArm = SDF.roundCone(ax, y, z, 0.148, 0.46, 0.31, 0.128, 0.095, 0.39, 0.080, 0.058);
  const frontPaw = SDF.ellipsoid(ax, y, z, 0.128, 0.050, 0.405, 0.052, 0.044, 0.056);
  const dLowerFront = SDF.smin(foreArm, frontPaw, 0.030);
  dBody = SDF.smin(dBody, upperArm, 0.055);
  dBody = Math.min(dBody, dLowerFront);

  const t1 = SDF.roundCone(x, y, z, 0.0, 0.15, -0.49, 0.36, 0.10, -0.52, 0.090, 0.082);
  dBody = SDF.smin(dBody, t1, 0.065);
  const t2 = SDF.roundCone(x, y, z, 0.36, 0.10, -0.52, 0.60, 0.09, -0.18, 0.082, 0.075);
  const t3 = SDF.roundCone(x, y, z, 0.60, 0.09, -0.18, 0.58, 0.09, 0.22, 0.075, 0.066);
  const t4 = SDF.roundCone(x, y, z, 0.58, 0.09, 0.22, 0.42, 0.115, 0.56, 0.066, 0.048);
  const dTailOuter = SDF.smin(SDF.smin(t2, t3, 0.06), t4, 0.055);
  dBody = Math.min(dBody, dTailOuter);
  return dBody;
}

export function getFelineGroomInfo(x, y, z, nx, ny, nz) {
  const hs = ACTIVE_POSE.headScale || 1.0;
  const invS = 1.0 / hs;
  const ax = Math.abs(x) * invS;
  const hy = (y - HEAD_OFFSET.y) * invS;
  const hz = (z - HEAD_OFFSET.z) * invS;

  if (y < 0.015 && ny < -0.5) return { density: 0, length: 0, weight: 0, zone: 'base' };

  // Bare skin only inside the rim; a ring of SHORT fur just outside it. With
  // density 0 out to 0.064 the whole orbit was bald, and the pale undercoat mesh
  // showed through as a white ring around each eye — the "glasses".
  const eyeDist = Math.hypot((ax - 0.124) / 1.05, (hy - 0.036) / 0.78, (hz - 0.258) / 1.05);
  if (eyeDist < 0.046) return { density: 0, length: 0, weight: 0, zone: 'eye' };
  if (eyeDist < 0.078) return { density: 1.0, length: 0.005 * (hs / 0.88), weight: 2.2, zone: 'eye_rim' };

  const noseDist = Math.hypot((x * invS) / 0.048, (hy + 0.034) / 0.030, (hz - 0.407) / 0.036);
  if (noseDist < 1.0) return { density: 0, length: 0, weight: 0, zone: 'nose' };

  if (hz > 0.28 && ax < 0.102) {
    const omegaY = -0.114 - 0.010 * Math.sin(Math.min(1, ax / 0.088) * Math.PI);
    const inMouthBand = Math.abs(hy - omegaY) < 0.022;
    const inPhiltrum = ax < 0.016 && hy < -0.042 && hy > -0.125;
    const inLowerLip = ax < 0.046 && hy < -0.106 && hy > -0.140 && hz > 0.31;
    if (inMouthBand || inPhiltrum || inLowerLip) {
      return { density: 0, length: 0, weight: 0, zone: 'mouth' };
    }
  }

  if (hy > -0.24 && hz > -0.38) {
    // Fur LENGTHS below are world units and were tuned when the head was 0.88
    // tall. The head is now 0.62, so the same strand length is 42 % longer
    // relative to the face — long enough to bury the eyes in a furball. Scale
    // the whole face zone by the ratio so the groom stays proportional.
    const fk = hs / 0.88;
    // ── EAR vs SKULL ──────────────────────────────────────────────────
    // The ear is whatever stands OFF the CRANIUM, not whatever sits above a
    // height. `hy > 0.26 && ax > 0.15` also caught the upper flank of the skull:
    // the cranium is 0.32 half-width in local units and still reaches ax 0.19 at
    // hy 0.26, so a strap of skull from ax 0.15 to 0.19 earned short upright fur
    // beside long laid-back fur. That strap is the ring the user sees pumping on
    // the crown. `cranQ` is the normalised radius of the cranium ellipsoid, so
    // offSkull is 0 on every part of the skull and 1 out on the paddle.
    // Verified with _probe/earw.mjs: crown between the ears cranQ 1.00 (mask 0),
    // ear mid-height cranQ 1.27 (mask 1). Re-measure before changing these.
    const cranQ = Math.hypot(ax / 0.32, (hy - 0.04) / 0.275, (hz + 0.03) / 0.335);
    const offSkull = clamp01((cranQ - 1.05) / 0.15);
    const lateral  = clamp01((ax - 0.145) / 0.070);
    const upTop    = clamp01((hy - 0.175) / 0.090);
    const earMask  = offSkull * lateral * upTop;

    // ── the bare concha ──────────────────────────────────────────────
    // The ear's inner cup has no fur, but it has to FADE to no fur. Groom is
    // evaluated at a point, so the old `if (earMask > 0.55 && nz > 0.45) return
    // density 0` was a razor line between "full coat" and "bare membrane"; since
    // the strands are skinned, that line slides across the crown every time the
    // head moves and each strand on it pops in and out — the ring the user
    // reported, and the reason it is only visible in motion. `density` is a keep
    // PROBABILITY (strand-groomer.js does `rand() > info.density`), so ramping it
    // converts the line into strands that thin out — nothing coherent is left to
    // flicker. Measured with _probe/groommap.mjs: crown between the ears is
    // cranQ 1.00, the cup starts at cranQ ~1.10 and is fully bare by ~1.26.
    // `lateral` is not optional here: the cranium test is alone satisfied by the
    // raised sagittal ridge between the ears (at hy 0.32 the vertical term of
    // cranQ already exceeds 1 on the skull mid-line), so without the inboard
    // guard this ramp eats a bald stripe up the middle of the crown.
    const innerCup = clamp01((cranQ - 1.11) / 0.075) * lateral;
    const facesIn  = clamp01((nz - 0.28) / 0.34);
    const bareness = innerCup * facesIn;

    // ── muzzle / cheek / crown ───────────────────────────────────────
    // These were bare if/else too, so the 42 % length jump between cheek and
    // crown sat on a straight line at ax 0.15 — a second ring, on the side of
    // the face, for the same reason. Smooth weights let the two fades overlap.
    const wMuzzle = band(hz, 0.26, 9, 0.09) * band(hy, -0.17, 0.10, 0.05) * band(ax, -9, 0.14, 0.05);
    const wCheek  = band(ax, 0.15, 9, 0.06) * band(hy, -0.18, 0.09, 0.05) * band(hz, -0.05, 9, 0.06);
    // Muzzle and cheek are disjoint (ax < 0.14 vs ax > 0.15), so the remainder
    // is the crown and the three sum to exactly 1.
    const wCrown  = clamp01(1 - wMuzzle - wCheek);

    const density = 1 - bareness * 0.78;
    if (density < 0.02) return { density: 0, length: 0, weight: 0, zone: 'ear_inner' };

    // BLEND, never switch. earMask scales the whole head groom toward the ear's
    // own short, upright sweep, and bareness shortens what little is left in the
    // cup so the transition reads as fur meeting skin rather than fur being cut.
    //
    // THE CUP IS NOT BALD. `density = 1 - bareness` drove it to exactly zero,
    // which left a smooth salmon membrane with a hard fur edge around it — the
    // "秃粉色耳窝" read. A cat's concha carries sparse fine furnishings, so the
    // ramp now bottoms out at 22 % of the strands and only 30 % shorter, which
    // reads as thin fur over skin rather than as bare skin.
    const lenCrown = 0.038 * fk, lenMuzzle = 0.022 * fk, lenCheek = 0.054 * fk, lenEar = 0.024 * fk;
    const headLen = lenCrown * wCrown + lenMuzzle * wMuzzle + lenCheek * wCheek;
    return {
      density,
      length: (headLen * (1 - earMask) + lenEar * earMask) * (1 - 0.30 * bareness),
      weight: 2.5,
      zone: wMuzzle > 0.5 ? 'muzzle' : wCheek > 0.5 ? 'cheek' : 'crown',
      earMask, wMuzzle, wCheek, wCrown
    };
  }

  if (ACTIVE_POSE.name === 'standing') {
    if (z < -0.58 && y > 0.66) return { density: 1.0, length: 0.044, weight: 1.25, zone: 'tail' };
    if (y < 0.14) return { density: 0.95, length: 0.018, weight: 1.1, zone: 'paw' };
    if (y < 0.56) return { density: 1.0, length: 0.030, weight: 1.0, zone: 'leg' };
    if (z > 0.36 && y > 0.58 && y < 1.04 && Math.abs(x) < 0.22) return { density: 1.0, length: 0.058, weight: 1.4, zone: 'chest' };
    return { density: 1.0, length: 0.046, weight: 1.0, zone: 'body' };
  }

  if ((x > 0.42 && y < 0.26) || (z < -0.38 && y < 0.26) || (x > 0.30 && z > 0.44 && y < 0.24)) return { density: 1.0, length: 0.066, weight: 1.35, zone: 'tail' };
  if (y < 0.16 && z > 0.12 && x < 0.36) return { density: 0.95, length: 0.018, weight: 1.1, zone: 'paw' };
  if (y < 0.72 && z > 0.18 && Math.abs(x) < 0.25) return { density: 1.0, length: 0.032, weight: 1.0, zone: 'leg' };
  if (y > 0.62 && z > 0.16 && Math.abs(x) < 0.28) return { density: 1.0, length: 0.066, weight: 1.45, zone: 'chest' };
  return { density: 1.0, length: 0.048, weight: 1.0, zone: 'body' };
}
