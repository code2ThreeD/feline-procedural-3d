/**
 * studio/photo-stage.js
 * Procedural Studio Window-Light HDRI Environment Map (PMREM).
 */
export function createStudioWindowEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x14171c);

  const win1 = new THREE.Mesh(new THREE.PlaneGeometry(6, 5), new THREE.MeshBasicMaterial({ color: 0xfff4e0 }));
  win1.position.set(5.5, 4.5, 5.5); win1.lookAt(0, 0, 0); envScene.add(win1);

  const win2 = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), new THREE.MeshBasicMaterial({ color: 0x6287b8 }));
  win2.position.set(-7, 3, 2); win2.lookAt(0, 0, 0); envScene.add(win2);

  const rim = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.5), new THREE.MeshBasicMaterial({ color: 0xffba70 }));
  rim.position.set(-3.5, 4.0, -7.5); rim.lookAt(0, 0, 0); envScene.add(rim);

  const envRT = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  return envRT.texture;
}
