import * as THREE from 'three';
import { tickEntity, runScript } from './scriptInterpreter.js';
import { PROGRAMMABLE_DEFAULT_COLOR } from './blocks.js';

const HALF = 0.5;
const RUN_ICON_OFFSET_Y = 1.3;
const RUN_ICON_RADIUS = 0.24;
const RUN_ICON_SCALE = 0.34;
const RUN_ICON_HOVER_SCALE = 0.44;
// Hard ceiling on live entities. A `forever { duplicate }` script copies
// itself onto its own clone, so without a cap the population doubles every
// frame (1 -> 2 -> 4 -> 8 -> ...) and would lock up the tab in well under a
// second. Once this is hit, `duplicate` silently becomes a no-op.
const MAX_ENTITIES = 48;

function makeArrowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(20,20,24,0.85)';
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.15);
  ctx.lineTo(size * 0.85, size * 0.65);
  ctx.lineTo(size * 0.6, size * 0.65);
  ctx.lineTo(size * 0.6, size * 0.9);
  ctx.lineTo(size * 0.4, size * 0.9);
  ctx.lineTo(size * 0.4, size * 0.65);
  ctx.lineTo(size * 0.15, size * 0.65);
  ctx.closePath();
  ctx.fill();
  return new THREE.CanvasTexture(canvas);
}

function makeRunIconTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2);
  ctx.fillStyle = '#2e8bff';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(size * 0.4, size * 0.3);
  ctx.lineTo(size * 0.4, size * 0.7);
  ctx.lineTo(size * 0.72, size * 0.5);
  ctx.closePath();
  ctx.fill();
  return new THREE.CanvasTexture(canvas);
}

function makeIconTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20,20,26,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 46px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('</>', size / 2, size / 2 + 2);
  return new THREE.CanvasTexture(canvas);
}

let sharedArrowGeo = null;
let sharedArrowMat = null;
let sharedIconMat = null;
let sharedRunIconMat = null;

