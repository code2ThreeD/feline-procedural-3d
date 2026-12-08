/**
 * rig/feline-motion.js
 * Procedural motion for the 27-bone feline rig.
 *
 * Body (pelvis/spine/neck/head/tail) is driven by FK curves; every leg is placed
 * by IK (rig/feline-ik.js) on an explicit foot trajectory, so stance paws sit
 * exactly on the ground (y = rest contact height) and slide back at belt speed
 * (in-place treadmill cycle — i.e. they are locked to a ground moving at `speed`).
 *
 *  - 'idle'  : breathing stand, all four paws planted.
 *  - 'walk'  : 4-beat lateral-sequence walk (LH → LF → RH → RF), duty 0.62.
 *  - 'run'   : rotary gallop with spine flexion/extension and a flight phase.
 *  - 'lick'  : grooming — left fore-paw raised to the mouth, pads toward the face.
 *  - 'sitstand'   : sit → stand up → stand → sit down, looping.
 *  - 'liestand'   : sphinx lie → front up (sit) → stand → sit → lie down, looping.
 *  - 'groomalert' : seated washing, a startle (paw down, head snaps round, ears
 *                   forward), an alert scan, then relaxing back to washing.
 *  - 'sit' | 'lie' | 'stand' : the held poses those actions are built from.
 *  - applyManualPose(rig, params): slider pose with planted paws re-grounded.
 */
import { PELVIS_REST, BONE_DEFS } from './feline-rig.js';
import { LEGS, LEG_NAMES, solveLeg, effectorForPaw } from './feline-ik.js';
import { STANDING } from '../anatomy/feline-spec.js';

const TAU = Math.PI * 2;
const frac = (x) => x - Math.floor(x);
const smooth = (x) => x * x * (3 - 2 * x);
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/**
 * Foot trajectory in body space for normalised phase `ph` (0..1, 0 = touch-down).
 * Returns { dz, lift, s, stance }.
 */
function footPath(ph, duty, stride, liftH) {
  if (ph < duty) {
    const s = ph / duty;
    return { dz: stride * (0.5 - s), lift: 0, s, stance: true };
  }
  const s = (ph - duty) / (1 - duty);
  const e = smooth(s);
  // lift peaks early (paw is picked up quickly, set down gently)
  const lift = liftH * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.8)), 1.3);
  return { dz: stride * (-0.5 + e), lift, s, stance: false };
}

function placeLeg(rig, name, dz, lift, pitch, opts) {
  const r = LEGS[name].restEffector;
  return solveLeg(rig, name, [r[0], r[1] + lift, r[2] + dz], pitch, opts);
}

function setPelvis(b, dy, pitch, yaw = 0, roll = 0, dx = 0, dz = 0) {
  b[0].position.set(PELVIS_REST[0] + dx, PELVIS_REST[1] + dy, PELVIS_REST[2] + dz);
  b[0].rotation.set(pitch, yaw, roll);
}

function plantAll(rig, names = LEG_NAMES) {
  rig.rigRoot.updateMatrixWorld(true);
  for (const n of names) placeLeg(rig, n, 0, 0, 0);
}

