import * as THREE from 'three';
import { Chunk } from './Chunk.js';
import { buildChunkGeometry } from './meshBuilder.js';
import { BLOCK } from './blocks.js';
import { CHUNK_SIZE, WORLD_HEIGHT, WORLD_CHUNKS, FLAT_HEIGHT } from './config.js';
import { buildVillage, SPAWN } from './village.js';

export class World {
  constructor(scene, materials) {
    this.scene = scene;
    this.opaqueMaterials = materials.opaqueMaterials;
    this.glassMaterial = materials.glassMaterial;
    this.chunks = new Map();
    // Y bounds of all opaque (non-air, non-glass) blocks placed anywhere in
    // the world. meshBuilder uses this to know how tall a slice of each
    // chunk's density field it needs to run the smooth surface extraction
    // over, instead of scanning the full WORLD_HEIGHT every remesh. Grows
    // monotonically - removing the topmost/bottommost block doesn't shrink
    // it back, which only costs a little extra meshing range, never misses
    // geometry.
    this.minSolidY = Infinity;
    this.maxSolidY = -Infinity;
  }

  key(cx, cz) {
    return `${cx},${cz}`;
  }

  getChunk(cx, cz) {
    return this.chunks.get(this.key(cx, cz));
  }

  worldToChunk(x, z) {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    return { cx, cz, lx: x - cx * CHUNK_SIZE, lz: z - cz * CHUNK_SIZE };
  }

  getBlock(x, y, z) {
    if (y < 0 || y >= WORLD_HEIGHT) return BLOCK.AIR;
    const { cx, cz, lx, lz } = this.worldToChunk(x, z);
    const chunk = this.getChunk(cx, cz);
    if (!chunk) return BLOCK.AIR;
    return chunk.get(lx, y, lz);
  }

  isInsideLoadedWorld(x, z) {
    const { cx, cz } = this.worldToChunk(x, z);
    return this.getChunk(cx, cz) !== undefined;
  }

  setBlock(x, y, z, id) {
    if (y < 0 || y >= WORLD_HEIGHT) return false;
    const { cx, cz, lx, lz } = this.worldToChunk(x, z);
    const chunk = this.getChunk(cx, cz);
    if (!chunk) return false;
    chunk.set(lx, y, lz, id);
    if (id !== BLOCK.AIR && id !== BLOCK.GLASS) {
      if (y < this.minSolidY) this.minSolidY = y;
      if (y > this.maxSolidY) this.maxSolidY = y;
    }
    this.remeshChunk(chunk);
    // Edits near a chunk border can change surface geometry in neighboring
    // chunks too: each chunk's smooth surface samples one cell into its -X/-Z
    // neighbor to close its own border seam (see meshBuilder's buildOpaque-
    // Geometry), and that seam-closing cell's own density in turn samples one
    // cell further still - so a neighbor's mesh can depend on this chunk's
    // data up to 2 cells deep, not just the immediate edge column/row.
    const nearLowX = lx <= 1;
    const nearHighX = lx >= CHUNK_SIZE - 2;
    const nearLowZ = lz <= 1;
    const nearHighZ = lz >= CHUNK_SIZE - 2;
    if (nearLowX) this.remeshChunkAt(cx - 1, cz);
    if (nearHighX) this.remeshChunkAt(cx + 1, cz);
    if (nearLowZ) this.remeshChunkAt(cx, cz - 1);
    if (nearHighZ) this.remeshChunkAt(cx, cz + 1);
    if (nearLowX && nearLowZ) this.remeshChunkAt(cx - 1, cz - 1);
    if (nearLowX && nearHighZ) this.remeshChunkAt(cx - 1, cz + 1);
    if (nearHighX && nearLowZ) this.remeshChunkAt(cx + 1, cz - 1);
    if (nearHighX && nearHighZ) this.remeshChunkAt(cx + 1, cz + 1);
    return true;
  }

