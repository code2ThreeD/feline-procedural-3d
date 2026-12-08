/**
 * groom/strand-groomer.js
 * V0.4 Ultra-Plush Velvety Coat System:
 * 1. Matching Tabby/Calico/Tuxedo Velvety Undercoat Shader on the base SDF mesh (ZERO dark bald gaps!)
 * 2. Eliminated harsh cubic-grid clumping spikes ("一缕一缕" completely fixed!)
 * 3. Silky, fine, soft-feathered 3D guard-hair strands with warm multiple-scattering orange glow
 *    and selectable Quality Tiers (标准 80K / 超清 140K / 极致 220K)
 */
import { getFelineGroomInfo, getActiveFelinePose, HEAD_OFFSET } from '../anatomy/feline-bust-sdf.js';
import { BONE_COUNT, computeFelineSkinWeights } from '../rig/feline-rig.js';

// Shared biological coat genetics GLSL chunk (used by BOTH velvety undercoat AND 3D fur strands!)
const COAT_GENETICS_GLSL = `
  vec3 evalCoatColor(vec3 p, float t, float seed, int coatType, vec3 headOff, float headScale, int poseMode) {
    float ax = abs(p.x);
    float axH = ax / headScale;
    float hy = (p.y - headOff.y) / headScale;
    float hz = (p.z - headOff.z) / headScale;

    // Round 8: Authentic feline forehead "M" marking + iconic eye-corner "mascara" tabby lines!
    float foreheadZone = smoothstep(0.08, 0.16, hy) * smoothstep(0.30, 0.20, hy) * smoothstep(0.16, 0.02, axH) * smoothstep(0.08, 0.26, hz);
    float mBars = smoothstep(0.35, 0.85, cos(axH * 58.0 - (hy - 0.14) * 8.0));
    float foreheadM = foreheadZone * mBars;

    // Two classic tabby "mascara" stripes sweeping back from outer eye corner across upper cheek!
    float mascaraZone = smoothstep(0.15, 0.20, axH) * smoothstep(0.32, 0.26, axH) * smoothstep(-0.08, 0.02, hy) * smoothstep(0.10, 0.02, hy) * smoothstep(0.28, 0.04, hz);
    float mascara1 = smoothstep(0.022, 0.006, abs(hy - (0.030 - (axH - 0.16) * 0.38)));
    float mascara2 = smoothstep(0.022, 0.006, abs(hy - (-0.015 - (axH - 0.16) * 0.42)));
    float mascara = mascaraZone * clamp(mascara1 + mascara2, 0.0, 1.0);
    float warp = sin(p.y * 13.0 + p.z * 8.0) * 0.32 + cos(ax * 15.0 - p.y * 9.0) * 0.22;
    float bodyStripes = smoothstep(0.24, 0.82, sin(p.y * 20.0 + p.z * 15.0 + warp * 2.4));

    float isTail = 0.0;
    float tailRings = 0.0;
    float bibNoise = sin(p.y * 28.0 + ax * 36.0) * 0.025;
    float whiteBib = 0.0;
    float whiteSocks = 0.0;
    // Head-LOCAL radius. Every threshold below is in WORLD units and was written
    // when the head sat at y 0.87; it is now at 0.735, so a bib window of y
    // 0.44-0.80 with ax < 0.155 swallowed the whole face (head half-width 0.147).
    // Gate on head-local distance instead, which moves with the head.
    float headMask = smoothstep(0.60, 0.95, length(vec3(axH, hy, hz)));
    if (poseMode == 1) {
      // Standing pose: upright S-tail, front chest bib, white socks on all 4 lower paws
      isTail = smoothstep(-0.56, -0.66, p.z) * smoothstep(0.72, 0.84, p.y);
      // Soft natural feathered plush tail shading (NO harsh raccoon rings!)
      float softMottle = (0.5 + 0.5 * sin(p.y * 9.0 + p.x * 14.0 + p.z * 6.0)) * 0.18;
      float dorsalShade = smoothstep(-0.88, -0.96, p.z) * 0.16;
      tailRings = clamp((softMottle + dorsalShade) * isTail, 0.0, 0.32);
      // The bib is a patch on the CHEST, not the whole throat. The old band ran
      // from y 0.50 to 1.06 with ax < 0.19, which painted the entire neck and the
      // underside of the jaw white — the "beard". A real tabby's white stops at
      // the chin and at the sides of the jaw; keeping it under y 0.80 and inside
      // ax 0.155 leaves the jaw and throat in tabby coat.
      whiteBib = smoothstep(0.74, 0.60, p.y) * smoothstep(0.44, 0.60, p.y) * smoothstep(0.155 + bibNoise, 0.030, ax) * smoothstep(0.34, 0.50, p.z);
      whiteSocks = smoothstep(0.14, 0.07, p.y);
    } else {
      isTail = smoothstep(0.38, 0.48, p.x) * smoothstep(0.28, 0.16, p.y)
             + smoothstep(-0.36, -0.46, p.z) * smoothstep(0.26, 0.16, p.y)
             + smoothstep(0.28, 0.36, p.x) * smoothstep(0.42, 0.52, p.z) * smoothstep(0.24, 0.14, p.y);
      float tailTip = smoothstep(0.42, 0.56, p.z) * smoothstep(0.28, 0.38, p.x) * smoothstep(0.22, 0.12, p.y);
      tailRings = clamp(smoothstep(0.12, 0.78, sin((p.x * 1.1 + p.z * 1.3) * 26.0)) * clamp(isTail, 0.0, 1.0) + tailTip * 0.85, 0.0, 1.0);
      whiteBib = smoothstep(1.30, 0.96, p.y) * smoothstep(0.26, 0.56, p.y) * smoothstep(0.23 + bibNoise, 0.06, ax) * smoothstep(0.17, 0.36, p.z);
      whiteSocks = smoothstep(0.17, 0.075, p.y) * smoothstep(0.06, 0.17, p.z) * smoothstep(0.35, 0.26, p.x);
    }
    float whiteMuzzle = smoothstep(0.21, 0.34, hz) * smoothstep(-0.04, -0.14, hy) * smoothstep(0.135, 0.042, axH);
    float whiteMask = clamp(whiteBib * headMask + whiteMuzzle + whiteSocks, 0.0, 1.0);
    float eyeRing = smoothstep(0.115, 0.064, length(vec3(axH - 0.124, hy - 0.036, hz - 0.258)));

    // Gentle warm agouti hair-shaft sheen (no muddy dark roots!)
    float agouti = mix(0.88, 1.07, smoothstep(0.10, 0.72, t)) * mix(1.0, 0.94, smoothstep(0.85, 1.0, t));
    float jitter = (seed - 0.5) * 0.075;

    vec3 col;
    if (coatType == 0) {
      // Soft creamy-golden ginger tabby (warm multiple-scattering orange)
      vec3 baseO = vec3(0.84, 0.50, 0.22);
      vec3 darkO = vec3(0.60, 0.29, 0.10);
      // Warm cream, not white. (0.96,0.92,0.86) against a saturated ginger base
      // reads as a separate white object stuck on the chin — the "beard".
      vec3 cream = vec3(0.92, 0.84, 0.73);
      float bs = bodyStripes * (1.0 - isTail * 0.85);
      col = mix(baseO, darkO, clamp(bs * 0.44 + foreheadM * 0.72 + mascara * 0.68 + tailRings * 0.60, 0.0, 1.0));
      // eyeRing 0.45 painted a big pale disc around each eye and read as a mask.
      // A cat has a thin light rim, no more.
      col = mix(col, cream, clamp(whiteMask * 0.92 + eyeRing * 0.20, 0.0, 1.0));
    } else if (coatType == 1) {
      vec3 agoutiC = vec3(0.50, 0.45, 0.39);
      vec3 darkChar = vec3(0.14, 0.13, 0.12);
      vec3 cream = vec3(0.90, 0.86, 0.80);
      col = mix(agoutiC, darkChar, clamp(bodyStripes * 0.68 + foreheadM * 0.85 + mascara * 0.82 + tailRings * 0.80, 0.0, 1.0));
      col = mix(col, cream, clamp(whiteMask * 0.86 + eyeRing * 0.50, 0.0, 1.0));
    } else if (coatType == 2) {
      vec3 whiteC = vec3(0.95, 0.93, 0.89);
      vec3 orangeP = vec3(0.82, 0.45, 0.18);
      vec3 blackP = vec3(0.11, 0.10, 0.11);
      float pO = smoothstep(0.12, 0.28, sin(p.x * 4.2 + p.y * 3.0 + p.z * 2.4 + 0.8));
      float pB = smoothstep(0.18, 0.36, cos(p.x * 3.6 - p.y * 3.2 + p.z * 2.8 + 2.1));
      col = mix(whiteC, orangeP, pO);
      col = mix(col, blackP, pB);
      col = mix(col, whiteC, whiteMask * 0.94);
    } else {
      vec3 jet = vec3(0.10, 0.10, 0.11);
      vec3 whiteC = vec3(0.96, 0.95, 0.92);
      col = mix(jet, whiteC, clamp(whiteMask * 0.96, 0.0, 1.0));
    }
    return clamp(col * agouti + jitter, 0.02, 0.98);
  }
`;