export function evaluateFelineMotion(rig, mode, t) {
  const b = rig.bones;
  rig.resetPose();
  let tongueOut = 0.0;

  if (mode === 'walk') {
    const period = 1.10;
    const u = t / period;
    const w = u * TAU;
    const duty = 0.62, stride = 0.26;

    setPelvis(b, -0.040 + Math.cos(2 * w) * 0.010, Math.cos(2 * w) * 0.015, Math.sin(w) * 0.045, Math.cos(w) * 0.030, Math.sin(w) * 0.012);
    b[1].rotation.set(Math.sin(2 * w) * 0.012, -Math.sin(w + 0.4) * 0.055, 0);
    b[2].rotation.set(-Math.sin(2 * w) * 0.012, Math.sin(w + 0.4) * 0.055, 0);
    b[3].rotation.set(0.0, -Math.sin(w) * 0.035, -Math.cos(w) * 0.020);
    // head stabilised against the body bob
    b[4].rotation.set(-0.02 - Math.cos(2 * w) * 0.015, Math.sin(w) * 0.02, 0);
    b[5].rotation.set(-0.02, -Math.sin(w) * 0.03, 0);
    b[6].rotation.set(0.06 + Math.cos(2 * w) * 0.010, -Math.sin(w) * 0.03, 0);
    b[7].rotation.set(-0.04, 0, 0.04 + Math.sin(w * 0.5) * 0.04);
    b[8].rotation.set(-0.04, 0, -0.04 - Math.sin(w * 0.5) * 0.04);
    // tail: travelling wave with phase lag down the chain
    for (let i = 0; i < 4; i++) {
      const ph = w - i * 0.7;
      b[9 + i].rotation.set([0.10, 0.06, 0.04, 0.02][i], Math.sin(ph) * (0.12 + i * 0.04), -Math.sin(ph) * 0.06);
    }

    rig.rigRoot.updateMatrixWorld(true);
    const offs = { hindL: 0.0, frontL: 0.25, hindR: 0.5, frontR: 0.75 };
    for (const n of LEG_NAMES) {
      const f = footPath(frac(u + offs[n]), duty, stride, n.startsWith('front') ? 0.085 : 0.075);
      const front = n.startsWith('front');
      // carpus flexes (paw curls back) in swing; slight heel-off at end of stance
      let pitch = front ? 1.05 * Math.sin(Math.PI * clamp01(f.s * 1.1)) * (f.stance ? 0 : 1)
                        : 0.55 * Math.sin(Math.PI * f.s) * (f.stance ? 0 : 1);
      if (f.stance && f.s > 0.80) pitch += (f.s - 0.80) * (front ? 0.9 : 1.2);
      placeLeg(rig, n, f.dz + (front ? 0.01 : 0.0), f.lift, pitch);
    }
  } else if (mode === 'run') {
    const period = 0.50;
    const u = t / period;
    const w = u * TAU;
    // rotary gallop: hinds land together-ish, then fronts; spine gathers on hind stance
    const flex = Math.cos(w - 0.6);              // +1 gathered, -1 extended
    const bounce = Math.pow(0.5 + 0.5 * Math.cos(TAU * (u - 0.92)), 3);
    setPelvis(b, -0.070 + bounce * 0.050, -flex * 0.12, 0, 0, 0, flex * 0.03);
    b[1].rotation.x = flex * 0.17;
    b[2].rotation.x = flex * 0.15;
    b[3].rotation.x = flex * 0.08;
    b[4].rotation.x = -flex * 0.14 + 0.06;
    b[5].rotation.x = -flex * 0.10 + 0.04;
    b[6].rotation.x = -flex * 0.06 - 0.10;
    b[7].rotation.set(-0.42, -0.18, 0.24);
    b[8].rotation.set(-0.42, 0.18, -0.24);
    for (let i = 0; i < 4; i++) {
      b[9 + i].rotation.set([-0.55, 0.10, 0.18, 0.12][i] + Math.sin(w - 0.6 * (i + 1)) * 0.10, Math.sin(w * 0.5 - i * 0.6) * 0.06, 0);
    }

    rig.rigRoot.updateMatrixWorld(true);
    const offs = { hindL: 0.0, hindR: 0.09, frontR: 0.45, frontL: 0.55 };
    for (const n of LEG_NAMES) {
      const front = n.startsWith('front');
      const f = footPath(frac(u + offs[n]), 0.34, front ? 0.50 : 0.46, front ? 0.20 : 0.17);
      const pitch = f.stance ? Math.max(0, f.s - 0.7) * 1.4 : (front ? 1.35 : 0.80) * Math.sin(Math.PI * f.s);
      placeLeg(rig, n, f.dz + (front ? 0.04 : -0.02), f.lift, pitch);
    }
  } else if (mode === 'lick') {
    const w = t * 4.2;
    const lickWave = Math.pow(Math.max(0, Math.sin(w)), 1.6);
    tongueOut = lickWave;
    const sway = Math.sin(t * 0.9);

    // settle the hindquarters, lift the chest, shift weight onto the right fore
    setPelvis(b, -0.120, -0.05, -0.05, -0.03, 0.010);
    b[1].rotation.set(-0.04, 0.02, 0);
    b[2].rotation.set(-0.05, 0.03, 0);
    b[3].rotation.set(-0.02, 0.04, 0.03);
    // neck curls down and turns toward the raised left paw; head tips over the paw and nods with each stroke
    b[4].rotation.set(0.40 + lickWave * 0.03, -0.09, 0.02);
    b[5].rotation.set(0.38 + lickWave * 0.05, -0.12, 0.06);
    b[6].rotation.set(0.30 + lickWave * 0.12, -0.14, 0.16 - lickWave * 0.05);
    b[7].rotation.set(-0.06, 0, 0.12);
    b[8].rotation.set(-0.06, 0, -0.12);
    for (let i = 0; i < 4; i++) {
      b[9 + i].rotation.set([0.05, 0.10, 0.08, 0.06][i], sway * (0.10 + i * 0.06), -sway * 0.06);
    }

    rig.rigRoot.updateMatrixWorld(true);
    plantAll(rig, ['frontR', 'hindL', 'hindR']);

    // Raised paw: held just under the muzzle, pad turned up/inward so the tongue meets the
    // back of the wrist. The stroke closes the last few millimetres toward the lip.
    const head = b[6];
    const mouthLocal = new THREE.Vector3(0.0, -0.108, 0.40).multiplyScalar(BONE_HEAD_SCALE)
      .add(new THREE.Vector3(...HEAD_CENTRE_FROM_ATLAS));
    const fwdLocal = new THREE.Vector3(0, -0.55, 1).normalize();
    head.updateWorldMatrix(true, false);
    const qh = head.getWorldQuaternion(new THREE.Quaternion());
    const mouth = mouthLocal.applyMatrix4(head.matrixWorld);
    const fwd = fwdLocal.applyQuaternion(qh);
    const gap = 0.062 - lickWave * 0.014;      // paw centre ↔ lip clearance (paw radius ≈ 0.05)
    const pawPt = [mouth.x - 0.042 + fwd.x * gap, mouth.y - 0.012 + fwd.y * gap, mouth.z + fwd.z * gap];
    const pitch = 2.05 + lickWave * 0.12;      // toes up-and-back: pads face the muzzle
    solveLeg(rig, 'frontL', effectorForPaw('frontL', pawPt, pitch), pitch, { pawRoll: 0.30 });
  } else if (mode === 'sitstand') {
    sitStandCycle(rig, t);
  } else if (mode === 'liestand') {
    lieStandCycle(rig, t);
  } else if (mode === 'groomalert') {
    tongueOut = groomAlertCycle(rig, t);
  } else if (mode === 'sit' || mode === 'lie' || mode === 'stand') {
    // held poses, for probes and screenshots
    applyPose(rig, breathe(POSES[mode](), t, mode === 'lie' ? 0.6 : 1));
  } else {
    // 'idle' (and unknown modes): quiet breathing stand
    const br = Math.sin(t * 2.1);
    setPelvis(b, -0.006 + br * 0.003, 0);
    b[2].rotation.x = br * 0.006;
    b[6].rotation.set(0.03, Math.sin(t * 0.4) * 0.05, 0);
    for (let i = 0; i < 4; i++) b[9 + i].rotation.set(0.02, Math.sin(t * 1.1 - i * 0.6) * 0.05, 0);
    plantAll(rig);
  }

  rig.updateMatrices();
  return { tongueOut };
}

