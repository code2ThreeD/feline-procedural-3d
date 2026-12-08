/**
 * rig/feline-ik.js
 * Analytic limb IK for the feline rig.
 *
 *  - Front leg: shoulder → elbow → carpus (2-bone hinge, elbow points backward).
 *  - Hind leg:  hip → stifle → hock → ankle. The hock is coupled to the stifle
 *    (feline reciprocal apparatus: the two joints flex together), so the solve
 *    is a 2-bone hinge where the "lower bone" is shin + metatarsus.
 *  - The distal paw bone is then oriented in WORLD space (flat on the ground
 *    during stance, curled during swing / grooming), independent of the body.
 *
 * All bind frames are axis-aligned (bones carry no rest rotation), so rest
 * segment vectors are simply differences of BONE_DEFS rest positions.
 */
import { BONE_DEFS } from './feline-rig.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function legDef(chain, bend, kind) {
  const p = chain.map((i) => BONE_DEFS[i].pos);
  const d = {
    chain, bend, kind,
    effector: chain[kind === 'front' ? 2 : 3],
    distal: chain[chain.length - 1],
    a: sub(p[1], p[0]),
    restEffector: [...p[kind === 'front' ? 2 : 3]],
    /** paw contact/centre relative to the effector joint (rest, world axes) */
    pawCentre: sub([...BONE_DEFS[chain[chain.length - 1]].segB], p[kind === 'front' ? 2 : 3]),
  };
  if (kind === 'front') d.b = sub(p[2], p[1]);
  else { d.shin = sub(p[2], p[1]); d.meta = sub(p[3], p[2]); }
  return d;
}

/** Leg descriptors. bend = sign of the hinge flex branch (front elbow -1, hind stifle +1). */
export const LEGS = {
  frontL: legDef([13, 14, 15], -1, 'front'),
  frontR: legDef([16, 17, 18], -1, 'front'),
  hindL: legDef([19, 20, 21, 22], +1, 'hind'),
  hindR: legDef([23, 24, 25, 26], +1, 'hind'),
};
export const LEG_NAMES = ['frontL', 'frontR', 'hindL', 'hindR'];

const _S = new THREE.Vector3(), _E = new THREE.Vector3(), _T = new THREE.Vector3(), _H = new THREE.Vector3();
const _qp = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _q = new THREE.Quaternion();
const _qd = new THREE.Quaternion(), _e = new THREE.Euler();

function rotX(v, t) {
  const c = Math.cos(t), s = Math.sin(t);
  return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
}

/** Solve hinge angle θ so that |a + Rx(θ)·b| = D, picking the flex branch. */
function hingeAngle(a, b, D, bend) {
  const ayz = Math.hypot(a[1], a[2]), byz = Math.hypot(b[1], b[2]);
  const A = a[0] * a[0] + a[1] * a[1] + a[2] * a[2] + b[0] * b[0] + b[1] * b[1] + b[2] * b[2] + 2 * a[0] * b[0];
  const k = (D * D - A) / (2 * ayz * byz);
  const kc = Math.max(-1, Math.min(1, k));
  const delta = wrapPi(Math.atan2(a[2], a[1]) - Math.atan2(b[2], b[1]));
  return { theta: wrapPi(delta + bend * Math.acos(kc)), reachable: k <= 1 && k >= -1 };
}

/**
 * Place the leg so its effector joint (carpus / ankle) reaches `target` (world),
 * then orient the paw with world pitch `pawPitch` (radians, + = toes curl back/down).
 * `opts.hockRatio` couples hock flex to stifle flex (hind legs).
 * Returns { reach: residual distance error (world units) }.
 */