  remeshChunkAt(cx, cz) {
    const chunk = this.getChunk(cx, cz);
    if (chunk) this.remeshChunk(chunk);
  }

  // World is flat, so every column shares the same ground height.
  heightAt() {
    return FLAT_HEIGHT;
  }

  // Writes chunk data directly without triggering a remesh - used during
  // world generation (village placement) where hundreds of blocks are set
  // before a single remesh pass over all chunks.
  setBlockNoMesh(x, y, z, id) {
    if (y < 0 || y >= WORLD_HEIGHT) return;
    const { cx, cz, lx, lz } = this.worldToChunk(x, z);
    const chunk = this.getChunk(cx, cz);
    if (!chunk) return;
    chunk.set(lx, y, lz, id);
  }

  fillChunkTerrain(chunk) {
    const originX = chunk.cx * CHUNK_SIZE;
    const originZ = chunk.cz * CHUNK_SIZE;
    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        const h = this.heightAt(originX + x, originZ + z);
        for (let y = 0; y < h; y++) {
          let id;
          if (y === h - 1) id = BLOCK.GRASS;
          else if (y >= h - 4) id = BLOCK.DIRT;
          else id = BLOCK.ROCK;
          chunk.set(x, y, z, id);
        }
      }
    }
  }

  generate() {
    const half = Math.floor(WORLD_CHUNKS / 2);
    for (let cx = -half; cx < WORLD_CHUNKS - half; cx++) {
      for (let cz = -half; cz < WORLD_CHUNKS - half; cz++) {
        const chunk = new Chunk(cx, cz);
        this.fillChunkTerrain(chunk);
        this.chunks.set(this.key(cx, cz), chunk);
      }
    }
    buildVillage(this);
    this._scanSolidYBounds();
    for (const chunk of this.chunks.values()) this.remeshChunk(chunk);
  }

  // Village placement uses setBlockNoMesh (see village.js), which doesn't
  // track minSolidY/maxSolidY, so do one pass over the finished terrain to
  // seed those bounds before the first remesh.
  _scanSolidYBounds() {
    for (const chunk of this.chunks.values()) {
      const data = chunk.data;
      for (let y = 0; y < WORLD_HEIGHT; y++) {
        const layerStart = y * CHUNK_SIZE * CHUNK_SIZE;
        let hasSolid = false;
        for (let i = 0; i < CHUNK_SIZE * CHUNK_SIZE; i++) {
          const id = data[layerStart + i];
          if (id !== BLOCK.AIR && id !== BLOCK.GLASS) {
            hasSolid = true;
            break;
          }
        }
        if (hasSolid) {
          if (y < this.minSolidY) this.minSolidY = y;
          if (y > this.maxSolidY) this.maxSolidY = y;
        }
      }
    }
  }

  // Feet position (not eye height - the player controller adds that).
  spawnPoint() {
    return new THREE.Vector3(SPAWN.x, this.heightAt(), SPAWN.z);
  }

  remeshChunk(chunk) {
    if (chunk.opaqueMesh) {
      this.scene.remove(chunk.opaqueMesh);
      chunk.opaqueMesh.geometry.dispose();
      chunk.opaqueMesh = null;
    }
    if (chunk.glassMesh) {
      this.scene.remove(chunk.glassMesh);
      chunk.glassMesh.geometry.dispose();
      chunk.glassMesh = null;
    }

    const { opaqueGeometry, glassGeometry } = buildChunkGeometry(chunk, this);
    const originX = chunk.cx * CHUNK_SIZE;
    const originZ = chunk.cz * CHUNK_SIZE;

    if (opaqueGeometry) {
      const mesh = new THREE.Mesh(opaqueGeometry, this.opaqueMaterials);
      mesh.position.set(originX, 0, originZ);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      chunk.opaqueMesh = mesh;
    }
    if (glassGeometry) {
      const mesh = new THREE.Mesh(glassGeometry, this.glassMaterial);
      mesh.position.set(originX, 0, originZ);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      chunk.glassMesh = mesh;
    }
  }
}
