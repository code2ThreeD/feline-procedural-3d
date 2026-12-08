/**
 * organs/feline-organs.js
 * V0.5 Photo-Matched Organs:
 * - Compact recessed dual-layer eyes nested cleanly inside the smooth orbital sockets
 * - Thin natural dark palpebral eye-rim hugging the cornea cleanly (zero protruding eyelid caps!)
 * - Compact wet cobblestone pink-terracotta rhinarium with TRUE CONCAVE carved comma nostrils
 * - Whiskers & soft inner-ear furnishings aligned to verified V0.5 head geometry
 */
import { HEAD_OFFSET, getActiveFelinePose } from '../anatomy/feline-bust-sdf.js';

export function createIrisTexture(pupilWidth = 0.24, hueMode = 'amber') {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2, cy = size / 2, r = size * 0.48;

  const grad = ctx.createRadialGradient(cx, cy, r * 0.12, cx, cy, r);
  if (hueMode === 'emerald') {
    grad.addColorStop(0.0, '#c8a63c');
    grad.addColorStop(0.35, '#72b043');
    grad.addColorStop(0.80, '#2d6a34');
    grad.addColorStop(1.0, '#0d1f12');
  } else {
    // Ginger tabbies carry a deep copper-gold iris: warm gold at the collarette,
    // darkening to bronze at the limbus. The old ramp ended in olive (#876314)
    // and, under the white cornea film, rendered as pale yellow-green.
    grad.addColorStop(0.0, '#f4b83c');
    grad.addColorStop(0.40, '#e09a22');
    grad.addColorStop(0.80, '#a5620f');
    grad.addColorStop(1.0, '#2b1705');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 460; i++) {
    const ang = (i / 460) * Math.PI * 2 + (Math.random() - 0.5) * 0.04;
    const r0 = r * (0.14 + Math.random() * 0.16);
    const r1 = r * (0.72 + Math.random() * 0.24);
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255, 240, 175, 0.26)' : 'rgba(35, 25, 8, 0.24)';
    ctx.lineWidth = 0.8 + Math.random() * 1.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
    ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
    ctx.stroke();
  }

  // Limbal ring: the dark edge of the iris that gives a cat's eye its depth.
  const limb = ctx.createRadialGradient(cx, cy, r * 0.80, cx, cy, r);
  limb.addColorStop(0.0, 'rgba(14, 9, 4, 0.0)');
  limb.addColorStop(0.55, 'rgba(14, 9, 4, 0.55)');
  limb.addColorStop(1.0, 'rgba(8, 5, 2, 0.96)');
  ctx.fillStyle = limb;
  ctx.fillRect(0, 0, size, size);

  const pw = Math.max(0.08, Math.min(0.72, pupilWidth)) * r * 0.72;
  const ph = r * 0.74;
  ctx.fillStyle = '#030304';
  ctx.beginPath();
  ctx.moveTo(cx, cy - ph);
  ctx.quadraticCurveTo(cx + pw * 1.35, cy, cx, cy + ph);
  ctx.quadraticCurveTo(cx - pw * 1.35, cy, cx, cy - ph);
  ctx.fill();

  // Soft natural upper-eyelid cast shadow across top crescent of iris (huge realism boost!)
  const lidShadow = ctx.createLinearGradient(0, cy - r, 0, cy - r * 0.05);
  lidShadow.addColorStop(0.0, 'rgba(8, 6, 4, 0.72)');
  lidShadow.addColorStop(0.45, 'rgba(10, 8, 5, 0.28)');
  lidShadow.addColorStop(1.0, 'rgba(10, 8, 5, 0.0)');
  ctx.fillStyle = lidShadow;
  ctx.fillRect(0, 0, size, size * 0.55);

  const tex = new THREE.CanvasTexture(c);
  tex.encoding = THREE.sRGBEncoding;
  return tex;
}