/** Manual slider pose: FK from params, then any paw that is not being lifted is re-grounded by IK. */
export function applyManualPose(rig, params) {
  rig.applyParams(params);
  const planted = [];
  if ((params.leftPawLift || 0) < 0.05) planted.push('frontL');
  if ((params.rightPawLift || 0) < 0.05) planted.push('frontR');
  planted.push('hindL', 'hindR');
  plantAll(rig, planted);
  rig.updateMatrices();
}

// ═══════════════════════════════════════════════════════════════════════════
// POSES AND TRANSITIONS
//
// A pose is a complete description of the body: pelvis offset and attitude, the
// FK rotation of every spine/neck/head/ear/tail bone, and a world-space IK target
// for each leg. Transitions are blends between poses, but NOT one blend: a cat
// getting up moves its parts in sequence (the chest lifts before the rump, a
// hind paw steps only once the weight is off it), so every part has its own
// window inside the transition. A paw whose target does not change stays
// planted, because IK puts it exactly where it was.
// ═══════════════════════════════════════════════════════════════════════════

const restEff = (n) => [...LEGS[n].restEffector];
const lerp = (a, b, s) => a + (b - a) * s;
const lerp3v = (a, b, s) => [lerp(a[0], b[0], s), lerp(a[1], b[1], s), lerp(a[2], b[2], s)];
const win = (s, a, b) => smooth(clamp01((s - a) / (b - a)));
const ROT_BONES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
// Metatarsus angle the coupled IK produces at rest; see solveLeg.
// Metatarsus angle at rest, measured from vertical: the hock sits 24 mm behind
// the ankle over a 150 mm drop. It was 0.19 for the old geometry (40 mm / 208 mm);
// the IK lays the metatarsus down from this number, so it has to track the spec
// or the standing pose stops matching the mesh it was sculpted into.
const META_REST = 0.159;