export function solveLeg(rig, legName, target, pawPitch = 0, opts = {}) {
  const L = LEGS[legName];
  const bones = rig.bones;
  const upper = bones[L.chain[0]];
  upper.parent.updateWorldMatrix(true, false);
  for (const i of L.chain) bones[i].quaternion.identity();

  upper.updateWorldMatrix(false, false);
  _S.setFromMatrixPosition(upper.matrixWorld);
  _T.set(target[0], target[1], target[2]);

  // FOLDED HIND LEG. The stifle-hock coupling is right for walking, where the
  // hock stays well off the ground, and wrong for sitting or lying, where the
  // whole metatarsus lies along the floor with the heel down. With metaPitch
  // (world angle of hock->ankle from straight down toward the front: 0.19 at
  // rest, ~pi/2 lying flat) the metatarsus is laid down first, which fixes where
  // the hock must be; thigh + shin are then an ordinary two-bone chain to it.
  const folded = L.kind === 'hind' && opts.metaPitch !== undefined;
  const ml = folded ? Math.hypot(L.meta[0], L.meta[1], L.meta[2]) : 0;
  const aim = folded
    ? _H.set(target[0], target[1] + ml * Math.cos(opts.metaPitch), target[2] - ml * Math.sin(opts.metaPitch))
    : _T;
  const effIdx = folded ? L.chain[2] : L.effector;
  const D = _S.distanceTo(aim);

  if (L.kind === 'front') {
    const { theta } = hingeAngle(L.a, L.b, D, L.bend);
    bones[L.chain[1]].rotation.set(Math.max(theta, -2.6), 0, 0);
  } else if (folded) {
    bones[L.chain[1]].rotation.set(hingeAngle(L.a, L.shin, D, L.bend).theta, 0, 0);
  } else {
    const ratio = opts.hockRatio ?? 0.85;
    let h = 0, theta = 0;
    for (let it = 0; it < 4; it++) {
      const metaR = rotX(L.meta, h);
      const b = [L.shin[0] + metaR[0], L.shin[1] + metaR[1], L.shin[2] + metaR[2]];
      theta = hingeAngle(L.a, b, D, L.bend).theta;
      h = -ratio * Math.max(0, theta) + (opts.hockBias || 0);
    }
    bones[L.chain[1]].rotation.set(theta, 0, 0);
    bones[L.chain[2]].rotation.set(h, 0, 0);
  }

  // Swing the whole chain about the shoulder/hip so the effector points at the target.
  upper.updateWorldMatrix(false, true);
  _E.setFromMatrixPosition(bones[effIdx].matrixWorld);
  upper.parent.getWorldQuaternion(_qp);
  _qi.copy(_qp).invert();
  const e = _E.sub(_S).applyQuaternion(_qi).normalize();
  const t = aim.clone().sub(_S).applyQuaternion(_qi).normalize();
  _q.setFromUnitVectors(e, t);
  upper.quaternion.copy(_q);

  // POLE VECTOR. The swing above is the shortest rotation, which leaves the
  // chain's plane wherever the parent's tilt happens to put it. With the pelvis
  // pitched up 40 degrees for a sit that sent the knee up ABOVE the hip. A pole
  // rolls the chain about the root->target axis until the middle joint points
  // the way it should (knee forward, elbow back): the standard fix.
  if (opts.pole) {
    upper.updateWorldMatrix(false, true);
    const axis = aim.clone().sub(_S).normalize();
    const k = new THREE.Vector3().setFromMatrixPosition(bones[L.chain[1]].matrixWorld).sub(_S);
    k.addScaledVector(axis, -k.dot(axis));
    const p = new THREE.Vector3(...opts.pole);
    p.addScaledVector(axis, -p.dot(axis));
    if (k.lengthSq() > 1e-10 && p.lengthSq() > 1e-10) {
      k.normalize(); p.normalize();
      const ang = Math.atan2(axis.dot(new THREE.Vector3().crossVectors(k, p)), k.dot(p));
      const qw = new THREE.Quaternion().setFromAxisAngle(axis, ang);
      upper.parent.getWorldQuaternion(_qp);
      _qi.copy(_qp).invert();
      upper.quaternion.copy(_qi.multiply(qw).multiply(_qp).multiply(upper.quaternion));
    }
  }

  if (folded) {
    // Lay the metatarsus onto the ankle target.
    upper.updateWorldMatrix(false, true);
    const hb = bones[L.chain[2]];
    hb.parent.getWorldQuaternion(_qp);
    const d = _T.clone().sub(_H.setFromMatrixPosition(hb.matrixWorld)).applyQuaternion(_qp.invert()).normalize();
    hb.quaternion.setFromUnitVectors(new THREE.Vector3(...L.meta).normalize(), d);
  }

  // Orient the paw in world space.
  upper.updateWorldMatrix(false, true);
  const distal = bones[L.distal];
  distal.parent.getWorldQuaternion(_qp);
  _qd.setFromEuler(_e.set(pawPitch, opts.pawYaw || 0, opts.pawRoll || 0, 'YXZ'));
  distal.quaternion.copy(_qp.invert()).multiply(_qd);
  distal.updateWorldMatrix(false, true);

  _E.setFromMatrixPosition(bones[L.effector].matrixWorld);
  return { reach: _E.distanceTo(_T) };
}

/** Effector target that puts the paw centre at world point `pawPoint` for a given paw pitch. */
export function effectorForPaw(legName, pawPoint, pawPitch = 0) {
  const off = rotX(LEGS[legName].pawCentre, pawPitch);
  return [pawPoint[0] - off[0], pawPoint[1] - off[1], pawPoint[2] - off[2]];
}