function createNoseTextures() {
  const size = 256;
  const bumpC = document.createElement('canvas');
  bumpC.width = size; bumpC.height = size;
  const bCtx = bumpC.getContext('2d');
  bCtx.fillStyle = '#383838';
  bCtx.fillRect(0, 0, size, size);

  const colC = document.createElement('canvas');
  colC.width = size; colC.height = size;
  const cCtx = colC.getContext('2d');
  const cg = cCtx.createRadialGradient(size * 0.5, size * 0.48, size * 0.08, size * 0.5, size * 0.5, size * 0.52);
  cg.addColorStop(0.0, '#e3968c');
  cg.addColorStop(0.70, '#c4746a');
  cg.addColorStop(0.92, '#734039');
  cg.addColorStop(1.0, '#3a201d');
  cCtx.fillStyle = cg;
  cCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const rad = 1.4 + Math.random() * 2.0;
    const g = bCtx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, '#f5f5f5');
    g.addColorStop(1, '#282828');
    bCtx.fillStyle = g;
    bCtx.beginPath();
    bCtx.arc(x, y, rad, 0, Math.PI * 2);
    bCtx.fill();
  }

  const colTex = new THREE.CanvasTexture(colC);
  colTex.encoding = THREE.sRGBEncoding;
  return { colorMap: colTex, bumpMap: new THREE.CanvasTexture(bumpC) };
}

