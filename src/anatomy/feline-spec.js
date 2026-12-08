/**
 * anatomy/feline-spec.js
 * SINGLE SOURCE OF TRUTH for the standing cat's proportions.
 *
 * Both the SDF sculpt (anatomy/feline-bust-sdf.js) and the skeleton
 * (rig/feline-rig.js) read from here, so geometry and bones can never drift apart.
 *
 * Units: 1.0 ≈ 0.33 m (a cat's shoulder height is 0.735 here, and 0.25 m in life).
 * Ground plane is y = 0.
 * Axes: +X = cat's RIGHT, +Y = up, +Z = FORWARD (nose points to +Z).
 *
 * Reference animal: a lean adult domestic shorthair, standing alert.
 *   shoulder height   0.735   (25 cm)
 *   chest depth       0.375   (12.4 cm)  withers 0.740 -> sternum 0.365
 *   body length       1.53    (nose to tail base) ≈ 4.4 head-lengths
 *   head width        0.34    (11 cm)  — deliberately ~15 % over life for charm
 *
 * The torso is a SWEPT LOFT, not a chain of overlapping spheres. `spine` holds
 * the stations; `loftTorso` in anatomy/feline-torso.js interpolates them with a
 * Catmull-Rom spline so the silhouette has no ripples at station boundaries.
 * Each station is a vertical ellipse: `top` and `bot` are the back and belly
 * heights, `rx` is the half-width.
 */