function standPose() {
  const legs = {};
  for (const n of LEG_NAMES) legs[n] = { p: restEff(n), pitch: 0, meta: META_REST };
  return {
    pelvis: [-0.006, 0, 0, 0, 0, 0],
    rot: {
      1: [0, 0, 0], 2: [0, 0, 0], 3: [0, 0, 0],
      4: [0, 0, 0], 5: [0, 0, 0], 6: [0.03, 0, 0],
      7: [0, 0, 0], 8: [0, 0, 0],
      9: [0.02, 0, 0], 10: [0.02, 0, 0], 11: [0.02, 0, 0], 12: [0.02, 0, 0]
    },
    legs
  };
}

/**
 * SITTING. The rump is on the floor and the spine climbs from it to straight
 * fore legs, which stay planted where they stand, so the fore paws never move
 * during sit↔stand. The hind leg folds completely: thigh forward along the
 * flank, hock and the whole metatarsus flat on the ground, paw beside and a
 * little behind the fore paw. The head is levelled against the body's tilt.
 */
function sitPose() {
  const P = standPose();
  // Pelvis tipped well up and the back ROUNDED back down to the shoulders, which
  // is how a cat's long lumbar spine fits a sit: a shallower tilt with a straight
  // back read as a crouch about to pounce.
  P.pelvis = [-0.391, -0.92, 0, 0, 0, 0.0];
  P.rot[1] = [0.21, 0, 0];
  P.rot[2] = [0.20, 0, 0];
  P.rot[3] = [0.06, 0, 0];
  P.rot[4] = [0.18, 0, 0];
  P.rot[5] = [0.18, 0, 0];
  P.rot[6] = [0.22, 0, 0];
  // fore legs vertical under the shoulders
  for (const n of ['frontL', 'frontR']) P.legs[n].p[2] = 0.225;
  P.rot[9] = TAIL_DOWN.sit[0];
  P.rot[10] = TAIL_DOWN.sit[1];
  P.rot[11] = TAIL_DOWN.sit[2];
  P.rot[12] = TAIL_DOWN.sit[3];
  for (const n of ['hindL', 'hindR']) {
    const s = n === 'hindL' ? -1 : 1;
    P.legs[n] = { p: [0.130 * s, 0.090, -0.100], pitch: 0, meta: 1.78 };
  }
  return P;
}

/**
 * LYING (sternal, "sphinx"). Belly and chest floor rest on the ground with the
 * body almost level; fore arms lie forward along the floor with the elbows
 * under the shoulders; hind legs folded flat beside the belly. The neck lifts
 * so the head sits up, as a resting cat's does.
 */