// 1. Matching Velvety Undercoat Shader for the Base SDF Mesh (eliminates ALL bald gaps!)
const SKIN_HELPER_GLSL = `
  attribute vec4 aSkinIndex;
  attribute vec4 aSkinWeight;
  uniform int uUseSkinning;
  uniform mat4 uBoneMatrices[27];
  uniform vec4 uJointPressure[2];

  // ── DUAL-QUATERNION SKINNING (Kavan et al. 2007) ─────────────────────
  // Linear-blend skinning averages MATRICES. Two rotations averaged as matrices
  // are not a rotation: the result shrinks along the axis between them, so a
  // joint bent through 90 degrees collapses toward its own axis (the "candy
  // wrapper"), and that collapse is what was left pinching the shoulders and
  // hips after the weight field was fixed. Averaging unit DUAL QUATERNIONS and
  // renormalising always yields a rigid transform, so volume is kept at any
  // bend. Same weights, same bones, same call sites: getSkinMatrix still returns
  // a mat4, it is just guaranteed rigid now.
  //
  // The bone matrices are rigid (no bone is ever scaled — checked), which is the
  // one precondition DQS has.

  vec4 dqRotFromMat(mat4 m) {
    // R[i][j] (row i, col j) == m[j][i] in GLSL's column-major storage.
    float r00 = m[0][0], r11 = m[1][1], r22 = m[2][2];
    float tr = r00 + r11 + r22;
    vec4 q;
    if (tr > 0.0) {
      float s = 0.5 / sqrt(tr + 1.0);
      q = vec4((m[1][2] - m[2][1]) * s, (m[2][0] - m[0][2]) * s, (m[0][1] - m[1][0]) * s, 0.25 / s);
    } else if (r00 > r11 && r00 > r22) {
      float s = 2.0 * sqrt(1.0 + r00 - r11 - r22);
      q = vec4(0.25 * s, (m[1][0] + m[0][1]) / s, (m[2][0] + m[0][2]) / s, (m[1][2] - m[2][1]) / s);
    } else if (r11 > r22) {
      float s = 2.0 * sqrt(1.0 + r11 - r00 - r22);
      q = vec4((m[1][0] + m[0][1]) / s, 0.25 * s, (m[2][1] + m[1][2]) / s, (m[2][0] - m[0][2]) / s);
    } else {
      float s = 2.0 * sqrt(1.0 + r22 - r00 - r11);
      q = vec4((m[2][0] + m[0][2]) / s, (m[2][1] + m[1][2]) / s, 0.25 * s, (m[0][1] - m[1][0]) / s);
    }
    return normalize(q);
  }

  vec4 dqMul(vec4 a, vec4 b) {
    return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz));
  }

  // Accumulate one bone into the blend. pivot is the first bone's rotation:
  // q and -q are the same rotation, so every quaternion is flipped onto the same
  // hemisphere first or the blend takes the long way round and the skin turns
  // inside out.
  void dqAccum(int bi, float w, vec4 pivot, inout vec4 b0, inout vec4 be) {
    if (w <= 0.0) return;
    mat4 m = uBoneMatrices[bi];
    vec4 r = dqRotFromMat(m);
    vec4 d = 0.5 * dqMul(vec4(m[3].xyz, 0.0), r);
    if (dot(r, pivot) < 0.0) { r = -r; d = -d; }
    b0 += w * r;
    be += w * d;
  }

  mat4 getSkinMatrix() {
    if (uUseSkinning == 0) return mat4(1.0);
    int i0 = int(aSkinIndex.x), i1 = int(aSkinIndex.y), i2 = int(aSkinIndex.z), i3 = int(aSkinIndex.w);
    vec4 pivot = dqRotFromMat(uBoneMatrices[i0]);
    vec4 b0 = vec4(0.0), be = vec4(0.0);
    dqAccum(i0, aSkinWeight.x, pivot, b0, be);
    dqAccum(i1, aSkinWeight.y, pivot, b0, be);
    dqAccum(i2, aSkinWeight.z, pivot, b0, be);
    dqAccum(i3, aSkinWeight.w, pivot, b0, be);

    float len = length(b0);
    if (len < 1e-6) return uBoneMatrices[i0];
    vec4 r = b0 / len, d = be / len;

    vec3 t = 2.0 * (r.w * d.xyz - d.w * r.xyz + cross(r.xyz, d.xyz));
    float x = r.x, y = r.y, z = r.z, w = r.w;
    return mat4(
      1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y + w * z),       2.0 * (x * z - w * y),       0.0,
      2.0 * (x * y - w * z),       1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z + w * x),       0.0,
      2.0 * (x * z + w * y),       2.0 * (y * z - w * x),       1.0 - 2.0 * (x * x + y * y), 0.0,
      t.x, t.y, t.z, 1.0);
  }

  // (A "soft-tissue pressure" offset used to live here: it pushed the skin out
  // along the normal by up to ~7 cm inside hard-edged boxes such as z < -0.14,
  // scaled by how far the pelvis had dropped. A box edge on the skin is a step,
  // and it showed as a straight cliff across the back in every crouched pose
  // (sit, lie, run). Removed rather than softened: the dual-quaternion skin
  // already keeps volume at a bend, which is what it was faking.)
`;