export const STANDING = {
  // ── head ──────────────────────────────────────────────────────────────
  // Head-local units are scaled by headScale about this centre.
  //
  // VERTICAL PLACEMENT, calibrated against a standing cat in profile and then
  // nudged up for an alert stance: the EYES sit just above the shoulder topline,
  // the CHIN level with it, and the ears break well above. Both earlier extremes
  // were wrong — at y 0.870 the head was on a thin stalk, at 0.665 the cat looked
  // hunched and poking its head forward. The neck has to be SHORT and THICK
  // enough that it reads as trapezius, not as a pipe joining two masses.
  head: { x: 0.0, y: 0.735, z: 0.505 },
  headScale: 0.46,

  // ── torso: the swept spine ────────────────────────────────────────────
  // z runs rearward (negative) to forward (positive). Ordered front -> back.
  //
  // `top` traces: withers HIGH -> dip behind the shoulder blades -> lumbar crown
  // -> croup sloping away. `bot` traces: deep chest -> rising underline -> flank
  // tuck -> rear. `rx` traces: narrow sternum -> widest at the ribcage -> a real
  // WAIST -> hips -> croup. All three lines have to move together, otherwise the
  // body reads as a bolster even though each landmark is right on its own.
  spine: [
    // z      top     bot     rx      note
    { z:  0.310, top: 0.664, bot: 0.428, rx: 0.100 }, // front of the sternum, under the neck
    { z:  0.238, top: 0.722, bot: 0.372, rx: 0.140 }, // prosternum / withers
    { z:  0.120, top: 0.740, bot: 0.302, rx: 0.170 }, // deepest ribcage, widest point
    { z: -0.060, top: 0.736, bot: 0.330, rx: 0.158 }, // mid thorax, dip behind the blades
    { z: -0.240, top: 0.742, bot: 0.398, rx: 0.128 }, // lumbar crown + the waist
    { z: -0.430, top: 0.732, bot: 0.394, rx: 0.152 }, // pelvis / widest at the hip
    { z: -0.545, top: 0.690, bot: 0.444, rx: 0.120 }, // croup, sloping away to the tail
  ],
  /**
   * How far past the first/last station the loft reaches before closing.
   * A real cat's chest front and rump are DOME-shaped, never flat plates; the
   * loft rounds both ends off with a quarter-ellipse of this depth.
   */
  spineEndCap: 0.042,

  // Chest and buttock masses. The loft alone gives a body like a bolster pillow;
  // these two pairs are what make the front read as a chest and the back as
  // haunches. Values are world units, mirrored on ±x.
  // The pectoral pair is deliberately held just clear of the midline: touching
  // lobes soft-blend into a single central nub, which reads as a nipple. The
  // 0.012 gap becomes the sternal groove. Its underside is kept at y 0.410 —
  // the loft's belly at that z is 0.412 — so the lobes widen the front chest
  // without dipping below it and bulging out as a lump.
  // ONE centred plate, not a mirrored pair. Two lobes at ±0.084 with a 0.016 gap
  // read from the front as a pair of pecs with a sternal groove between them —
  // bodybuilder, not cat. A single wide flat mass gives the same sternum drop as
  // a smooth keel. (Centred at x 0 with rx 0.104 stays smooth across the midline;
  // the old "nipple" came from two spheres nearly touching, not from one mass.)
  pectoral: { x: 0.000, y: 0.442, z: 0.240, rx: 0.104, ry: 0.070, rz: 0.102 },
  // Buttock: kept INSIDE the hip half-width (rx 0.152 at the pelvis). At x 0.079
  // with rx 0.086 the pair reached 0.165 and bulged past the hips, which is what
  // put two separate spheres on the rump in the rear view.
  buttock:  { x: 0.072, y: 0.546, z: -0.498, rx: 0.078, ry: 0.100, rz: 0.092 },

  // Legacy landmark names, derived from `spine` for the rig and older callers.
  torso: {
    withers:   { y: 0.742, z: 0.280, r: 0.168 },
    back:      { y: 0.732, z: -0.060, r: 0.160 },
    waist:     { y: 0.728, z: -0.240, r: 0.139 },
    croup:     { y: 0.736, z: -0.430, r: 0.153 },
    bellyLowY: 0.302,
    chestZ:    0.120,
  },

  // ── neck ──────────────────────────────────────────────────────────────
  // SHORT, THICK and nearly horizontal, because the head is carried low. Its top
  // station ends *inside* the cranium (head centre y 0.665, z 0.490), so the jaw
  // and the neck are one mass with no tube between them. When the head sat at
  // 0.87 this had to be a long thin stalk, which is exactly the "weird neck".
  // MEASURED, not guessed: at rBase 0.150 this cone's base sphere rose to y 0.862
  // at z 0.23 — 0.13 ABOVE the back line, and that was the "hump" in the side
  // view, not the spine (which measures flat to within 0.011 from z 0.04 to
  // -0.48). The neck's radius has to stay under the chest top (0.722) or it
  // reads as a crest between the head and the back.
  neck: {
    base: { x: 0.0, y: 0.655, z: 0.250 },
    top:  { x: 0.0, y: 0.690, z: 0.425 },
    rBase: 0.092,
    rTop: 0.084,
  },

  // ── forelimb (left side, mirror for right) ─────────────────────────────
  // The elbow sits just BELOW the chest floor (0.372), which is where it is on a
  // real cat — the upper arm is almost entirely enclosed by the body.
  // The upper arm hangs almost entirely INSIDE the ribcage; only the elbow and
  // below is outside. The shoulder itself has to stay clear of the topline — at
  // y 0.640 its sphere (+ the 0.048 blend) rose above the withers and read as a
  // hump on the back.
  frontLeg: {
    // FRONT-VIEW WIDTH IS SET HERE, not by the ribcage. Measured before this
    // change: the shoulder region reached half-width 0.200 while the widest rib
    // station was 0.168 — shoulders 19 % WIDER than the chest. On a cat it is the
    // other way round: the ribcage is the widest thing, the scapula tucks inside
    // it, and the outer edge of the leg is nearly flush with the body. A shoulder
    // ball at x 0.118 with r 0.090 (outer 0.208) is what read as leopard mass.
    shoulder: { x: 0.100, y: 0.596, z: 0.252 },
    elbow:    { x: 0.104, y: 0.335, z: 0.226 },
    wrist:    { x: 0.100, y: 0.098, z: 0.286 },
    // paw.y must EQUAL rPawY down here, or the pad's underside floats. It was
    // 0.040 against a 0.036 radius — a 4 mm gap under the front paws only, which
    // read as the cat standing on tiptoe. The ellipsoid bottom (paw.y - rPawY)
    // is what the ground clamp in the SDF then flattens at y = 0.
    paw:      { x: 0.098, y: 0.036, z: 0.300 },
    triceps:  { x: 0.100, y: 0.372, z: 0.212, rx: 0.042, ry: 0.054, rz: 0.058 },
    carpus:   { x: 0.100, y: 0.112, z: 0.284, rx: 0.028, ry: 0.024, rz: 0.034 },
    // TAPER IS WHAT MAKES A LEG READ AS A LEG. Measured on the x=0.100 slice the
    // side silhouette was 90 mm thick at the paw and 100 mm at the elbow — a pipe
    // with no ankle, which is why the paw proxy (172 mm wide) looked like a ball
    // bolted onto a stick. A cat's forearm narrows from ~105 mm at the elbow to
    // ~60 mm at the carpus; the metacarpus below it stays thin.
    rShoulder: 0.066, rElbow: 0.054, rWrist: 0.030,
    // The metacarpus is 36 mm tall, not 32: once the wrist narrowed to a 30 mm
    // ball its underside stopped reaching the paw, and the sliced silhouette
    // showed a 6 mm void right above the toes. The pad fills it, as it does on a cat.
    rPawX: 0.038, rPawY: 0.036, rPawZ: 0.048,
  },

  // ── hindlimb: the feline Z (hip -> forward knee -> high hock -> paw) ───
  // THE ZIGZAG WAS TOO WIDE AND TOO LONG. Measured off the SDF, the tibia ran
  // from the knee (y 0.406) back to the hock (y 0.300, z -0.446): 30 deg from
  // horizontal over a 182 mm run. A cat's tibia descends at ~50 deg. That flat
  // segment is the "bent too much" read, and because the whole chain summed to
  // 0.649 against a 0.560 hip-to-paw straight line, 89 mm of it was pure slack.
  // The hock also sat at 0.43 of withers height; a standing cat's is at ~0.35.
  //
  // New chain: femur 0.232, tibia 0.161, metatarsus 0.152, pastern 0.060 —
  // total 0.605 against the same 0.560, so the slack drops to 45 mm. Knee bend
  // 91 -> 52 deg, hock bend 49 -> 28 deg, and the hock drops to 0.248 (0.354 H).
  hindLeg: {
    hip:   { x: 0.124, y: 0.600, z: -0.380 },
    knee:  { x: 0.130, y: 0.376, z: -0.322 },
    hock:  { x: 0.120, y: 0.248, z: -0.420 },
    ankle: { x: 0.118, y: 0.098, z: -0.396 },
    paw:   { x: 0.116, y: 0.036, z: -0.392 },
    // The metatarsus is a 60 mm column on a real cat, not the 86 mm tube it was.
    rHip: 0.104, rKnee: 0.062, rHock: 0.034, rAnkle: 0.030,
    rPawX: 0.038, rPawY: 0.036, rPawZ: 0.048,
  },

  // ── tail: cubic bezier control points, base to tip ─────────────────────
  tail: {
    cps: [
      [0.000, 0.700, -0.548], // rooted inside the croup mass, not glued to its rear face
      [0.000, 0.732, -0.880], // leaves the rump roughly LEVEL, then rises — a tail that
                              // lifts immediately off the croup reads as a second hump
      [0.012, 0.872, -0.998],
      [0.026, 0.968, -0.858],
    ],
    rBase: 0.062,
    rTip: 0.025,
    segments: 12,
  },

  // ── bounds of the isosurface sampling box ──────────────────────────────
  // Tighter than the silhouette on purpose: the same 66^3 grid then buys
  // ~1.5x finer voxels in x and ~1.1x in z for free.
  bounds: { min: [-0.40, -0.05, -1.18], max: [0.40, 1.32, 0.86] },

  // ── head-detail voxel densification ────────────────────────────────────
  headFocus: { rx: 0.20, ry: 0.25, rz: 0.18, sx: 1.30, sy: 1.50, sz: 1.90 },
};

/** Cubic bezier evaluation for the tail. */
export function evalTailBezier(t, cps = STANDING.tail.cps) {
  const u = 1 - t;
  const [p0, p1, p2, p3] = cps;
  const b0 = u * u * u, b1 = 3 * u * u * t, b2 = 3 * u * t * t, b3 = t * t * t;
  return [
    b0 * p0[0] + b1 * p1[0] + b2 * p2[0] + b3 * p3[0],
    b0 * p0[1] + b1 * p1[1] + b2 * p2[1] + b3 * p3[1],
    b0 * p0[2] + b1 * p1[2] + b2 * p2[2] + b3 * p3[2],
  ];
}