function liePose() {
  const P = standPose();
  // Set against the floor with _probe/joints.html?mesh=1: rump, haunch, belly
  // and chest floor all within ~1 cm of y 0, the belly a little squashed.
  P.pelvis = [-0.382, -0.09, 0, 0, 0, 0];
  P.rot[1] = [-0.10, 0, 0];
  P.rot[2] = [0.02, 0, 0];
  P.rot[3] = [0.02, 0, 0];
  P.rot[4] = [-0.16, 0, 0];
  P.rot[5] = [-0.06, 0, 0];
  P.rot[6] = [0.30, 0, 0];
  P.rot[9] = TAIL_DOWN.lie[0];
  P.rot[10] = TAIL_DOWN.lie[1];
  P.rot[11] = TAIL_DOWN.lie[2];
  P.rot[12] = TAIL_DOWN.lie[3];
  // Upper arm 0.261 from a shoulder 0.22 off the floor: the elbow can only be on
  // the ground if it is BEHIND the shoulder, so the forearm starts there and the
  // wrist lands about one forearm ahead. (A wrist at z 0.46 put the elbow 4 cm
  // under the floor.) The pole keeps the elbow back and down.
  for (const n of ['frontL', 'frontR']) {
    const s = n === 'frontL' ? -1 : 1;
    P.legs[n] = { p: [0.110 * s, 0.092, 0.425], pitch: 0, meta: META_REST, pole: [0.05 * s, -0.4, -1] };
  }
  for (const n of ['hindL', 'hindR']) {
    const s = n === 'hindL' ? -1 : 1;
    P.legs[n] = { p: [0.175 * s, 0.090, -0.170], pitch: 0, meta: 1.80 };
  }
  return P;
}

const POSES = { stand: standPose, sit: sitPose, lie: liePose };

// TAIL ON THE FLOOR. The rest tail climbs and curls (segment elevations 0.22,
// 0.54, 1.22, 2.28 rad), and the pelvis tilt adds to all of them, so each bone's
// pitch is: wanted world elevation − parent's − its own rest increment. Positive
// x lifts a backward-pointing bone. The yaw curls it round the hind paws.
const TAIL_DOWN = {
  //        tail1               tail2               tail3               tail4
  sit: [[0.03, 0.30, 0], [-0.22, 0.50, 0], [-0.43, 0.55, 0], [-0.96, 0.50, 0]],
  lie: [[-0.73, 0.25, 0], [-0.17, 0.45, 0], [-0.38, 0.50, 0], [-0.91, 0.45, 0]]
};

/** Where the knee / elbow should point: knee forward and a little out, elbow back. */
function defaultPole(n) {
  const s = n.endsWith('L') ? -1 : 1;
  return n.startsWith('hind') ? [0.10 * s, -0.15, 1] : [0.0, -0.2, -1];
}

function clonePose(P) {
  const rot = {};
  for (const k of ROT_BONES) rot[k] = [...P.rot[k]];
  const legs = {};
  for (const n of LEG_NAMES) legs[n] = { ...P.legs[n], p: [...P.legs[n].p], pole: P.legs[n].pole && [...P.legs[n].pole] };
  return { pelvis: [...P.pelvis], rot, legs };
}

/**
 * Blend A→B. `parts` gives each region its own window inside s∈[0,1]:
 *   pelvis, spine (1-3), neck (4-6), ears, tail, and one per leg. A leg whose
 *   target moves more than 2 cm is lifted along an arc (a step), not dragged.
 */
function blendPose(A, B, s, parts = {}) {
  const w = (k) => { const r = parts[k] || [0, 1]; return win(s, r[0], r[1]); };
  const P = clonePose(A);
  const sp = w('pelvis');
  for (let i = 0; i < 6; i++) P.pelvis[i] = lerp(A.pelvis[i], B.pelvis[i], sp);
  const group = { 1: 'spine', 2: 'spine', 3: 'spine', 4: 'neck', 5: 'neck', 6: 'neck', 7: 'ears', 8: 'ears', 9: 'tail', 10: 'tail', 11: 'tail', 12: 'tail' };
  for (const k of ROT_BONES) {
    const g = parts[group[k]] ? w(group[k]) : sp;
    P.rot[k] = lerp3v(A.rot[k], B.rot[k], g);
  }
  for (const n of LEG_NAMES) {
    const ls = parts[n] ? w(n) : sp;
    const a = A.legs[n], b = B.legs[n];
    const p = lerp3v(a.p, b.p, ls);
    const travel = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]);
    if (travel > 0.02) p[1] += Math.sin(Math.PI * ls) * Math.min(0.07, 0.25 * travel);
    P.legs[n] = {
      p, pitch: lerp(a.pitch, b.pitch, ls) + Math.sin(Math.PI * ls) * (travel > 0.02 ? 0.5 : 0),
      meta: lerp(a.meta, b.meta, ls), roll: lerp(a.roll || 0, b.roll || 0, ls),
      pole: lerp3v(a.pole || defaultPole(n), b.pole || defaultPole(n), ls)
    };
  }
  return P;
}