export function buildFelineOrgans(initialPupil = 0.24) {
  const group = new THREE.Group();
  group.position.set(HEAD_OFFSET.x, HEAD_OFFSET.y, HEAD_OFFSET.z);
  group.scale.setScalar(getActiveFelinePose().headScale || 1.0);

  // === 1. COMPACT RECESSED DUAL-LAYER EYES (Nested cleanly inside SDF orbit!) ===
  const irisTex = createIrisTexture(initialPupil, 'amber');
  const irisMat = new THREE.MeshStandardMaterial({ map: irisTex, roughness: 0.18, metalness: 0.05 });
  const corneaMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.015, metalness: 0.0,
    // A cornea is clear: it should add a highlight, not a milky film. At 26 %
    // white with a 2.5x environment it bleached the iris to pale yellow-green.
    clearcoat: 1.0, clearcoatRoughness: 0.01, transparent: true, opacity: 0.08, envMapIntensity: 1.0
  });
  const lidRimMat = new THREE.MeshStandardMaterial({ color: 0x1a1311, roughness: 0.30, metalness: 0.02 });

  const caruncleMat = new THREE.MeshStandardMaterial({
    color: 0x331917, roughness: 0.22, metalness: 0.02
  });

  // Soft-feathered studio window catchlight texture (no harsh square edges at macro zoom!)
  const clCanvas = document.createElement('canvas');
  clCanvas.width = 64; clCanvas.height = 64;
  const clCtx = clCanvas.getContext('2d');
  const clG = clCtx.createRadialGradient(32, 32, 4, 32, 32, 28);
  clG.addColorStop(0.0, 'rgba(255, 253, 246, 0.92)');
  clG.addColorStop(0.55, 'rgba(255, 250, 240, 0.65)');
  clG.addColorStop(1.0, 'rgba(255, 250, 240, 0.0)');
  clCtx.fillStyle = clG;
  clCtx.fillRect(0, 0, 64, 64);
  const catchlightMat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(clCanvas), transparent: true, depthWrite: false
  });

  [-1, 1].forEach((side) => {
    const eyePivot = new THREE.Group();
    // Matches the orbital socket in evalHeadLocal (cut centred at hz 0.266) and
    // the `eye` groom zone. The whole set of face coordinates moves together.
    eyePivot.position.set(side * 0.124, 0.034, 0.245);
    eyePivot.rotation.y = side * 0.24;
    eyePivot.rotation.z = side * 0.14;

    const irisGeo = new THREE.SphereGeometry(0.056, 28, 22);
    const pos = irisGeo.attributes.position;
    const uv = irisGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i,
        Math.max(0, Math.min(1, 0.5 + pos.getX(i) / 0.104)),
        Math.max(0, Math.min(1, 0.5 + pos.getY(i) / 0.104)));
    }
    const irisMesh = new THREE.Mesh(irisGeo, irisMat);

    const corneaGeo = new THREE.SphereGeometry(0.0585, 28, 22);
    corneaGeo.scale(1.0, 1.0, 1.05);
    const corneaMesh = new THREE.Mesh(corneaGeo, corneaMat);

    // Crisp, unbroken thin dark feline palpebral eyeliner seated right at the fur-to-cornea rim
    // The dark lid margin is the single strongest line in a cat's face. At a
    // 0.0031 tube it was ~0.5 mm in life and vanished at any normal distance, so
    // the eyes read rimless and bulging. 0.0068 on a slightly wider ring frames
    // the cornea instead of lying on it.
    const rimGeo = new THREE.TorusGeometry(0.0570, 0.0068, 8, 40);
    const rPos = rimGeo.attributes.position;
    for (let i = 0; i < rPos.count; i++) {
      const rx = rPos.getX(i), ry = rPos.getY(i), rz = rPos.getZ(i);
      const corner = Math.min(1.0, Math.abs(rx) / 0.055);
      const almondScaleY = 0.77 * (1.0 - corner * corner * 0.44);
      const isInner = (rx * side) < 0 ? 1.0 : 0.0;
      const innerDip = isInner * corner * corner * 0.011;
      rPos.setXYZ(i, rx * 1.05, ry * almondScaleY - innerDip, rz + (1.0 - corner * corner) * 0.019 + 0.003);
    }
    rimGeo.computeVertexNormals();
    const rimMesh = new THREE.Mesh(rimGeo, lidRimMat);

    // Sleek, recessed dark-rose medial conjunctiva tucked cleanly INSIDE inner corner (zero pimple!)
    const caruncle = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), caruncleMat);
    caruncle.scale.set(0.85, 0.52, 0.42);
    caruncle.position.set(-side * 0.044, -0.011, 0.012);

    // Soft-feathered primary window catchlight + tiny lower-opposite secondary reflection
    const catch1 = new THREE.Mesh(new THREE.PlaneGeometry(0.020, 0.016), catchlightMat);
    catch1.position.set(0.016, 0.014, 0.0585);
    catch1.rotation.set(-0.22, 0.25, 0.12);

    const catch2 = new THREE.Mesh(new THREE.PlaneGeometry(0.008, 0.008), catchlightMat);
    catch2.position.set(-0.014, -0.015, 0.0580);
    catch2.rotation.set(0.20, -0.22, 0.0);

    eyePivot.add(irisMesh, corneaMesh, rimMesh, caruncle, catch1, catch2);
    group.add(eyePivot);
  });

  // === 2. COMPACT WET COBBLESTONE NOSE WITH TRUE CONCAVE CARVED NOSTRILS ===
  const noseTex = createNoseTextures();
  const noseMat = new THREE.MeshPhysicalMaterial({
    map: noseTex.colorMap,
    bumpMap: noseTex.bumpMap,
    bumpScale: 0.0055,
    roughness: 0.24,
    metalness: 0.0,
    clearcoat: 0.88,
    clearcoatRoughness: 0.14,
    vertexColors: true
  });

  const noseGeo = new THREE.SphereGeometry(1, 44, 34);
  const nPos = noseGeo.attributes.position;
  const nUv = noseGeo.attributes.uv;
  const nCol = new Float32Array(nPos.count * 3);

  for (let i = 0; i < nPos.count; i++) {
    let x = nPos.getX(i), y = nPos.getY(i), z = nPos.getZ(i);
    nUv.setXY(i, 0.5 + x * 0.45, 0.5 + y * 0.45);

    let sx = x * 0.045;
    let sy = y * 0.027;
    let sz = z * 0.026;

    if (y > 0.25) sy *= 0.86;
    if (y < 0) {
      const t = Math.min(1, -y);
      sx *= (1.0 - t * 0.65);
      sz *= (1.0 - t * 0.15);
    }

    let shade = 1.0;
    // Delicate central vertical philtrum groove
    if (z > 0 && Math.abs(sx) < 0.009 && y < 0.35) {
      const g = 1.0 - Math.abs(sx) / 0.009;
      sz -= g * g * 0.0045;
      shade *= (1.0 - g * 0.25);
    }

    // TRUE CONCAVE COMMA-SHAPED NOSTRILS carved inward into the front-lower nose!
    if (z > 0.1) {
      const ax = Math.abs(sx);
      const tSlit = Math.max(0, Math.min(1, (ax - 0.012) / 0.017));
      const slitX = 0.012 + tSlit * 0.017;
      const slitY = -0.009 + Math.pow(tSlit, 0.78) * 0.012;
      const dSlit = Math.hypot((ax - slitX) * 1.05, (sy - slitY) * 1.45);
      const slitRad = 0.0092 * (1.0 - tSlit * 0.38);
      if (dSlit < slitRad) {
        const depth = Math.cos((dSlit / slitRad) * Math.PI * 0.5);
        sz -= depth * depth * 0.021;
        sy -= depth * 0.0018;
        shade *= Math.max(0.06, 1.0 - depth * depth * 0.96);
      }
    }

    nPos.setXYZ(i, sx, sy, sz);
    nCol[i * 3] = shade;
    nCol[i * 3 + 1] = shade * (0.94 + 0.06 * shade);
    nCol[i * 3 + 2] = shade * (0.92 + 0.08 * shade);
  }
  noseGeo.setAttribute('color', new THREE.BufferAttribute(nCol, 3));
  noseGeo.computeVertexNormals();

  const noseMesh = new THREE.Mesh(noseGeo, noseMat);
  noseMesh.position.set(0, -0.034, 0.407);
  group.add(noseMesh);

  // === 3. ANATOMICAL WHISKERS, BROW HAIRS & SOFT INNER-EAR FURNISHINGS ===
  const whiskerMat = new THREE.MeshStandardMaterial({
    color: 0xf8f6f0, roughness: 0.22, metalness: 0.04, transparent: true, opacity: 0.85
  });
  const earTuftMat = new THREE.MeshStandardMaterial({
    color: 0xf7f2eb, roughness: 0.55, transparent: true, opacity: 0.68
  });

  const addCurveHair = (pts, rBase, mat = whiskerMat) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 7, rBase, 4, false);
    const p = tube.attributes.position;
    const tPts = curve.getPoints(7);
    for (let ring = 0; ring <= 7; ring++) {
      const taper = 1.0 - (ring / 7) * 0.90;
      const center = tPts[ring];
      for (let v = 0; v < 5; v++) {
        const idx = ring * 5 + v;
        if (idx >= p.count) continue;
        p.setXYZ(idx,
          center.x + (p.getX(idx) - center.x) * taper,
          center.y + (p.getY(idx) - center.y) * taper,
          center.z + (p.getZ(idx) - center.z) * taper);
      }
    }
    tube.computeVertexNormals();
    group.add(new THREE.Mesh(tube, mat));
  };

  [-1, 1].forEach((side) => {
    // Organic radially-fanned delicate mystacial whiskers (thin, graceful downward arc, varied angles!)
    const whiskerSpecs = [
      // [bx, by, bz, len, dyMid, dyEnd, sweepBack]
      [0.052, -0.076, 0.368, 0.24,  0.014, -0.018, 0.08],
      [0.068, -0.074, 0.356, 0.29,  0.018, -0.012, 0.11],
      [0.084, -0.078, 0.340, 0.26,  0.010, -0.024, 0.13],
      [0.050, -0.090, 0.334, 0.28, -0.006, -0.058, 0.09],
      [0.066, -0.089, 0.358, 0.33, -0.008, -0.065, 0.12],
      [0.083, -0.092, 0.344, 0.30, -0.012, -0.072, 0.14],
      [0.056, -0.104, 0.362, 0.25, -0.026, -0.102, 0.09],
      [0.074, -0.106, 0.350, 0.27, -0.032, -0.115, 0.12],
      [0.090, -0.102, 0.334, 0.22, -0.028, -0.105, 0.14]
    ];
    whiskerSpecs.forEach(([ox, oy, oz, len, dyM, dyE, sw]) => {
      const bx = side * ox;
      addCurveHair([
        new THREE.Vector3(bx, oy, oz),
        new THREE.Vector3(bx + side * len * 0.50, oy + dyM, oz - sw * 0.38),
        new THREE.Vector3(bx + side * len, oy + dyE, oz - sw)
      ], 0.00105);
    });

    // Anatomically anchored superciliary (eyebrow) whiskers sprouting directly from the brow pad above inner-mid eye!
    const browSpecs = [
      [0.080, 0.106, 0.292, 0.055, 0.052,  0.036],
      [0.092, 0.112, 0.284, 0.078, 0.062,  0.028],
      [0.105, 0.115, 0.274, 0.095, 0.056,  0.018],
      [0.118, 0.114, 0.262, 0.102, 0.042,  0.006]
    ];
    browSpecs.forEach(([ox, oy, oz, lx, ly, lz]) => {
      const bx = side * ox;
      addCurveHair([
        new THREE.Vector3(bx, oy, oz),
        new THREE.Vector3(bx + side * lx * 0.52, oy + ly * 0.72, oz + lz * 0.65),
        new THREE.Vector3(bx + side * lx, oy + ly, oz + lz)
      ], 0.00095);
    });

    // Soft organic ear-tuft furnishings ONLY near lower-inner ear opening (varied angles, wispy!)
    const tuftSpecs = [
      [0.148, 0.228, 0.054, 0.068,  0.026, 0.032],
      [0.156, 0.244, 0.052, 0.078,  0.016, 0.038],
      [0.164, 0.262, 0.048, 0.072,  0.006, 0.035],
      [0.172, 0.282, 0.045, 0.058, -0.004, 0.030],
      [0.152, 0.236, 0.056, 0.054,  0.036, 0.028]
    ];
    tuftSpecs.forEach(([ox, oy, oz, lx, ly, lz]) => {
      const bx = side * ox;
      addCurveHair([
        new THREE.Vector3(bx, oy, oz),
        new THREE.Vector3(bx + side * lx * 0.55, oy + ly * 0.65, oz + lz * 0.65),
        new THREE.Vector3(bx + side * lx, oy + ly, oz + lz)
      ], 0.0012, earTuftMat);
    });
  });

  // Soft glossy pink feline tongue (hidden unless grooming/licking paw!)
  const tongueGrp = new THREE.Group();
  tongueGrp.position.set(0.0, -0.118, 0.355);
  tongueGrp.visible = false;
  const tongueGeo = new THREE.SphereGeometry(0.022, 14, 12);
  tongueGeo.scale(1.05, 0.36, 1.85);
  tongueGeo.translate(0.0, -0.004, 0.024);
  const tongueMat = new THREE.MeshPhysicalMaterial({
    color: 0xe68a90, roughness: 0.22, metalness: 0.0, clearcoat: 0.72, clearcoatRoughness: 0.18
  });
  const tongueMesh = new THREE.Mesh(tongueGeo, tongueMat);
  tongueGrp.add(tongueMesh);
  group.add(tongueGrp);

  function setTongueOut(amount) {
    const a = Math.max(0, Math.min(1, amount));
    if (a < 0.03) {
      tongueGrp.visible = false;
      return;
    }
    tongueGrp.visible = true;
    tongueGrp.scale.set(0.75 + a * 0.35, 0.8 + a * 0.25, 0.35 + a * 1.15);
    tongueGrp.rotation.x = 0.22 + a * 0.28;
    tongueGrp.rotation.y = 0.14;
  }

  return {
    group,
    setTongueOut,
    updatePupil(dilation, hueMode) {
      const nextTex = createIrisTexture(dilation, hueMode);
      irisMat.map.dispose();
      irisMat.map = nextTex;
      irisMat.needsUpdate = true;
    }
  };
}
