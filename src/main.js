import * as THREE from 'three';
import { createBlockMaterials } from './textures.js';
import { World } from './World.js';
import { EntityManager } from './entities.js';
import { PlayerController } from './PlayerController.js';
import { setupHotbar, setupOverlay } from './ui.js';
import { openScriptEditor, isScriptEditorOpen } from './scratchEditor.js';
import { createEntryBillboard } from './billboard.js';
import { createSphere, createPyramid, createDetailedTree } from './decorations.js';
import { BILLBOARDS } from './village.js';

const app = document.getElementById('app');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.domElement.classList.add('game-canvas');
app.prepend(renderer.domElement);

const scene = new THREE.Scene();
const skyColor = 0x9fd6f2;
scene.background = new THREE.Color(skyColor);
scene.fog = new THREE.Fog(skyColor, 45, 130);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, 300);

// Outdoor daylight rig: hemisphere fill + a shadow-casting "sun".
const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x4c3d2a, 0.9);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff3d6, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const shadowSpan = 70;
sun.shadow.camera.left = -shadowSpan;
sun.shadow.camera.right = shadowSpan;
sun.shadow.camera.top = shadowSpan;
sun.shadow.camera.bottom = -shadowSpan;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 250;
sun.shadow.bias = -0.0015;
scene.add(sun);
scene.add(sun.target);

const materials = createBlockMaterials();
const world = new World(scene, materials);
world.generate();
const entityManager = new EntityManager(scene, world);

const groundY = world.heightAt();
for (const { x, z } of BILLBOARDS) {
  const billboard = createEntryBillboard();
  billboard.position.set(x, groundY, z);
  scene.add(billboard);
}

// Higher-poly decoration meshes (sphere/pyramid/tree) next to the park
// entrance, showing the renderer isn't limited to voxel cube primitives.
const sphere = createSphere();
sphere.position.set(6, groundY, -66);
scene.add(sphere);

const pyramid = createPyramid();
pyramid.position.set(-6, groundY, -66);
scene.add(pyramid);

const detailedTree = createDetailedTree();
detailedTree.position.set(10, groundY, -68);
scene.add(detailedTree);

const player = new PlayerController({
  camera,
  domElement: renderer.domElement,
  world,
  entityManager,
  scene,
  onLockChange: (locked) => {
    if (locked) overlay.hide();
    else if (!isScriptEditorOpen()) overlay.show('Click to resume');
  },
  onOpenEditor: (entity) => {
    openScriptEditor(entity, {
      onClose: () => overlay.show('Click to resume'),
      onDestroy: (e) => entityManager.remove(e),
    });
  },
});

const overlay = setupOverlay({ onPlay: () => player.lock() });
setupHotbar({
  iconCanvases: materials.iconCanvases,
  onSelect: (id) => player.setSelectedBlock(id),
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const fpsEl = document.getElementById('fps');
let fpsAccum = 0;
let fpsFrames = 0;
let fpsTimer = 0;

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);

  player.update(dt);
  entityManager.update(dt);

  // Sun follows the player so its shadow frustum stays sharp without having
  // to cover the whole (much larger) world.
  sun.position.set(camera.position.x + 60, 90, camera.position.z + 30);
  sun.target.position.set(camera.position.x, 0, camera.position.z);

  renderer.render(scene, camera);

  fpsAccum += dt;
  fpsFrames++;
  fpsTimer += dt;
  if (fpsTimer >= 0.5) {
    fpsEl.textContent = `${Math.round(fpsFrames / fpsAccum)} fps`;
    fpsAccum = 0;
    fpsFrames = 0;
    fpsTimer = 0;
  }
}
animate();