/** Breathing, tail-tip life and a slow head drift on top of any held pose. */
function breathe(P, t, amt = 1) {
  const br = Math.sin(t * 2.1) * amt;
  P.pelvis[0] += br * 0.003;
  P.rot[2][0] += br * 0.006;
  P.rot[6][1] += Math.sin(t * 0.4) * 0.05 * amt;
  P.rot[12][1] += Math.sin(t * 1.3) * 0.18 * amt;
  P.rot[11][1] += Math.sin(t * 1.3 - 0.6) * 0.08 * amt;
  return P;
}

function applyPose(rig, P) {
  const b = rig.bones;
  setPelvis(b, ...P.pelvis);
  for (const k of ROT_BONES) b[k].rotation.set(P.rot[k][0], P.rot[k][1], P.rot[k][2]);
  rig.rigRoot.updateMatrixWorld(true);
  rig.ikReach = rig.ikReach || {};
  for (const n of LEG_NAMES) {
    const L = P.legs[n];
    if (L.skip) continue;
    const opts = { pawRoll: L.roll || 0 };
    // Every pose uses the explicit-metatarsus solver, standing included (at the
    // rest angle it returns the rest leg exactly), so a blend never switches
    // solver halfway and pops.
    if (n.startsWith('hind')) opts.metaPitch = L.meta;
    opts.pole = L.pole || defaultPole(n);
    rig.ikReach[n] = solveLeg(rig, n, L.p, L.pitch, opts).reach;
  }
}

/** A looping timeline: [[duration, fn(s)], ...] where fn receives local 0..1. */
function timeline(t, steps) {
  const total = steps.reduce((a, s) => a + s[0], 0);
  let u = t - Math.floor(t / total) * total;
  for (const [d, fn] of steps) {
    if (u <= d) return fn(u / d, u);
    u -= d;
  }
  return steps[steps.length - 1][1](1, 0);
}

// When a cat stands up from sitting the rump leaves first and the hind legs
// straighten under it; the fore legs are already straight and only take the
// weight back. The hind paws make one short step back as the hocks come up off
// the floor. Sitting down is the same in reverse, with the rump lowered slowly
// rather than dropped.
const SIT_TO_STAND = {
  pelvis: [0.0, 0.85], spine: [0.10, 0.95], neck: [0.0, 0.70], tail: [0.15, 1.0],
  hindL: [0.30, 0.80], hindR: [0.40, 0.90], frontL: [0.0, 1.0], frontR: [0.0, 1.0]
};
const STAND_TO_SIT = {
  pelvis: [0.10, 1.0], spine: [0.0, 0.85], neck: [0.25, 1.0], tail: [0.0, 0.85],
  hindL: [0.15, 0.60], hindR: [0.05, 0.50], frontL: [0.0, 1.0], frontR: [0.0, 1.0]
};

function sitStandCycle(rig, t) {
  const S = sitPose(), T = standPose();
  timeline(t, [
    [2.2, (s, u) => applyPose(rig, breathe(clonePose(S), t))],
    [1.3, (s) => applyPose(rig, breathe(blendPose(S, T, s, SIT_TO_STAND), t))],
    [2.2, (s) => applyPose(rig, breathe(clonePose(T), t))],
    [1.6, (s) => applyPose(rig, breathe(blendPose(T, S, s, STAND_TO_SIT), t))]
  ]);
}