const UNDERCOAT_VS = `
  ${SKIN_HELPER_GLSL}
  varying vec3 vObjPos;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying vec3 vVColor;
  void main() {
    vObjPos = position;
    vVColor = color;
    mat4 sm = getSkinMatrix();
    vec3 sn = normalize(mat3(sm) * normal);
    vec3 sp3 = (sm * vec4(position, 1.0)).xyz;
    vec4 wp = modelMatrix * vec4(sp3, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(mat3(modelMatrix) * sn);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const UNDERCOAT_FS = `
  uniform int uCoatType;
  uniform int uPoseMode;
  uniform vec3 uHeadOffset;
  uniform float uHeadScale;
  uniform vec3 uKeyDir;
  uniform vec3 uKeyColor;
  uniform vec3 uRimDir;
  uniform vec3 uRimColor;
  uniform vec3 uFillColor;
  varying vec3 vObjPos;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying vec3 vVColor;
  ${COAT_GENETICS_GLSL}

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uKeyDir);
    vec3 R = normalize(uRimDir);

    // Fine brushed-velvet micro-hair texture on undercoat (eliminates smooth plastic shine!)
    float microHair = sin(vObjPos.x * 240.0 + sin(vObjPos.y * 90.0) * 2.5) * cos(vObjPos.y * 190.0 + vObjPos.z * 160.0);
    vec3 coat = evalCoatColor(vObjPos, 0.58, 0.5 + microHair * 0.14, uCoatType, uHeadOffset, uHeadScale, uPoseMode);
    float earPinkMask = clamp((vVColor.r - vVColor.g) * 4.0, 0.0, 1.0);
    // A membrane, not a plastic insert. At (0.86, 0.60, 0.58) at full mask the
    // cup lit up as bright salmon against a copper coat; the mucosal rose is
    // darker and keeps 18 % of the surrounding coat so it sits in the fur.
    vec3 albedo = mix(coat * 0.94, vec3(0.66, 0.44, 0.43), earPinkMask * 0.82);

    // Zero-clipping exposed hairless moist feline "ω" upper lip margin + soft pink lower lip cushion!
    float hy = (vObjPos.y - uHeadOffset.y) / uHeadScale;
    float hz = (vObjPos.z - uHeadOffset.z) / uHeadScale;
    float ax = abs(vObjPos.x) / uHeadScale;
    float philLine = smoothstep(0.34, 0.385, hz) * smoothstep(0.010, 0.002, ax) * smoothstep(-0.044, -0.060, hy) * smoothstep(-0.116, -0.095, hy);
    float omegaY = -0.112 - 0.010 * sin(clamp(ax / 0.088, 0.0, 1.0) * 3.14159);
    float lipMask = smoothstep(0.30, 0.355, hz) * smoothstep(0.096, 0.070, ax) * smoothstep(0.013, 0.003, abs(hy - omegaY));
    // Soft exposed hairless pink lower lip cushion right under the central "ω" dip
    float lowerLipMask = smoothstep(0.32, 0.365, hz) * smoothstep(0.042, 0.015, ax)
                       * smoothstep(-0.110, -0.120, hy) * smoothstep(-0.136, -0.124, hy);

    // Blend continuous hairless moist dark-rose lip margin & soft rose-pink lower lip (ZERO mesh clipping!)
    albedo = mix(albedo, vec3(0.84, 0.56, 0.54), lowerLipMask * 0.85);
    albedo = mix(albedo, vec3(0.24, 0.14, 0.14), clamp(lipMask * 0.88 + philLine * 0.52, 0.0, 1.0));

    float diff = max(0.0, (dot(N, L) + 0.55) / 1.55);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
    vec3 rim = uRimColor * fresnel * max(0.0, dot(N, R) * 0.5 + 0.5) * 0.42;
    vec3 H = normalize(L + V);
    float lipSpec = pow(max(dot(N, H), 0.0), 28.0) * clamp(lipMask + lowerLipMask, 0.0, 1.0) * 0.28;
    vec3 color = albedo * (uFillColor * 0.56 + uKeyColor * diff * 1.08) + rim + uKeyColor * lipSpec;
    gl_FragColor = vec4(color, 1.0);
  }
