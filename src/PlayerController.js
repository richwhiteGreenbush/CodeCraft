import * as THREE from 'three';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { raycastVoxels } from './voxelRaycast.js';
import { BLOCK } from './blocks.js';

const GRAVITY = 26;
const JUMP_SPEED = 9;
const WALK_SPEED = 5.4;
const SPRINT_SPEED = 8.6;
const PLAYER_RADIUS = 0.3;
const PLAYER_HEIGHT = 1.8;
const EYE_HEIGHT = 1.62;
const REACH = 6;

function isBoxColliding(world, x, feetY, z, radius, height) {
  const minX = Math.floor(x - radius);
  const maxX = Math.floor(x + radius - 1e-6);
  const minY = Math.floor(feetY + 1e-6);
  const maxY = Math.floor(feetY + height - 1e-6);
  const minZ = Math.floor(z - radius);
  const maxZ = Math.floor(z + radius - 1e-6);
  for (let by = minY; by <= maxY; by++) {
    for (let bz = minZ; bz <= maxZ; bz++) {
      for (let bx = minX; bx <= maxX; bx++) {
        if (world.getBlock(bx, by, bz) !== BLOCK.AIR) return true;
      }
    }
  }
  return false;
}

export class PlayerController {
  constructor({ camera, domElement, world, entityManager, scene, onLockChange, onOpenEditor }) {
    this.camera = camera;
    this.world = world;
    this.entityManager = entityManager;
    this.controls = new PointerLockControls(camera, domElement);
    this.domElement = domElement;
    this.onLockChange = onLockChange;
    this.onOpenEditor = onOpenEditor;

    const spawn = world.spawnPoint();
    this.feet = { x: spawn.x, y: spawn.y, z: spawn.z };
    this.velocity = new THREE.Vector3();
    this.onGround = false;
    this.selectedBlock = BLOCK.GRASS;
    this.targetHit = null;
    this._hoveredRunIconEntity = null;

    this.keys = new Set();
    this.sprinting = false;

    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._camDir = new THREE.Vector3();

    this._setupHighlight(scene);
    this._bindEvents();
    this._syncCamera();
  }