function getSharedAssets() {
  if (!sharedArrowGeo) {
    sharedArrowGeo = new THREE.PlaneGeometry(0.55, 0.55);
    sharedArrowMat = new THREE.MeshBasicMaterial({
      map: makeArrowTexture(),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    sharedIconMat = new THREE.SpriteMaterial({
      map: makeIconTexture(),
      transparent: true,
      depthWrite: false,
    });
    sharedRunIconMat = new THREE.SpriteMaterial({
      map: makeRunIconTexture(),
      transparent: true,
      depthWrite: false,
    });
  }
  return { arrowGeo: sharedArrowGeo, arrowMat: sharedArrowMat, iconMat: sharedIconMat, runIconMat: sharedRunIconMat };
}

export class ProgrammableEntity {
  // `position` is the exact center of the block (not a grid cell) - callers
  // that place from a grid cell add the +0.5 themselves (see spawnAt below).
  constructor(id, position) {
    this.id = id;
    this.position = new THREE.Vector3(position.x, position.y, position.z);
    this.homePosition = this.position.clone();
    this.rotationY = 0;
    this.color = PROGRAMMABLE_DEFAULT_COLOR;
    this.script = [];
    this.execStack = null;
    this.waitRemaining = 0;
    this.running = false;

    const { arrowGeo, arrowMat, iconMat, runIconMat } = getSharedAssets();

    const material = new THREE.MeshStandardMaterial({
      color: this.color,
      roughness: 0.55,
      metalness: 0.05,
      emissive: new THREE.Color(this.color),
      emissiveIntensity: 0.12,
    });
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.position.copy(this.position);

    // Marks the +X face - "forward" (move_forward) at rotationY = 0 points
    // along world +X, so the arrow should sit on that face to match.
    const arrow = new THREE.Mesh(arrowGeo, arrowMat);
    arrow.position.set(0.505, 0, 0);
    arrow.rotation.y = Math.PI / 2;
    this.mesh.add(arrow);

    const icon = new THREE.Sprite(iconMat);
    icon.scale.set(0.4, 0.4, 1);
    icon.position.set(0, 0.85, 0);
    this.mesh.add(icon);

    // Only shown once a script exists - right-clicking it runs the program.
    this.runIcon = new THREE.Sprite(runIconMat);
    this.runIcon.scale.set(RUN_ICON_SCALE, RUN_ICON_SCALE, 1);
    this.runIcon.position.set(0, RUN_ICON_OFFSET_Y, 0);
    this.runIcon.visible = false;
    this.mesh.add(this.runIcon);
  }

  syncMesh() {
    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.rotationY;
    this.mesh.material.color.set(this.color);
    this.mesh.material.emissive.set(this.color);
    this.runIcon.visible = this.script.length > 0;
  }

  runIconWorldPosition(target) {
    return target.copy(this.position).add({ x: 0, y: RUN_ICON_OFFSET_Y, z: 0 });
  }

  setRunIconHovered(hovered) {
    const s = hovered ? RUN_ICON_HOVER_SCALE : RUN_ICON_SCALE;
    this.runIcon.scale.set(s, s, 1);
  }

  aabb() {
    return {
      minX: this.position.x - HALF,
      maxX: this.position.x + HALF,
      minY: this.position.y - HALF,
      maxY: this.position.y + HALF,
      minZ: this.position.z - HALF,
      maxZ: this.position.z + HALF,
    };
  }
}

function rayAabbDistance(origin, dir, box) {
  let tmin = -Infinity;
  let tmax = Infinity;

  const axes = [
    ['x', box.minX, box.maxX],
    ['y', box.minY, box.maxY],
    ['z', box.minZ, box.maxZ],
  ];
  for (const [axis, min, max] of axes) {
    const o = origin[axis];
    const d = dir[axis];
    if (Math.abs(d) < 1e-10) {
      if (o < min || o > max) return null;
      continue;
    }
    let t1 = (min - o) / d;
    let t2 = (max - o) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  if (tmax < 0) return null;
  return tmin >= 0 ? tmin : tmax;
}

function raySphereDistance(origin, dir, center, radius) {
  const ocx = origin.x - center.x;
  const ocy = origin.y - center.y;
  const ocz = origin.z - center.z;
  const b = ocx * dir.x + ocy * dir.y + ocz * dir.z;
  const c = ocx * ocx + ocy * ocy + ocz * ocz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sqrtDisc = Math.sqrt(disc);
  const t0 = -b - sqrtDisc;
  const t1 = -b + sqrtDisc;
  const t = t0 >= 0 ? t0 : t1;
  return t >= 0 ? t : null;
}

export class EntityManager {
  constructor(scene) {
    this.scene = scene;
    this.entities = new Map();
    this.nextId = 1;
  }

  spawn(gridPos) {
    const position = { x: gridPos.x + 0.5, y: gridPos.y + 0.5, z: gridPos.z + 0.5 };
    return this._spawnAt(position);
  }

  _spawnAt(position) {
    const entity = new ProgrammableEntity(this.nextId++, position);
    this.scene.add(entity.mesh);
    this.entities.set(entity.id, entity);
    return entity;
  }

  // Creates an idle copy of `source` scattered just beside it: own id, own
  // home position (where the copy itself appears), own copy of the script.
  //
  // The copy starts idle (running = false), NOT running - its script was
  // copied verbatim, which means it also contains the `duplicate` node that
  // created it. Auto-starting it would immediately execute that node again,
  // spawning a third entity that does the same to a fourth, and so on: one
  // "Duplicate this block" in a script would cascade into a whole chain of
  // generations instead of the single copy the user asked for. Leaving new
  // copies idle (just like a freshly-placed block) makes "duplicate" mean
  // exactly "make one copy" - running it again is a separate, explicit
  // action via that copy's own run icon.
  cloneEntity(source) {
    const angle = Math.random() * Math.PI * 2;
    const distance = 1.1 + Math.random() * 0.3;
    const position = {
      x: source.position.x + Math.cos(angle) * distance,
      y: source.position.y,
      z: source.position.z + Math.sin(angle) * distance,
    };
    const clone = this._spawnAt(position);
    clone.rotationY = source.rotationY;
    clone.color = source.color;
    clone.script = structuredClone(source.script);
    return clone;
  }

  remove(entity) {
    this.scene.remove(entity.mesh);
    this.entities.delete(entity.id);
  }

  isCellOccupied(x, y, z) {
    for (const entity of this.entities.values()) {
      const b = entity.aabb();
      if (x + 1 > b.minX && x < b.maxX && y + 1 > b.minY && y < b.maxY && z + 1 > b.minZ && z < b.maxZ) {
        return true;
      }
    }
    return false;
  }

  update(dt) {
    // `duplicate` requests are queued here rather than acted on immediately,
    // so we never insert into `this.entities` while iterating it below.
    const pendingClones = [];
    for (const entity of this.entities.values()) {
      tickEntity(entity, dt, {
        onDuplicate: () => {
          if (this.entities.size + pendingClones.length >= MAX_ENTITIES) return;
          pendingClones.push(entity);
        },
      });
      entity.syncMesh();
    }

    for (const source of pendingClones) this.cloneEntity(source);
  }

  // AABB vs a player-shaped box [x-radius,x+radius] x [feetY,feetY+height] x [z-radius,z+radius].
  collidesBox(x, feetY, z, radius, height) {
    for (const entity of this.entities.values()) {
      const b = entity.aabb();
      const overlapsX = x + radius > b.minX && x - radius < b.maxX;
      const overlapsY = feetY + height > b.minY && feetY < b.maxY;
      const overlapsZ = z + radius > b.minZ && z - radius < b.maxZ;
      if (overlapsX && overlapsY && overlapsZ) return true;
    }
    return false;
  }

  raycast(origin, dir, maxDistance) {
    let closest = null;
    for (const entity of this.entities.values()) {
      const t = rayAabbDistance(origin, dir, entity.aabb());
      if (t !== null && t <= maxDistance && (!closest || t < closest.t)) {
        closest = { entity, t };
      }
    }
    return closest;
  }

  // Only tests entities that currently have a non-empty script, since the
  // run icon is invisible (and unclickable) otherwise.
  raycastRunIcon(origin, dir, maxDistance) {
    let closest = null;
    const iconPos = new THREE.Vector3();
    for (const entity of this.entities.values()) {
      if (entity.script.length === 0) continue;
      entity.runIconWorldPosition(iconPos);
      const t = raySphereDistance(origin, dir, iconPos, RUN_ICON_RADIUS);
      if (t !== null && t <= maxDistance && (!closest || t < closest.t)) {
        closest = { entity, t };
      }
    }
    return closest;
  }

  triggerRun(entity) {
    runScript(entity);
  }
}