`;

function makeIdentityBoneArray() {
  const arr = [];
  for (let i = 0; i < BONE_COUNT; i++) arr.push(new THREE.Matrix4());
  return arr;
}

function makeDefaultPressure() { return [new THREE.Vector4(0,0,0,0), new THREE.Vector4(0,0,0,0)]; }

export function createSkinnedClayMaterial(boneMatrices = null, jointPressure = null) {
  return new THREE.ShaderMaterial({
    vertexShader: UNDERCOAT_VS,
    fragmentShader: `
      uniform vec3 uKeyDir;
      varying vec3 vNormal;
      varying vec3 vVColor;
      void main() {
        vec3 N = normalize(vNormal);
        float diff = max(0.0, (dot(N, normalize(uKeyDir)) + 0.45) / 1.45);
        vec3 col = vec3(0.64, 0.67, 0.71) * vVColor * (0.38 + diff * 0.85);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    vertexColors: true,
    uniforms: {
      uUseSkinning: { value: boneMatrices ? 1 : 0 },
      uBoneMatrices: { value: boneMatrices || makeIdentityBoneArray() },
      uJointPressure: { value: jointPressure || makeDefaultPressure() },
      uKeyDir: { value: new THREE.Vector3(0.65, 0.72, 0.55).normalize() }
    }
  });
}