// From lying a cat comes up front first: the fore legs straighten and pull back
// under the chest while the rump is still down, which leaves it briefly sitting;
// then the rump rises exactly as it does from a sit. Lying down reverses it:
// sit first, then walk the fore paws out and lower the chest.
const LIE_TO_SIT = {
  pelvis: [0.05, 0.95], spine: [0.05, 0.95], neck: [0.0, 0.60], tail: [0.2, 1.0],
  frontL: [0.0, 0.55], frontR: [0.12, 0.70], hindL: [0.35, 0.85], hindR: [0.40, 0.90]
};
const SIT_TO_LIE = {
  pelvis: [0.0, 0.95], spine: [0.0, 0.95], neck: [0.30, 1.0], tail: [0.0, 0.80],
  frontL: [0.15, 0.75], frontR: [0.30, 0.90], hindL: [0.0, 0.60], hindR: [0.05, 0.65]
};

function lieStandCycle(rig, t) {
  const L = liePose(), S = sitPose(), T = standPose();
  timeline(t, [
    [2.4, () => applyPose(rig, breathe(clonePose(L), t, 0.6))],
    [1.1, (s) => applyPose(rig, breathe(blendPose(L, S, s, LIE_TO_SIT), t))],
    [0.25, () => applyPose(rig, breathe(clonePose(S), t))],
    [1.2, (s) => applyPose(rig, breathe(blendPose(S, T, s, SIT_TO_STAND), t))],
    [2.2, () => applyPose(rig, breathe(clonePose(T), t))],
    [1.5, (s) => applyPose(rig, breathe(blendPose(T, S, s, STAND_TO_SIT), t))],
    [0.3, () => applyPose(rig, breathe(clonePose(S), t))],
    [1.3, (s) => applyPose(rig, breathe(blendPose(S, L, s, SIT_TO_LIE), t, 0.8))]
  ]);
}

/**
 * GROOMING, THEN ALERT. Seated grooming (how cats actually wash): the left fore
 * paw comes up to the mouth and is licked in strokes. Then something is heard:
 * the paw drops, the head snaps up and round toward the sound with a small
 * overshoot, the ears swing forward and stay pricked, the body draws up tall
 * and the tail goes still except for the tip. It holds, scans, relaxes, and
 * goes back to washing.
 */
