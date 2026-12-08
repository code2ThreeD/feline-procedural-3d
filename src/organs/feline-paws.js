import { getActiveFelinePose } from '../anatomy/feline-bust-sdf.js';
/**
 * organs/feline-paws.js
 * Issue #3 (Rounds 11-15 Polished):
 * - Thick, lofty, plush feline front & hind paws (+45% dorsal arch & toe height — ZERO flat pancakes!)
 * - Soft creamy-white velvet brushed texture + soft inter-digital cleft shading
 * - Dedicated plush white 3D fur tufts wrapping the paw domes & toe tops (eliminates clay/plastic look!)
 * - Grounded pink toe beans & heart-shaped metacarpal pads underneath
 */
function createPawVelvetTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#efe7dc';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const shade = 222 + Math.floor(Math.random() * 28);
    ctx.strokeStyle = `rgba(${shade}, ${shade - 4}, ${shade - 10}, 0.38)`;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 1.5, y + 6 + Math.random() * 9);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.encoding = THREE.sRGBEncoding;
  return tex;
}

function buildPlushToeGeo(rx, ry, rz) {
  const geo = new THREE.SphereGeometry(1, 24, 18);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    let sx = x * rx * (z > 0 ? (1.0 - z * 0.08) : 1.0);
    let sy = y * ry;
    let sz = z * rz;

    // Gentle grounded bottom pad while keeping a proud, lofty arched knuckle top!
    if (sy < -ry * 0.62) sy = -ry * 0.62 + (sy + ry * 0.62) * 0.18;
    if (y > 0) sy += Math.sin(Math.max(0, z) * Math.PI) * ry * 0.14;

    // Subtle retracted claw-sheath dimple
    let ao = 1.0;
    if (z > 0.78 && Math.abs(x) < 0.18 && y > -0.20 && y < 0.24) {
      const d = (1.0 - Math.abs(x) / 0.18) * Math.max(0, (z - 0.78) / 0.22);
      sz -= d * rz * 0.09;
      ao *= (1.0 - d * 0.28);
    }
    const sideAO = 1.0 - Math.pow(Math.abs(x), 2.5) * 0.14;
    const botAO = y < 0 ? (1.0 + y * 0.16) : 1.0;
    const shade = Math.max(0.70, ao * sideAO * botAO);

    pos.setXYZ(i, sx, sy, sz);
    col[i * 3] = shade;
    col[i * 3 + 1] = shade * 0.99;
    col[i * 3 + 2] = shade * 0.97;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

function createAnatomicalPaw(pawMat, padMat, isHind = false) {
  const paw = new THREE.Group();
  const s = isHind ? 0.96 : 1.0;
  const hBoost = isHind ? 1.04 : 1.0; // Proud thick arch on BOTH front AND hind paws (zero pancake!)

  // 1. Lofty, thick dorsal paw arch blending smoothly up into the white ankle/wrist sock
  // THE PAW WAS 1.7x THE WIDTH OF THE LEG. Dome + toes measured 172 mm across
  // against a 90 mm metacarpus, so every paw read as a white ball on a stick —
  // and the ball hid the wrist, which was the other half of the "no ankle" look.
  // 105 mm across on a 60 mm leg is the real cat ratio.
  const domeGeo = new THREE.SphereGeometry(1, 24, 18);
  const dp = domeGeo.attributes.position;
  const dc = new Float32Array(dp.count * 3);
  for (let i = 0; i < dp.count; i++) {
    const rawY = dp.getY(i);
    const topTaper = rawY > 0 ? (1.0 - rawY * 0.22) : 1.0;
    let x = dp.getX(i) * 0.048 * s * topTaper;
    let y = rawY * 0.050 * s * hBoost;
    let z = dp.getZ(i) * 0.058 * s * topTaper;
    if (y < -0.026 * s) y = -0.026 * s;
    dp.setXYZ(i, x, y, z);
    const shade = 0.93 + Math.max(0, rawY) * 0.07;
    dc[i * 3] = shade; dc[i * 3 + 1] = shade * 0.99; dc[i * 3 + 2] = shade * 0.97;
  }
  domeGeo.setAttribute('color', new THREE.BufferAttribute(dc, 3));
  domeGeo.computeVertexNormals();
  const dome = new THREE.Mesh(domeGeo, pawMat);
  dome.position.set(0, 0.030 * s * hBoost, -0.004 * s);
  paw.add(dome);

  // 2. Four thick, lofty, snug plush feline toes (+45% thicker & rounder!)
  const toeLayout = [
    [-0.032, 0.024, 0.026, -0.10, 0.019, 0.026, 0.034],
    [-0.011, 0.026, 0.038, -0.03, 0.020, 0.028, 0.038],
    [ 0.011, 0.026, 0.038,  0.03, 0.020, 0.028, 0.038],
    [ 0.032, 0.024, 0.026,  0.10, 0.019, 0.026, 0.034]
  ];

  toeLayout.forEach(([tx, ty, tz, yaw, rx, ry, rz]) => {
    const tGrp = new THREE.Group();
    tGrp.position.set(tx * s, ty * s * hBoost, tz * s);
    tGrp.rotation.y = yaw;
    tGrp.add(new THREE.Mesh(buildPlushToeGeo(rx * s, ry * s * hBoost, rz * s), pawMat));

    // Plump pink toe bean on underside
    const bean = new THREE.Mesh(new THREE.SphereGeometry(0.011 * s, 10, 8), padMat);
    bean.scale.set(1.0, 0.55, 1.2);
    bean.position.set(0, -0.019 * s * hBoost, 0.004 * s);
    tGrp.add(bean);
    paw.add(tGrp);
  });

  // 3. Central heart-shaped metacarpal pad underneath
  const mainPad = new THREE.Mesh(new THREE.SphereGeometry(0.021 * s, 12, 10), padMat);
  mainPad.scale.set(1.15, 0.42, 0.95);
  mainPad.position.set(0, 0.006 * s, -0.004 * s);
  paw.add(mainPad);

  return paw;
}

export function buildFelinePaws() {
  const group = new THREE.Group();
  const pawTex = createPawVelvetTexture();
  const pawMat = new THREE.MeshStandardMaterial({
    map: pawTex,
    roughness: 0.84,
    metalness: 0.0,
    vertexColors: true
  });
  const padMat = new THREE.MeshPhysicalMaterial({
    color: 0xd48a84, roughness: 0.35, clearcoat: 0.35, clearcoatRoughness: 0.4
  });

  const pose = getActiveFelinePose();
  const fA = pose.paws.front;
  const hA = pose.paws.hind;

  const tuftGeo = new THREE.ConeGeometry(0.0026, 0.017, 3);
  tuftGeo.translate(0, 0.0085, 0);
  const tuftMat = new THREE.MeshStandardMaterial({ color: 0xf2ebe0, roughness: 0.86, metalness: 0.0 });
  const dummy = new THREE.Object3D();
  let rng = 42913;
  const rand = () => { rng = (rng * 16807) % 2147483647; return (rng - 1) / 2147483646; };

  function addLocalPawTufts(pawGrp, s) {
    const cnt = 300;
    const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, cnt);
    for (let i = 0; i < cnt; i++) {
      const ang = rand() * Math.PI * 2;
      const rad = Math.sqrt(rand()) * 0.052 * s;
      const px = Math.cos(ang) * rad;
      const pz = Math.sin(ang) * rad + 0.010;
      const hDome = Math.max(0.014, 0.054 * (1.0 - (rad / (0.060 * s)) ** 2));
      dummy.position.set(px, hDome, pz);
      dummy.rotation.set(1.15 + (rand() - 0.5) * 0.25, (rand() - 0.5) * 0.45, (rand() - 0.5) * 0.25);
      dummy.scale.setScalar(0.75 + rand() * 0.55);
      dummy.updateMatrix();
      tufts.setMatrixAt(i, dummy.matrix);
    }
    tufts.instanceMatrix.needsUpdate = true;
    pawGrp.add(tufts);
  }

  const pawsMap = {};
  [-1, 1].forEach((side) => {
    const fp = createAnatomicalPaw(pawMat, padMat, false);
    addLocalPawTufts(fp, 1.0);
    fp.position.set(side * fA.x, 0.002, fA.z);
    fp.rotation.y = side * fA.yaw;
    group.add(fp);
    pawsMap[side < 0 ? 'fpL' : 'fpR'] = { mesh: fp, worldPos: [side * fA.x, 0.002, fA.z] };

    const hp = createAnatomicalPaw(pawMat, padMat, true);
    addLocalPawTufts(hp, 0.96);
    hp.position.set(side * hA.x, 0.002, hA.z);
    hp.rotation.y = side * hA.yaw;
    group.add(hp);
    pawsMap[side < 0 ? 'hpL' : 'hpR'] = { mesh: hp, worldPos: [side * hA.x, 0.002, hA.z] };
  });

  return { group, pawMat, pawsMap };
}