export function createVelvetUndercoatMaterial(boneMatrices = null, jointPressure = null) {
  return new THREE.ShaderMaterial({
    vertexShader: UNDERCOAT_VS,
    fragmentShader: UNDERCOAT_FS,
    vertexColors: true,
    // DEPTH BIAS. Every fur blade starts exactly on this surface, so its base
    // quad is coplanar with it and the two fight for the depth buffer. Because
    // they are coplanar the winner depends on rounding, which changes as the cat
    // moves — the fur pops in and out instead of staying put. Pushing the
    // undercoat a hair away from the eye makes the blades win every time.
    polygonOffset: true,
    polygonOffsetFactor: 1.0,
    polygonOffsetUnits: 1.0,
    uniforms: {
      uUseSkinning: { value: boneMatrices ? 1 : 0 },
      uBoneMatrices: { value: boneMatrices || makeIdentityBoneArray() },
      uJointPressure: { value: jointPressure || makeDefaultPressure() },
      uCoatType: { value: 0 },
      uPoseMode: { value: getActiveFelinePose().modeInt },
      uHeadOffset: { value: new THREE.Vector3(HEAD_OFFSET.x, HEAD_OFFSET.y, HEAD_OFFSET.z) },
      uHeadScale: { value: getActiveFelinePose().headScale || 1.0 },
      uKeyDir: { value: new THREE.Vector3(0.65, 0.72, 0.55).normalize() },
      uKeyColor: { value: new THREE.Color(0xfff4e4) },
      uRimDir: { value: new THREE.Vector3(-0.7, 0.55, -0.85).normalize() },
      uRimColor: { value: new THREE.Color(0xffc985) },
      uFillColor: { value: new THREE.Color(0x95b6db) }
    }
  });
}

// 2. Silky Plush 3D Guard-Hair Shader (Zero cubic-grid clumping, sleek facial lay, warm multiple scattering!)
const STRAND_VS = `
  ${SKIN_HELPER_GLSL}
  attribute vec3 aRootPos;
  attribute vec3 aRootNorm;
  attribute vec3 aFlowDir;
  attribute float aLength;
  attribute float aSeed;

  uniform float uFurScale;
  uniform float uSoftFlow;

  varying float vT;
  varying float vU;
  varying float vSeed;
  varying vec3 vWorldPos;
  varying vec3 vObjRoot;
  varying vec3 vTangent;
  varying vec3 vNormal;

  void main() {
    float t = uv.y;
    vT = t;
    vU = uv.x;
    vSeed = aSeed;
    vObjRoot = aRootPos;

    mat4 sm = getSkinMatrix();
    mat3 sm3 = mat3(sm);
    vec3 sNorm = normalize(sm3 * aRootNorm);
    vec3 sRoot = (sm * vec4(aRootPos, 1.0)).xyz;
    vec3 sFlow = normalize(sm3 * aFlowDir);

    float len = aLength * uFurScale;
    // WIDTH FOLLOWS LENGTH. The 0.0036 floor made every blade at least 1.2 mm
    // wide in life, which is right for 15 mm body guard hair and wrong for the
    // 4-7 mm hair of the face: a muzzle strand came out only 3x longer than wide,
    // a stubby triangle, and the face read as shards. The cap keeps body fur
    // (length 0.046 -> width 0.0046) exactly as it was.
    float width = min(0.0036 + 0.0022 * aLength * 10.0, 0.0008 + 0.16 * aLength) * (1.0 - t * 0.94);

    float waveX = sin(aRootPos.y * 19.0 + aRootPos.z * 14.0) * 0.14 * uSoftFlow;
    float waveY = cos(aRootPos.x * 18.0 - aRootPos.z * 13.0) * 0.10 * uSoftFlow;
    vec3 organicFlow = normalize(sFlow + vec3(waveX, -0.26 * t + waveY, -0.10 * t));

    // LIFT THE ROOT OFF THE SKIN. spineOffset is zero at t = 0, so every blade
    // began exactly coplanar with the undercoat mesh and the base quad z-fought
    // it. The coplanar band is widest where the fur is shortest — around the ear
    // base — and it flickers in and out as the cat moves rather than sitting
    // still. 0.0016 world ≈ 0.5 mm in life: invisible in the silhouette, decisive
    // for the depth test (the undercoat also carries a polygonOffset for the same
    // reason, see createVelvetUndercoatMaterial).
    // ROOT RISE FOLLOWS LENGTH. Every strand left the skin along the normal for
    // its first 24 % before bending into the comb. On 15 mm body hair that is a
    // soft loft; on 5 mm face hair it is a bristle standing straight up, and the
    // whole face looked spiky. Short hair lies down almost from the root.
    float rise = clamp(aLength / 0.046, 0.25, 1.0);
    vec3 spineOffset = mix(sNorm, organicFlow, smoothstep(0.0, 0.24 * rise, t)) * (len * t)
                     + sNorm * 0.0016;

    vec3 tangent = normalize(mix(sNorm, organicFlow, clamp(t + 0.25 + 0.5 * (1.0 - rise), 0.0, 1.0)));
    vec3 sideRef = abs(tangent.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 side = normalize(cross(tangent, sideRef));
    float ang = aSeed * 6.28318;
    vec3 side2 = normalize(cross(tangent, side));
    vec3 bladeSide = side * cos(ang) + side2 * sin(ang);

    vec3 localPos = sRoot + spineOffset + bladeSide * (position.x * width);
    vec4 wp = modelMatrix * vec4(localPos, 1.0);
    vWorldPos = wp.xyz;
    vTangent = normalize(mat3(modelMatrix) * tangent);
    vNormal = normalize(mat3(modelMatrix) * sNorm);

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const STRAND_FS = `
  uniform int uCoatType;
  uniform int uPoseMode;
  uniform vec3 uHeadOffset;
  uniform float uHeadScale;
  uniform vec3 uKeyDir;
  uniform vec3 uKeyColor;
  uniform vec3 uRimDir;
  uniform vec3 uRimColor;
  uniform vec3 uFillColor;

  varying float vT;
  varying float vU;
  varying float vSeed;
  varying vec3 vWorldPos;
  varying vec3 vObjRoot;
  varying vec3 vTangent;
  varying vec3 vNormal;
  ${COAT_GENETICS_GLSL}

  void main() {
    // Soft feathered hair-tip silhouette
    float edgeDist = abs(vU - 0.5) * 2.0;
    if (edgeDist > (1.0 - vT * 0.25)) discard;

    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uKeyDir);
    vec3 R = normalize(uRimDir);
    vec3 N = normalize(vNormal);
    vec3 T = normalize(vTangent);

    vec3 albedo = evalCoatColor(vObjRoot, vT, vSeed, uCoatType, uHeadOffset, uHeadScale, uPoseMode);

    // Warm plush multiple-scattering AO (soft 0.68..1.0 — zero muddy dark roots!)
    float luma = dot(albedo, vec3(0.3, 0.59, 0.11));
    float rootAO = mix(mix(0.76, 0.93, smoothstep(0.55, 0.88, luma)), 1.05, smoothstep(0.0, 0.75, vT));
    float groundAO = mix(0.72, 1.0, smoothstep(0.0, 0.16, vObjRoot.y));
    float diff = max(0.0, (dot(N, L) + 0.58) / 1.58);

    // Silky Kajiya-Kay dual-lobe sheen
    vec3 H = normalize(L + V);
    float TdotH = dot(T, H);
    float sinTH = sqrt(max(0.0, 1.0 - TdotH * TdotH));
    float spec = pow(sinTH, 32.0) * 0.22 * vT;

    // Warm golden backlit fur halo
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6);
    float rimWrap = max(0.0, dot(N, R) * 0.5 + 0.5);
    vec3 rimGlow = uRimColor * fresnel * rimWrap * (0.20 + 0.85 * vT) * 0.78;

    vec3 color = albedo * (uFillColor * 0.56 + uKeyColor * diff * 1.12) * rootAO * groundAO
               + uKeyColor * spec + rimGlow;
    gl_FragColor = vec4(color, 1.0);
  }
