/**
 * main.js — V2.0 Pure-Code 27-Bone Skeletal Rigging + Walk / Run / Lick Paw Motion Engine.
 */
import { evalFelineBustSDF, setFelinePose, getActiveFelinePose, HEAD_OFFSET } from './anatomy/feline-bust-sdf.js';
import { buildSurfaceNetsGeometry } from './core/surface-nets.js';
import { createFelineRig, attachSkinAttributesToGeometry, RIG_ACTION_PRESETS } from './rig/feline-rig.js';
import { evaluateFelineMotion } from './rig/feline-motion.js';
import { buildFelineOrgans } from './organs/feline-organs.js';
import { buildFelinePaws } from './organs/feline-paws.js';
import { buildProceduralFurSystem, createVelvetUndercoatMaterial, createSkinnedClayMaterial } from './groom/strand-groomer.js';
import { createStudioWindowEnvMap } from './studio/photo-stage.js';

function createPedestalShadowTex() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 18, 128, 128, 122);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  g.addColorStop(0.6, 'rgba(0, 0, 0, 0.34)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

export function bootFelineAssetStudio() {
  const container = document.getElementById('viewport');
  const w = Math.max(1, container.clientWidth);
  const h = Math.max(1, container.clientHeight);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x111317);

  const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 40);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputEncoding = THREE.sRGBEncoding;
  container.appendChild(renderer.domElement);

  scene.environment = createStudioWindowEnvMap(renderer);

  const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.55);
  keyLight.position.set(3.2, 4.2, 3.2);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0x8cb2dc, 0.65);
  fillLight.position.set(-4.0, 2.0, 2.2);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xffc985, 1.35);
  rimLight.position.set(-2.5, 3.2, -3.5);
  scene.add(rimLight);

  const pedGeo = new THREE.CylinderGeometry(1.16, 1.28, 0.18, 56);
  const pedMat = new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.45, metalness: 0.25 });
  const pedestal = new THREE.Mesh(pedGeo, pedMat);
  pedestal.position.y = -0.09;
  scene.add(pedestal);

  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.9),
    new THREE.MeshBasicMaterial({ map: createPedestalShadowTex(), transparent: true, depthWrite: false })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(0.0, 0.004, 0.0);
  scene.add(shadowPlane);

  const eyeHues = ['amber', 'emerald', 'amber', 'emerald'];
  let curPupil = 0.24;
  let curCoat = 0;
  let curStage = 'full';
  let curDensity = 120000;
  let curFurScale = 1.0;
  let curSoftFlow = 0.45;
  let curLightDeg = 42;
  let curView = 'full';
  let showSkeleton = false;

  let motionMode = 'walk'; // 'walk' | 'run' | 'lick' | 'manual'
  let motionTime = 0;
  let motionSpeed = 1.0;
  const rigParams = { ...RIG_ACTION_PRESETS.neutral };

  let catGroup = null;
  let catMesh = null;
  let clayMat = null;
  let skinUndercoatMat = null;
  let organs = null;
  let paws = null;
  let fur = null;
  let rig = null;

  const orbit = {
    yaw: -0.92, pitch: 0.08, dist: 3.45, targetY: 0.78, targetZ: 0.04,
    tYaw: -0.92, tPitch: 0.08, tDist: 3.45, tTargetY: 0.78, tTargetZ: 0.04,
    autoSpin: false, dragging: false, lx: 0, ly: 0
  };

  function applyCameraPreset(viewName, snap = false) {
    curView = viewName;
    const camCfg = getActiveFelinePose().camera[viewName] || getActiveFelinePose().camera.full;
    orbit.tYaw = camCfg.yaw;
    orbit.tPitch = camCfg.pitch;
    orbit.tDist = camCfg.dist;
    orbit.tTargetY = camCfg.targetY;
    orbit.tTargetZ = camCfg.targetZ;
    if (snap) {
      orbit.yaw = orbit.tYaw;
      orbit.pitch = orbit.tPitch;
      orbit.dist = orbit.tDist;
      orbit.targetY = orbit.tTargetY;
      orbit.targetZ = orbit.tTargetZ;
    }
  }

  function setPawsVisible(vis) {
    if (!paws) return;
    Object.values(paws.pawsMap).forEach((entry) => { entry.mesh.visible = vis; });
  }

  function applyStageState() {
    if (!catMesh) return;
    if (curStage === 'clay') {
      catMesh.material = clayMat; organs.group.visible = false; setPawsVisible(false); fur.mesh.visible = false;
    } else if (curStage === 'organs') {
      catMesh.material = clayMat; organs.group.visible = true; setPawsVisible(true); fur.mesh.visible = false;
    } else {
      catMesh.material = skinUndercoatMat; organs.group.visible = true; setPawsVisible(true); fur.mesh.visible = true;
    }
  }

  function applyLightAngle() {
    const rad = THREE.MathUtils.degToRad(curLightDeg);
    const lx = Math.sin(rad) * 4.2, lz = Math.cos(rad) * 4.2;
    keyLight.position.set(lx, 4.0, lz);
    if (fur) fur.material.uniforms.uKeyDir.value.set(lx, 4.0, lz).normalize();
    if (skinUndercoatMat) skinUndercoatMat.uniforms.uKeyDir.value.set(lx, 4.0, lz).normalize();
    if (clayMat) clayMat.uniforms.uKeyDir.value.set(lx, 4.0, lz).normalize();
  }

  function buildCatPose(poseName, snapCamera = false) {
    if (catGroup) {
      scene.remove(catGroup);
      catGroup.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }

    const pose = setFelinePose(poseName);
    const isRigged = poseName === 'standing';
    document.getElementById('motion-controls').classList.toggle('disabled', !isRigged);
    document.getElementById('rig-controls').classList.toggle('disabled', !isRigged);

    catGroup = new THREE.Group();
    scene.add(catGroup);

    rig = null;
    let boneMats = null;
    let jointPres = null;
    if (isRigged) {
      rig = createFelineRig();
      rig.visGroup.visible = showSkeleton;
      catGroup.add(rig.rigRoot);
      catGroup.add(rig.visGroup);
      boneMats = rig.boneMatrices;
      jointPres = rig.jointPressure;
    }

    const t0 = performance.now();
    // 90, not 66. The head is ~0.35 world units wide; at 66 the whole face got
    // ~35 voxels across and every feature under ~2 voxels (philtrum, lid hood,
    // concha lip, ear tip) was smoothed into mush. 90 puts ~90 voxels across the
    // head and keeps the sculpted creases. Costs ~1 s on a pose switch.
    const catGeo = buildSurfaceNetsGeometry(evalFelineBustSDF, pose.bounds, 90, pose.headFocus);
    if (isRigged) {
      attachSkinAttributesToGeometry(catGeo);
    } else {
      const cnt = catGeo.attributes.position.count;
      catGeo.setAttribute('aSkinIndex', new THREE.BufferAttribute(new Float32Array(cnt * 4), 4));
      const wgt = new Float32Array(cnt * 4);
      for (let i = 0; i < cnt; i++) wgt[i * 4] = 1.0;
      catGeo.setAttribute('aSkinWeight', new THREE.BufferAttribute(wgt, 4));
    }
    const tMesh = performance.now() - t0;

    clayMat = createSkinnedClayMaterial(boneMats, jointPres);
    skinUndercoatMat = createVelvetUndercoatMaterial(boneMats, jointPres);
    skinUndercoatMat.uniforms.uCoatType.value = curCoat;
    catMesh = new THREE.Mesh(catGeo, skinUndercoatMat);
    catMesh.frustumCulled = false;
    catGroup.add(catMesh);

    organs = buildFelineOrgans(curPupil);
    organs.updatePupil(curPupil, eyeHues[curCoat]);
    paws = buildFelinePaws();

    if (isRigged) {
      rig.attachToBone(organs.group, 6, [HEAD_OFFSET.x, HEAD_OFFSET.y, HEAD_OFFSET.z]);
      rig.attachToBone(paws.pawsMap.fpL.mesh, 15, paws.pawsMap.fpL.worldPos);
      rig.attachToBone(paws.pawsMap.fpR.mesh, 18, paws.pawsMap.fpR.worldPos);
      rig.attachToBone(paws.pawsMap.hpL.mesh, 22, paws.pawsMap.hpL.worldPos);
      rig.attachToBone(paws.pawsMap.hpR.mesh, 26, paws.pawsMap.hpR.worldPos);
      if (motionMode === 'manual') {
        rig.applyParams(rigParams);
        organs.setTongueOut(0);
      } else {
        const res = evaluateFelineMotion(rig, motionMode, motionTime);
        organs.setTongueOut(res.tongueOut);
      }
    } else {
      catGroup.add(organs.group);
      catGroup.add(paws.group);
    }

    const t1 = performance.now();
    fur = buildProceduralFurSystem(catGeo, 160000, boneMats, jointPres);
    fur.mesh.geometry.instanceCount = Math.min(curDensity, fur.maxCount);
    fur.material.uniforms.uCoatType.value = curCoat;
    fur.material.uniforms.uFurScale.value = curFurScale;
    fur.material.uniforms.uSoftFlow.value = curSoftFlow;
    const tFur = performance.now() - t1;
    catGroup.add(fur.mesh);

    applyStageState();
    applyLightAngle();
    applyCameraPreset(curView, snapCamera);

    document.getElementById('stat-tris').textContent = Math.round(catGeo.index.count / 3).toLocaleString();
    document.getElementById('stat-strands').textContent = fur.mesh.geometry.instanceCount.toLocaleString();
    document.getElementById('stat-ms').textContent = Math.round(tMesh + tFur) + ' ms';
  }

  let rafPending = false;
  let lastTime = performance.now();

  function renderOnce() {
    const cp = Math.cos(orbit.pitch);
    camera.position.set(
      Math.sin(orbit.yaw) * cp * orbit.dist,
      orbit.targetY + Math.sin(orbit.pitch) * orbit.dist,
      orbit.targetZ + Math.cos(orbit.yaw) * cp * orbit.dist
    );
    camera.lookAt(0, orbit.targetY, orbit.targetZ);
    renderer.render(scene, camera);
  }

  function requestRender() {
    if (rafPending) return;
    rafPending = true;
    lastTime = performance.now();
    requestAnimationFrame(stepRender);
  }

  function stepRender(now) {
    rafPending = false;
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    const isAnimating = !!(rig && motionMode !== 'manual');
    if (isAnimating) {
      motionTime += dt * motionSpeed;
      const res = evaluateFelineMotion(rig, motionMode, motionTime);
      if (organs) organs.setTongueOut(res.tongueOut);
    }

    if (orbit.autoSpin) orbit.tYaw += dt * 0.45;
    const k = Math.min(1, dt * 10);
    orbit.yaw += (orbit.tYaw - orbit.yaw) * k;
    orbit.pitch += (orbit.tPitch - orbit.pitch) * k;
    orbit.dist += (orbit.tDist - orbit.dist) * k;
    orbit.targetY += (orbit.tTargetY - orbit.targetY) * k;
    orbit.targetZ += (orbit.tTargetZ - orbit.targetZ) * k;

    renderOnce();

    const settled = !isAnimating && !orbit.autoSpin && !orbit.dragging
      && Math.abs(orbit.tYaw - orbit.yaw) < 0.0004
      && Math.abs(orbit.tPitch - orbit.pitch) < 0.0004
      && Math.abs(orbit.tDist - orbit.dist) < 0.001
      && Math.abs(orbit.tTargetY - orbit.targetY) < 0.001
      && Math.abs(orbit.tTargetZ - orbit.targetZ) < 0.001;

    if (!settled) {
      rafPending = true;
      requestAnimationFrame(stepRender);
    }
  }

  buildCatPose('standing', true);
  requestRender();

  const dom = renderer.domElement;
  dom.addEventListener('pointerdown', (e) => {
    orbit.dragging = true; orbit.lx = e.clientX; orbit.ly = e.clientY;
    if (orbit.autoSpin) {
      orbit.autoSpin = false;
      document.getElementById('btn-spin').classList.remove('active');
    }
    requestRender();
  });
  window.addEventListener('pointermove', (e) => {
    if (!orbit.dragging) return;
    orbit.tYaw -= (e.clientX - orbit.lx) * 0.0075;
    orbit.tPitch = THREE.MathUtils.clamp(orbit.tPitch + (e.clientY - orbit.ly) * 0.006, -0.35, 1.05);
    orbit.lx = e.clientX; orbit.ly = e.clientY;
    requestRender();
  });
  window.addEventListener('pointerup', () => { orbit.dragging = false; });
  dom.addEventListener('wheel', (e) => {
    e.preventDefault();
    orbit.tDist = THREE.MathUtils.clamp(orbit.tDist + e.deltaY * 0.003, 1.55, 6.8);
    requestRender();
  }, { passive: false });

  function setMotionMode(mode) {
    // The new actions are sequences, not cycles: start each from its first beat
    // (sitting / lying / washing) rather than wherever the clock happens to be.
    if (mode !== motionMode) motionTime = 0;
    motionMode = mode;
    document.querySelectorAll('[data-motion]').forEach((b) => {
      b.classList.toggle('active', b.dataset.motion === mode);
    });
    if (mode === 'manual' && rig) {
      rig.applyParams(rigParams);
      if (organs) organs.setTongueOut(0);
    } else if (mode === 'lick') {
      orbit.tYaw = -0.58; orbit.tPitch = 0.06; orbit.tDist = 2.75; orbit.tTargetY = 0.85; orbit.tTargetZ = 0.25;
    } else if (mode === 'sitstand' || mode === 'liestand') {
      // side-on three-quarter: the rump rising is the whole action
      orbit.tYaw = -1.15; orbit.tPitch = 0.10; orbit.tDist = 3.1; orbit.tTargetY = 0.40; orbit.tTargetZ = -0.05;
    } else if (mode === 'groomalert') {
      // front three-quarter: paw to mouth, then the face and ears
      orbit.tYaw = -0.70; orbit.tPitch = 0.08; orbit.tDist = 2.7; orbit.tTargetY = 0.48; orbit.tTargetZ = 0.05;
    }
    requestRender();
  }

  document.querySelectorAll('[data-motion]').forEach((btn) => {
    btn.addEventListener('click', () => setMotionMode(btn.dataset.motion));
  });

  document.getElementById('sl-speed').addEventListener('input', (e) => {
    motionSpeed = parseFloat(e.target.value);
    document.getElementById('val-speed').textContent = motionSpeed.toFixed(2) + 'x';
  });

  const sliderSpecs = [
    ['headPitch', true], ['headYaw', true], ['headRoll', true], ['earPin', false],
    ['spineArch', false], ['leftPawLift', false], ['rightPawLift', false],
    ['wristFlex', false], ['crouch', false], ['tailWag', false], ['tailLift', false]
  ];

  function syncRigSlidersUI() {
    sliderSpecs.forEach(([key, isAngle]) => {
      const val = rigParams[key] || 0;
      const sl = document.getElementById('sl-' + key);
      const lb = document.getElementById('val-' + key);
      if (sl) sl.value = val;
      if (lb) lb.textContent = isAngle ? Math.round(val * 57.3) + '°' : Math.round(val * 100) + '%';
    });
  }

  sliderSpecs.forEach(([key, isAngle]) => {
    const sl = document.getElementById('sl-' + key);
    const lb = document.getElementById('val-' + key);
    if (!sl) return;
    sl.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      rigParams[key] = val;
      if (lb) lb.textContent = isAngle ? Math.round(val * 57.3) + '°' : Math.round(val * 100) + '%';
      document.querySelectorAll('[data-action]').forEach((b) => b.classList.remove('active'));
      if (motionMode !== 'manual') setMotionMode('manual');
      else if (rig) { rig.applyParams(rigParams); requestRender(); }
    });
  });

  document.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-action]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      Object.assign(rigParams, RIG_ACTION_PRESETS[btn.dataset.action] || RIG_ACTION_PRESETS.neutral);
      syncRigSlidersUI();
      setMotionMode('manual');
    });
  });

  document.getElementById('btn-skel').addEventListener('click', (e) => {
    showSkeleton = !showSkeleton;
    e.target.classList.toggle('active', showSkeleton);
    if (rig) {
      rig.visGroup.visible = showSkeleton;
      rig.updateMatrices();
    }
    requestRender();
  });

  document.querySelectorAll('[data-pose]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-pose]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      buildCatPose(btn.dataset.pose, false);
      requestRender();
    });
  });

  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-view]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      applyCameraPreset(btn.dataset.view, false);
      requestRender();
    });
  });

  document.querySelectorAll('[data-stage]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-stage]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      curStage = btn.dataset.stage;
      applyStageState();
      requestRender();
    });
  });

  document.querySelectorAll('[data-coat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-coat]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      curCoat = parseInt(btn.dataset.coat, 10);
      fur.material.uniforms.uCoatType.value = curCoat;
      skinUndercoatMat.uniforms.uCoatType.value = curCoat;
      organs.updatePupil(curPupil, eyeHues[curCoat]);
      requestRender();
    });
  });

  document.getElementById('sl-fur-len').addEventListener('input', (e) => {
    curFurScale = parseFloat(e.target.value);
    fur.material.uniforms.uFurScale.value = curFurScale;
    document.getElementById('val-fur-len').textContent = curFurScale.toFixed(2) + 'x';
    requestRender();
  });

  document.getElementById('sl-clump').addEventListener('input', (e) => {
    curSoftFlow = parseFloat(e.target.value);
    fur.material.uniforms.uSoftFlow.value = curSoftFlow;
    document.getElementById('val-clump').textContent = Math.round(curSoftFlow * 100) + '%';
    requestRender();
  });

  document.getElementById('sl-pupil').addEventListener('input', (e) => {
    curPupil = parseFloat(e.target.value);
    organs.updatePupil(curPupil, eyeHues[curCoat]);
    document.getElementById('val-pupil').textContent = Math.round(curPupil * 100) + '%';
    requestRender();
  });

  document.getElementById('sl-light').addEventListener('input', (e) => {
    curLightDeg = parseFloat(e.target.value);
    applyLightAngle();
    document.getElementById('val-light').textContent = Math.round(curLightDeg) + '°';
    requestRender();
  });

  document.getElementById('btn-spin').addEventListener('click', (e) => {
    orbit.autoSpin = !orbit.autoSpin;
    e.target.classList.toggle('active', orbit.autoSpin);
    if (orbit.autoSpin) requestRender();
  });

  document.querySelectorAll('[data-density]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-density]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      curDensity = parseInt(btn.dataset.density, 10);
      const cnt = Math.min(curDensity, fur.maxCount);
      fur.mesh.geometry.instanceCount = cnt;
      document.getElementById('stat-strands').textContent = cnt.toLocaleString();
      requestRender();
    });
  });

  window.addEventListener('resize', () => {
    const nw = Math.max(1, container.clientWidth), nh = Math.max(1, container.clientHeight);
    camera.aspect = nw / nh;
    camera.updateProjectionMatrix();
    renderer.setSize(nw, nh);
    requestRender();
  });
}