function groomAlertCycle(rig, t) {
  const S = sitPose();
  // Tall, tense sit: neck long, head up and turned to the sound. The fore legs
  // are already straight in a sit, so the height comes from the neck alone;
  // raising the pelvis lifted the fore paws 3 cm off the floor.
  // Straightening the neck lifts the head but also tips the face up by the same
  // angle (it read as staring at the sky), so the head pitches back down by
  // exactly what the neck gave up: the gaze stays level, just higher.
  const A = clonePose(S);
  A.rot[4] = [-0.02, 0.08, 0];
  A.rot[5] = [0.06, 0.12, 0];
  A.rot[6] = [S.rot[6][0] + (S.rot[4][0] - (-0.02)) + (S.rot[5][0] - 0.06) - 0.06, 0.20, -0.05];
  A.rot[7] = [0.16, 0.30, 0.10];     // ears forward and swung toward the sound
  A.rot[8] = [0.16, 0.20, -0.10];
  A.rot[10] = [0.10, 0.30, 0];
  // Grooming hunch: shoulders round, neck down toward the paw.
  const G = clonePose(S);
  G.rot[3] = [0.10, 0, 0];
  G.rot[4] = [0.32, -0.08, 0.02];
  G.rot[5] = [0.30, -0.10, 0.05];
  G.rot[6] = [0.22, -0.14, 0.14];
  G.rot[7] = [-0.06, 0, 0.10];
  G.rot[8] = [-0.06, 0, -0.10];

  let tongue = 0;
  const lickAt = (P, lift, lickWave) => {
    // FK first so the mouth is where this pose puts it, then aim the paw at it.
    const b = rig.bones;
    P.rot[6] = [P.rot[6][0] + lickWave * 0.12 * lift, P.rot[6][1], P.rot[6][2] - lickWave * 0.05 * lift];
    applyPose(rig, P);
    if (lift <= 0) return;
    const mouth = mouthWorld(b[6]);
    const fwd = new THREE.Vector3(0, -0.55, 1).normalize().applyQuaternion(b[6].getWorldQuaternion(new THREE.Quaternion()));
    const gap = 0.062 - lickWave * 0.014;
    const pawUp = [mouth.x - 0.042 + fwd.x * gap, mouth.y - 0.012 + fwd.y * gap, mouth.z + fwd.z * gap];
    const pitchUp = 2.05 + lickWave * 0.12;
    const down = P.legs.frontL;
    const k = smooth(lift);
    // Paw path: up and in, arcing forward so it clears the chest.
    const pawDown = [down.p[0], down.p[1], down.p[2]];
    const p = lerp3v(pawDown, effectorForPaw('frontL', pawUp, pitchUp), k);
    p[2] += Math.sin(Math.PI * k) * 0.06;
    solveLeg(rig, 'frontL', p, lerp(down.pitch, pitchUp, k), { pawRoll: 0.30 * k });
  };

  timeline(t, [
    // settle into the washing hunch and bring the paw up
    [0.8, (s) => { lickAt(blendPose(S, G, s, { neck: [0, 1] }), s, 0); }],
    // four strokes
    [3.6, (s, u) => {
      const lw = Math.pow(Math.max(0, Math.sin(u * 4.2 * 1.2)), 1.6);
      tongue = lw;
      lickAt(breathe(clonePose(G), t, 0.5), 1, lw);
    }],
    // STARTLE: paw down fast, head up and round with an overshoot
    [0.38, (s) => {
      const P = blendPose(G, A, s, { neck: [0, 0.55], ears: [0, 0.35], pelvis: [0.2, 1], spine: [0.1, 1], tail: [0, 0.5] });
      const over = Math.sin(Math.PI * win(s, 0.3, 1)) * 0.10;
      P.rot[6][1] += over; P.rot[5][1] += over * 0.4;
      lickAt(P, 1 - win(s, 0, 0.7), 0);
    }],
    // hold, scanning: the head makes small discrete looks, ears track first
    [2.6, (s, u) => {
      const P = clonePose(A);
      const look = u < 0.9 ? 0 : u < 1.7 ? -0.18 : 0.06;
      const k = smooth(clamp01(((u < 1.7 ? u - 0.9 : u - 1.7)) / 0.18));
      const prev = u < 0.9 ? 0 : u < 1.7 ? 0 : -0.18;
      const yaw = u < 0.9 ? 0 : lerp(prev, look, k);
      P.rot[6][1] += yaw; P.rot[5][1] += yaw * 0.5;
      const ear = u < 0.9 ? 0 : lerp(prev, look, smooth(clamp01(((u < 1.7 ? u - 0.85 : u - 1.62)) / 0.10)));
      P.rot[7][1] += ear * 1.6; P.rot[8][1] += ear * 1.6;
      P.rot[12][1] += Math.sin(u * 7.0) * 0.20;   // only the tip moves
      P.pelvis[0] += Math.sin(t * 2.6) * 0.002;   // shallow, quick breathing
      applyPose(rig, P);
    }],
    // relax back down to a plain sit
    [1.1, (s) => applyPose(rig, breathe(blendPose(A, S, s, { neck: [0.1, 1], ears: [0, 0.6] }), t))],
    [0.5, () => applyPose(rig, breathe(clonePose(S), t))]
  ]);
  return tongue;
}

function mouthWorld(head) {
  const mouthLocal = new THREE.Vector3(0.0, -0.108, 0.40).multiplyScalar(BONE_HEAD_SCALE)
    .add(new THREE.Vector3(...HEAD_CENTRE_FROM_ATLAS));
  head.updateWorldMatrix(true, false);
  return mouthLocal.applyMatrix4(head.matrixWorld);
}

// head bone pivots at the atlas; mouth points are authored in head-local SDF units
const HEAD_DEF = BONE_DEFS[6];
const BONE_HEAD_SCALE = STANDING.headScale;
const HEAD_CENTRE_FROM_ATLAS = [HEAD_DEF.segA[0] - HEAD_DEF.pos[0], HEAD_DEF.segA[1] - HEAD_DEF.pos[1], HEAD_DEF.segA[2] - HEAD_DEF.pos[2]];