`;

export function buildProceduralFurSystem(baseGeometry, strandCount = 120000, boneMatrices = null, jointPressure = null) {
  const posAttr = baseGeometry.attributes.position;
  const normAttr = baseGeometry.attributes.normal;
  const indexAttr = baseGeometry.index;
  const triCount = indexAttr.count / 3;

  // The base mesh already carries its own skinning. A strand root has to reuse
  // exactly that skinning rather than sample the weight field again — see the
  // long note in the placement loop.
  const srcIdxAttr = baseGeometry.attributes.aSkinIndex;
  const srcWgtAttr = baseGeometry.attributes.aSkinWeight;
  const srcIdx = srcIdxAttr ? srcIdxAttr.array : null;
  const srcWgt = srcWgtAttr ? srcWgtAttr.array : null;

  const cdf = new Float32Array(triCount);
  let totalWeight = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), cross = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr.getX(t * 3), i1 = indexAttr.getX(t * 3 + 1), i2 = indexAttr.getX(t * 3 + 2);
    a.fromBufferAttribute(posAttr, i0);
    b.fromBufferAttribute(posAttr, i1);
    c.fromBufferAttribute(posAttr, i2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    cross.crossVectors(ab, ac);
    const area = cross.length() * 0.5;
    const my = (a.y + b.y + c.y) / 3.0;
    const mz = (a.z + b.z + c.z) / 3.0;
    // The face carries the finest, shortest hair, so it needs the most strands
    // per area to cover the skin: front of the head 4x, rest of the head 2.5x.
    const inHead = my > HEAD_OFFSET.y - 0.24 && mz > HEAD_OFFSET.z - 0.38;
    const headBoost = inHead ? (mz > HEAD_OFFSET.z ? 4.0 : 2.5) : 1.0;
    totalWeight += area * headBoost;
    cdf[t] = totalWeight;
  }

  const bladeGeo = new THREE.PlaneGeometry(1.0, 1.0, 1, 3);
  bladeGeo.translate(0, 0.5, 0);

  const rootPos = new Float32Array(strandCount * 3);
  const rootNorm = new Float32Array(strandCount * 3);
  const flowDir = new Float32Array(strandCount * 3);
  const lengths = new Float32Array(strandCount);
  const seeds = new Float32Array(strandCount);
  const skinIdx = new Float32Array(strandCount * 4);
  const skinWgt = new Float32Array(strandCount * 4);
  const useSkin = !!boneMatrices;

  // Scratch for blending the base mesh's skinning at a strand root. Kept outside
  // the loop so placing 220 000 strands allocates nothing.
  const wAcc = new Map();
  const wPairs = [];
  const bV = [0, 0, 0], bW = [0, 0, 0];

  let placed = 0, attempts = 0;
  const maxAttempts = strandCount * 3;
  let rng = 133791;
  const rand = () => { rng = (rng * 16807) % 2147483647; return (rng - 1) / 2147483646; };

  while (placed < strandCount && attempts < maxAttempts) {
    attempts++;
    const rW = rand() * totalWeight;
    let lo = 0, hi = triCount - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid] < rW) lo = mid + 1; else hi = mid;
    }

    const i0 = indexAttr.getX(lo * 3), i1 = indexAttr.getX(lo * 3 + 1), i2 = indexAttr.getX(lo * 3 + 2);
    let r1 = rand(), r2 = rand();
    if (r1 + r2 > 1.0) { r1 = 1.0 - r1; r2 = 1.0 - r2; }
    const r0 = 1.0 - r1 - r2;

    const px = posAttr.getX(i0) * r0 + posAttr.getX(i1) * r1 + posAttr.getX(i2) * r2;
    const py = posAttr.getY(i0) * r0 + posAttr.getY(i1) * r1 + posAttr.getY(i2) * r2;
    const pz = posAttr.getZ(i0) * r0 + posAttr.getZ(i1) * r1 + posAttr.getZ(i2) * r2;

    let nx = normAttr.getX(i0) * r0 + normAttr.getX(i1) * r1 + normAttr.getX(i2) * r2;
    let ny = normAttr.getY(i0) * r0 + normAttr.getY(i1) * r1 + normAttr.getY(i2) * r2;
    let nz = normAttr.getZ(i0) * r0 + normAttr.getZ(i1) * r1 + normAttr.getZ(i2) * r2;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen; ny /= nLen; nz /= nLen;

    const info = getFelineGroomInfo(px, py, pz, nx, ny, nz);
    if (info.density <= 0 || rand() > info.density) continue;

    // Sleek anatomical tangent combing direction
    let fx = px * 0.45, fy = -0.88, fz = -0.45;
    if (info.zone === 'leg' || info.zone === 'paw') { fx = 0.0; fy = -0.96; fz = 0.22; }
    else if (info.zone === 'tail') { if (getActiveFelinePose().modeInt === 1) { fx = 0.0; fy = 0.88; fz = -0.35; } else { fx = -pz * 0.7; fy = -0.22; fz = px * 0.7; } }

    // HEAD COMB: blend muzzle -> cheek -> crown, do not switch between them.
    // These used to be `else if` arms, so the comb snapped by ~50 degrees and the
    // length by 42 % across the straight line at ax 0.15 — a seam on the side of
    // the face that slides as the head turns. The sculpt now returns the same
    // smooth weights it used for the length, so the two cannot disagree.
    if (info.wCrown !== undefined) {
      const wc = info.wCrown, wm = info.wMuzzle, wk = info.wCheek;
      fx = (px * 0.40) * wc + (px * 1.3) * wm + (Math.sign(px) || 1) * 0.95 * wk;
      fy = 0.22 * wc + (-0.10) * wm + (-0.32) * wk;
      fz = (-0.90) * wc + (-0.72) * wm + (-0.58) * wk;
      const hl = Math.hypot(fx, fy, fz) || 1;
      fx /= hl; fy /= hl; fz /= hl;
    }

    // EARS BLEND INTO THE COAT, they do not switch it. This used to be a separate
    // `ear_outer` zone whose comb was 50 degrees away from the crown it touched,
    // with a hard boundary between them — a line across the skull along which the
    // fur reversed direction. Now the ear's own sweep is mixed in by the sculpt's
    // ear mask, so there is no edge left to see however the head moves.
    const em = info.earMask || 0;
    if (em > 0) {
      const sx = Math.sign(px) || 1;
      fx = fx * (1 - em) + sx * 0.22 * em;
      fy = fy * (1 - em) + 0.55 * em;
      fz = fz * (1 - em) - 0.30 * em;
    }

    // Project cleanly onto tangent plane with low outward loft (0.14) for plush velvety lay!
    const dot = fx * nx + fy * ny + fz * nz;
    fx = fx - nx * dot + nx * 0.06;
    fy = fy - ny * dot + ny * 0.06;
    fz = fz - nz * dot + nz * 0.06;
    const fLen = Math.hypot(fx, fy, fz) || 1;

    rootPos[placed * 3] = px; rootPos[placed * 3 + 1] = py; rootPos[placed * 3 + 2] = pz;
    rootNorm[placed * 3] = nx; rootNorm[placed * 3 + 1] = ny; rootNorm[placed * 3 + 2] = nz;
    flowDir[placed * 3] = fx / fLen; flowDir[placed * 3 + 1] = fy / fLen; flowDir[placed * 3 + 2] = fz / fLen;
    lengths[placed] = info.length * (0.84 + rand() * 0.32);
    seeds[placed] = rand();
    if (useSkin) {
      if (srcIdx && srcWgt) {
        // ROOT WEIGHTS COME FROM THE TRIANGLE, NOT FROM THE WEIGHT FIELD.
        //
        // The surface you see at this point is the barycentric blend of the three
        // SKINNED vertices. The old code re-sampled computeFelineSkinWeights at
        // the root, which is a different function of position and only agrees
        // with the surface by luck. Around the ear base the head->ear blend runs
        // from 0 to 1 across one or two triangles, so the two answers part
        // company there by a large fraction of a bone — and the whole ear-base
        // band is exactly the ring the user reports.
        //
        // At rest every bone matrix is identity, so both answers put the root in
        // the same place and nothing shows. The moment a bone rotates the strand
        // sinks below the skin in that band, the pale undercoat comes through,
        // and the ring appears — which is why it is invisible in the standing
        // pose and only shows up once the cat moves. Blending the vertices' own
        // weights makes the root match the surface by construction at any pose.
        wAcc.clear();
        bV[0] = i0; bV[1] = i1; bV[2] = i2;
        bW[0] = r0; bW[1] = r1; bW[2] = r2;
        for (let j = 0; j < 3; j++) {
          const vi = bV[j], bw0 = bW[j];
          if (bw0 <= 0) continue;
          const base = vi * 4;
          for (let k = 0; k < 4; k++) {
            const w = srcWgt[base + k] * bw0;
            if (w > 0) {
              const bone = srcIdx[base + k];
              wAcc.set(bone, (wAcc.get(bone) || 0) + w);
            }
          }
        }
        wPairs.length = 0;
        for (const e of wAcc) wPairs.push(e);
        wPairs.sort((x, y) => y[1] - x[1]);
        const keep = Math.min(4, wPairs.length);
        let sum = 0;
        for (let k = 0; k < keep; k++) sum += wPairs[k][1];
        if (sum <= 1e-6) {
          computeFelineSkinWeights(px, py, pz, skinIdx, skinWgt, placed * 4);
        } else {
          const o = placed * 4;
          for (let k = 0; k < 4; k++) {
            if (k < keep) { skinIdx[o + k] = wPairs[k][0]; skinWgt[o + k] = wPairs[k][1] / sum; }
            else { skinIdx[o + k] = 0; skinWgt[o + k] = 0; }
          }
        }
      } else {
        computeFelineSkinWeights(px, py, pz, skinIdx, skinWgt, placed * 4);
      }
    } else {
      skinWgt[placed * 4] = 1.0;
    }
    placed++;
  }

  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.index = bladeGeo.index;
  instGeo.attributes.position = bladeGeo.attributes.position;
  instGeo.attributes.uv = bladeGeo.attributes.uv;
  instGeo.setAttribute('aRootPos', new THREE.InstancedBufferAttribute(rootPos.subarray(0, placed * 3), 3));
  instGeo.setAttribute('aRootNorm', new THREE.InstancedBufferAttribute(rootNorm.subarray(0, placed * 3), 3));
  instGeo.setAttribute('aFlowDir', new THREE.InstancedBufferAttribute(flowDir.subarray(0, placed * 3), 3));
  instGeo.setAttribute('aLength', new THREE.InstancedBufferAttribute(lengths.subarray(0, placed), 1));
  instGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds.subarray(0, placed), 1));
  instGeo.setAttribute('aSkinIndex', new THREE.InstancedBufferAttribute(skinIdx.subarray(0, placed * 4), 4));
  instGeo.setAttribute('aSkinWeight', new THREE.InstancedBufferAttribute(skinWgt.subarray(0, placed * 4), 4));
  instGeo.instanceCount = placed;

  const furMat = new THREE.ShaderMaterial({
    vertexShader: STRAND_VS,
    fragmentShader: STRAND_FS,
    uniforms: {
      uUseSkinning: { value: boneMatrices ? 1 : 0 },
      uBoneMatrices: { value: boneMatrices || makeIdentityBoneArray() },
      uJointPressure: { value: jointPressure || makeDefaultPressure() },
      uFurScale: { value: 1.0 },
      uSoftFlow: { value: 0.45 },
      uCoatType: { value: 0 },
      uPoseMode: { value: getActiveFelinePose().modeInt },
      uHeadOffset: { value: new THREE.Vector3(HEAD_OFFSET.x, HEAD_OFFSET.y, HEAD_OFFSET.z) },
      uHeadScale: { value: getActiveFelinePose().headScale || 1.0 },
      uKeyDir: { value: new THREE.Vector3(0.65, 0.72, 0.55).normalize() },
      uKeyColor: { value: new THREE.Color(0xfff4e4) },
      uRimDir: { value: new THREE.Vector3(-0.7, 0.55, -0.85).normalize() },
      uRimColor: { value: new THREE.Color(0xffc985) },
      uFillColor: { value: new THREE.Color(0x95b6db) }
    },
    side: THREE.DoubleSide
  });

  const mesh = new THREE.Mesh(instGeo, furMat);
  mesh.frustumCulled = false;
  return { mesh, material: furMat, count: placed, maxCount: placed };
}