  _setupHighlight(scene) {
    const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002));
    const mat = new THREE.LineBasicMaterial({ color: 0x0a0a0a, linewidth: 2 });
    this.highlight = new THREE.LineSegments(geo, mat);
    this.highlight.visible = false;
    scene.add(this.highlight);
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => this.keys.add(e.code));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));

    this.controls.addEventListener('lock', () => this.onLockChange?.(true));
    this.controls.addEventListener('unlock', () => {
      if (this._hoveredRunIconEntity) {
        this._hoveredRunIconEntity.setRunIconHovered(false);
        this._hoveredRunIconEntity = null;
      }
      this.highlight.visible = false;
      this.onLockChange?.(false);
    });

    this.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
    this.domElement.addEventListener('mousedown', (e) => {
      if (!this.controls.isLocked) {
        this.lock();
        return;
      }
      if (e.button === 0) this._removeTargetBlock();
      else if (e.button === 2) this._placeTargetBlock();
    });
  }

  lock() {
    this.controls.lock();
  }

  setSelectedBlock(id) {
    this.selectedBlock = id;
  }

  _removeTargetBlock() {
    if (!this.targetHit) return;
    if (this.targetHit.type === 'entity' || this.targetHit.type === 'run-icon') {
      // Programmable blocks can't be broken by a stray click - the only way
      // to destroy one is the "Destroy Block" button inside its editor.
      return;
    }
    const [x, y, z] = this.targetHit.block;
    this.world.setBlock(x, y, z, BLOCK.AIR);
  }

  _placeTargetBlock() {
    if (!this.targetHit) return;

    if (this.targetHit.type === 'run-icon') {
      // Right-clicking the blue icon runs the program instead of editing it.
      this.entityManager.triggerRun(this.targetHit.entity);
      return;
    }

    if (this.targetHit.type === 'entity') {
      // Right-clicking the block body itself opens its editor.
      this.controls.unlock();
      this.onOpenEditor?.(this.targetHit.entity);
      return;
    }

    const [x, y, z] = this.targetHit.place;
    if (!this.world.isInsideLoadedWorld(x, z)) return;
    if (this._wouldPlaceInsidePlayer(x, y, z)) return;

    if (this.selectedBlock === BLOCK.PROGRAMMABLE) {
      if (this.entityManager.isCellOccupied(x, y, z)) return;
      this.entityManager.spawn({ x, y, z });
    } else {
      this.world.setBlock(x, y, z, this.selectedBlock);
    }
  }

  _wouldPlaceInsidePlayer(bx, by, bz) {
    const overlapsX = bx + 1 > this.feet.x - PLAYER_RADIUS && bx < this.feet.x + PLAYER_RADIUS;
    const overlapsZ = bz + 1 > this.feet.z - PLAYER_RADIUS && bz < this.feet.z + PLAYER_RADIUS;
    const overlapsY = by + 1 > this.feet.y && by < this.feet.y + PLAYER_HEIGHT;
    return overlapsX && overlapsZ && overlapsY;
  }

  _updateTarget() {
    this.camera.getWorldDirection(this._camDir);
    const origin = this.camera.position;
    const dir = this._camDir;

    const voxelHit = raycastVoxels(this.world, origin, dir, REACH);
    const entityHit = this.entityManager?.raycast(origin, dir, REACH);
    const runIconHit = this.entityManager?.raycastRunIcon(origin, dir, REACH);

    const candidates = [
      voxelHit && { type: 'voxel', t: voxelHit.t, data: voxelHit },
      entityHit && { type: 'entity', t: entityHit.t, data: entityHit },
      runIconHit && { type: 'run-icon', t: runIconHit.t, data: runIconHit },
    ].filter(Boolean);
    candidates.sort((a, b) => a.t - b.t);
    const winner = candidates[0] || null;

    if (this._hoveredRunIconEntity && (!winner || winner.type !== 'run-icon' || winner.data.entity !== this._hoveredRunIconEntity)) {
      this._hoveredRunIconEntity.setRunIconHovered(false);
      this._hoveredRunIconEntity = null;
    }

    if (!winner) {
      this.targetHit = null;
      this.highlight.visible = false;
      return;
    }

    if (winner.type === 'entity') {
      this.targetHit = { type: 'entity', entity: winner.data.entity, t: winner.t };
      this.highlight.position.copy(winner.data.entity.position);
      this.highlight.visible = true;
    } else if (winner.type === 'run-icon') {
      this.targetHit = { type: 'run-icon', entity: winner.data.entity, t: winner.t };
      this.highlight.visible = false;
      winner.data.entity.setRunIconHovered(true);
      this._hoveredRunIconEntity = winner.data.entity;
    } else {
      this.targetHit = { type: 'voxel', ...winner.data };
      const [x, y, z] = winner.data.block;
      this.highlight.position.set(x + 0.5, y + 0.5, z + 0.5);
      this.highlight.visible = true;
    }
  }

  _movementInput() {
    let iz = 0;
    let ix = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iz += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iz -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
    return { ix, iz };
  }

  update(dt) {
    // Movement/physics run even before the pointer is locked, so the player
    // can start walking immediately on spawn; only mouse-look and block
    // interaction require the lock (see _bindEvents).
    dt = Math.min(dt, 0.05);

    const { ix, iz } = this._movementInput();
    this.sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const speed = this.sprinting ? SPRINT_SPEED : WALK_SPEED;

    this.camera.getWorldDirection(this._camDir);
    this._forward.set(this._camDir.x, 0, this._camDir.z).normalize();
    this._right.set(this._forward.z, 0, -this._forward.x);

    let moveX = 0;
    let moveZ = 0;
    if (ix !== 0 || iz !== 0) {
      moveX = (this._forward.x * iz + this._right.x * ix);
      moveZ = (this._forward.z * iz + this._right.z * ix);
      const len = Math.hypot(moveX, moveZ) || 1;
      moveX = (moveX / len) * speed;
      moveZ = (moveZ / len) * speed;
    }

    if (this.keys.has('Space') && this.onGround) {
      this.velocity.y = JUMP_SPEED;
      this.onGround = false;
    }
    this.velocity.y -= GRAVITY * dt;
    if (this.velocity.y < -40) this.velocity.y = -40;

    const dx = moveX * dt;
    const dz = moveZ * dt;
    const dy = this.velocity.y * dt;

    const nextX = this.feet.x + dx;
    if (!this._collides(nextX, this.feet.y, this.feet.z)) {
      this.feet.x = nextX;
    }
    const nextZ = this.feet.z + dz;
    if (!this._collides(this.feet.x, this.feet.y, nextZ)) {
      this.feet.z = nextZ;
    }
    const nextY = this.feet.y + dy;
    if (this._collides(this.feet.x, nextY, this.feet.z)) {
      if (dy < 0) this.onGround = true;
      this.velocity.y = 0;
    } else {
      this.feet.y = nextY;
      this.onGround = false;
    }

    this._syncCamera();
    this._updateTarget();
  }

  _collides(x, feetY, z) {
    if (isBoxColliding(this.world, x, feetY, z, PLAYER_RADIUS, PLAYER_HEIGHT)) return true;
    if (this.entityManager?.collidesBox(x, feetY, z, PLAYER_RADIUS, PLAYER_HEIGHT)) return true;
    return false;
  }

  _syncCamera() {
    this.camera.position.set(this.feet.x, this.feet.y + EYE_HEIGHT, this.feet.z);
  }
}
