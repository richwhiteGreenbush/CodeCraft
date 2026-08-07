import * as THREE from 'three';
import { createNoise2D } from 'simplex-noise';
import { Chunk } from './Chunk.js';
import { buildChunkGeometry } from './meshBuilder.js';
import { BLOCK } from './blocks.js';
import { CHUNK_SIZE, WORLD_HEIGHT, WORLD_CHUNKS } from './config.js';

// Deterministic PRNG so terrain is reproducible between runs.
function mulberry32(seed) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class World {
  constructor(scene, materials) {
    this.scene = scene;
    this.opaqueMaterials = materials.opaqueMaterials;
    this.glassMaterial = materials.glassMaterial;
    this.chunks = new Map();
    this.noise2D = createNoise2D(mulberry32(1337));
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
    this.remeshChunk(chunk);
    // Edits on a chunk border can change face visibility for the neighbor too.
    if (lx === 0) this.remeshChunkAt(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) this.remeshChunkAt(cx + 1, cz);
    if (lz === 0) this.remeshChunkAt(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) this.remeshChunkAt(cx, cz + 1);
    return true;
  }

  remeshChunkAt(cx, cz) {
    const chunk = this.getChunk(cx, cz);
    if (chunk) this.remeshChunk(chunk);
  }

  heightAt(x, z) {
    const rolling = this.noise2D(x * 0.015, z * 0.015);
    const detail = this.noise2D(x * 0.06, z * 0.06);
    const h = 16 + rolling * 10 + detail * 3;
    return Math.max(4, Math.min(WORLD_HEIGHT - 4, Math.round(h)));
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
    for (const chunk of this.chunks.values()) this.remeshChunk(chunk);
  }

  // Feet position (not eye height - the player controller adds that).
  spawnPoint() {
    const h = this.heightAt(0, 0);
    return new THREE.Vector3(0.5, h, 0.5);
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
