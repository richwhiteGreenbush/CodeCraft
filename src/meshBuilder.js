import * as THREE from 'three';
import { CHUNK_SIZE, WORLD_HEIGHT } from './config.js';
import { BLOCK, faceMaterialIndex } from './blocks.js';
import { surfaceNets } from './surfaceNets.js';

// Glass panes stay flat cube faces (rounding window panes into blobs would
// read as broken glass, not smooth terrain), built the same way the whole
// world used to be built. Terrain (dirt/grass/rock/wood) is built as one
// smooth, higher-poly surface via surfaceNets below - see buildOpaqueGeometry.

// Each face: outward normal, its 4 corners (unit-cube local coords) wound
// counter-clockwise as seen from outside the cube (so default backface
// culling keeps hidden interior faces from ever being rasterized).
const FACES = [
  { dir: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { dir: [-1, 0, 0], corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]] },
  { dir: [0, 1, 0], corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { dir: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { dir: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { dir: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];
const FACE_UV = [[0, 0], [1, 0], [1, 1], [0, 1]];

function newBucket() {
  return { positions: [], normals: [], uvs: [], indices: [], vertCount: 0 };
}

function pushFace(bucket, x, y, z, face) {
  const start = bucket.vertCount;
  for (let c = 0; c < 4; c++) {
    const corner = face.corners[c];
    bucket.positions.push(x + corner[0], y + corner[1], z + corner[2]);
    bucket.normals.push(face.dir[0], face.dir[1], face.dir[2]);
    bucket.uvs.push(FACE_UV[c][0], FACE_UV[c][1]);
  }
  bucket.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  bucket.vertCount += 4;
}

function pushTriangle(bucket, positions, normals, ia, ib, ic, uvFn) {
  const start = bucket.vertCount;
  for (const vi of [ia, ib, ic]) {
    const px = positions[vi * 3];
    const py = positions[vi * 3 + 1];
    const pz = positions[vi * 3 + 2];
    bucket.positions.push(px, py, pz);
    bucket.normals.push(normals[vi * 3], normals[vi * 3 + 1], normals[vi * 3 + 2]);
    const uv = uvFn(px, py, pz);
    bucket.uvs.push(uv[0], uv[1]);
  }
  bucket.indices.push(start, start + 1, start + 2);
  bucket.vertCount += 3;
}

function bucketToGeometry(buckets) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const groups = [];
  let vertOffset = 0;

  const sortedEntries = [...buckets.entries()].sort((a, b) => a[0] - b[0]);
  for (const [materialIndex, bucket] of sortedEntries) {
    if (bucket.indices.length === 0) continue;
    const start = indices.length;
    positions.push(...bucket.positions);
    normals.push(...bucket.normals);
    uvs.push(...bucket.uvs);
    for (const idx of bucket.indices) indices.push(idx + vertOffset);
    groups.push({ start, count: bucket.indices.length, materialIndex });
    vertOffset += bucket.vertCount;
  }

  if (indices.length === 0) return null;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  for (const g of groups) geometry.addGroup(g.start, g.count, g.materialIndex);
  return geometry;
}

function buildGlassGeometry(chunk, world) {
  const originX = chunk.cx * CHUNK_SIZE;
  const originZ = chunk.cz * CHUNK_SIZE;
  const glassBucket = newBucket();

  for (let y = 0; y < WORLD_HEIGHT; y++) {
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        if (chunk.get(x, y, z) !== BLOCK.GLASS) continue;
        const wx = originX + x;
        const wz = originZ + z;
        for (const face of FACES) {
          const neighbor = world.getBlock(wx + face.dir[0], y + face.dir[1], wz + face.dir[2]);
          if (neighbor === BLOCK.AIR) pushFace(glassBucket, x, y, z, face);
        }
      }
    }
  }

  return glassBucket.indices.length > 0 ? bucketToGeometry(new Map([[0, glassBucket]])) : null;
}

const ISO_LEVEL = 0.5;

function isOpaqueSolid(id) {
  return id !== BLOCK.AIR && id !== BLOCK.GLASS;
}

// Picks a UV projection axis from the dominant component of a (flat, per-
// triangle) normal - the smooth-surface analogue of the old per-face UVs.
function projectUV(nx, ny, nz) {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const az = Math.abs(nz);
  if (ay >= ax && ay >= az) return (x, y, z) => [x, z];
  if (ax >= az) return (x, y, z) => [z, y];
  return (x, y, z) => [x, y];
}

// Builds one smooth, higher-poly surface for all opaque terrain in a chunk
// (everything except air and glass) via Naive Surface Nets: a density field
// is sampled from block occupancy (box-filtered so the surface rounds off
// instead of stair-stepping), then the iso-surface at ISO_LEVEL is extracted
// and classified per-triangle into the same opaque materials the old cube
// faces used, so blocks still read as grass/dirt/rock/wood.
function buildOpaqueGeometry(chunk, world) {
  const originX = chunk.cx * CHUNK_SIZE;
  const originZ = chunk.cz * CHUNK_SIZE;

  const y0 = Math.max(0, world.minSolidY - 1);
  const y1 = Math.min(WORLD_HEIGHT - 1, world.maxSolidY + 1);
  if (y1 < y0) return null;

  // Fast path: most density samples land inside this chunk, so avoid the
  // chunk-hashmap lookup world.getBlock does and only fall back to it for
  // samples that cross into a neighboring chunk.
  function isSolidCell(lx, wy, lz) {
    if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) {
      return isOpaqueSolid(chunk.get(lx, wy, lz));
    }
    return isOpaqueSolid(world.getBlock(originX + lx, wy, originZ + lz));
  }

  function blockAtLocal(lx, wy, lz) {
    if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) {
      return chunk.get(lx, wy, lz);
    }
    return world.getBlock(originX + lx, wy, originZ + lz);
  }

  // surfaceNets can only close a boundary quad using cells that exist in its
  // own grid, so a chunk built from exactly its own CHUNK_SIZE cells leaves
  // every one of its 4 edges open (no neighbor cell to complete the quad).
  // Fix: every chunk samples one extra cell into its -X/-Z neighbors and
  // independently closes that low-side seam itself; the +X/+Z seams are then
  // each some other chunk's low side, so every internal seam gets closed
  // exactly once (no gaps, no overlap). At the outer edge of the loaded
  // world there's no such neighbor to do that, so those chunks also pad
  // their high side to close against the empty space beyond.
  const padHighX = world.getChunk(chunk.cx + 1, chunk.cz) ? 0 : 1;
  const padHighZ = world.getChunk(chunk.cx, chunk.cz + 1) ? 0 : 1;

  const cellsY = y1 - y0 + 1;
  const dimX = CHUNK_SIZE + 2 + padHighX;
  const dimY = cellsY + 1;
  const dimZ = CHUNK_SIZE + 2 + padHighZ;

  const density = new Float32Array(dimX * dimY * dimZ);
  for (let k = 0; k < dimZ; k++) {
    const lz = k - 1;
    for (let j = 0; j < dimY; j++) {
      const wyLo = y0 + j - 1;
      const wyHi = y0 + j;
      for (let i = 0; i < dimX; i++) {
        const lx = i - 1;
        let count = 0;
        if (isSolidCell(lx - 1, wyLo, lz - 1)) count++;
        if (isSolidCell(lx, wyLo, lz - 1)) count++;
        if (isSolidCell(lx - 1, wyHi, lz - 1)) count++;
        if (isSolidCell(lx, wyHi, lz - 1)) count++;
        if (isSolidCell(lx - 1, wyLo, lz)) count++;
        if (isSolidCell(lx, wyLo, lz)) count++;
        if (isSolidCell(lx - 1, wyHi, lz)) count++;
        if (isSolidCell(lx, wyHi, lz)) count++;
        density[i + j * dimX + k * dimX * dimY] = count / 8;
      }
    }
  }

  const { positions, indices } = surfaceNets(dimX, dimY, dimZ, density, ISO_LEVEL);
  if (indices.length === 0) return null;

  // Shift grid-local (i, j, k) back to true chunk-local (x, y, z): X/Z had a
  // 1-cell low-side pad subtracted off, Y is offset back by y0.
  for (let v = 0; v < positions.length; v += 3) {
    positions[v] -= 1;
    positions[v + 1] += y0;
    positions[v + 2] -= 1;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal').array;

  const buckets = new Map();
  for (let t = 0; t < indices.length; t += 3) {
    const ia = indices[t];
    const ib = indices[t + 1];
    const ic = indices[t + 2];

    let nx = normals[ia * 3] + normals[ib * 3] + normals[ic * 3];
    let ny = normals[ia * 3 + 1] + normals[ib * 3 + 1] + normals[ic * 3 + 1];
    let nz = normals[ia * 3 + 2] + normals[ib * 3 + 2] + normals[ic * 3 + 2];
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    const cx = (positions[ia * 3] + positions[ib * 3] + positions[ic * 3]) / 3;
    const cy = (positions[ia * 3 + 1] + positions[ib * 3 + 1] + positions[ic * 3 + 1]) / 3;
    const cz = (positions[ia * 3 + 2] + positions[ib * 3 + 2] + positions[ic * 3 + 2]) / 3;

    // Sample just inside the solid interior along -normal to find which
    // block type this patch of surface belongs to; fall back to nearby
    // offsets in the rare case that lands exactly on a boundary voxel.
    let blockId = BLOCK.AIR;
    const probes = [0.5, 0.15, 0.85, 1.2];
    for (const d of probes) {
      const bx = Math.floor(cx - nx * d);
      const by = Math.floor(cy - ny * d);
      const bz = Math.floor(cz - nz * d);
      const id = blockAtLocal(bx, by, bz);
      if (isOpaqueSolid(id)) {
        blockId = id;
        break;
      }
    }
    if (blockId === BLOCK.AIR) blockId = BLOCK.ROCK;

    const faceDir = ny > 0.6 ? 'top' : ny < -0.6 ? 'bottom' : 'side';
    const matIdx = faceMaterialIndex(blockId, faceDir);
    if (matIdx === -1) continue;

    if (!buckets.has(matIdx)) buckets.set(matIdx, newBucket());
    pushTriangle(buckets.get(matIdx), positions, normals, ia, ib, ic, projectUV(nx, ny, nz));
  }

  return bucketToGeometry(buckets);
}

// Builds merged geometry for one chunk: a single smooth opaque surface for
// terrain, plus flat-faced glass panes. `world` supplies getBlock(worldX,
// worldY, worldZ) so both cross chunk borders correctly.
export function buildChunkGeometry(chunk, world) {
  const opaqueGeometry = buildOpaqueGeometry(chunk, world);
  const glassGeometry = buildGlassGeometry(chunk, world);
  return { opaqueGeometry, glassGeometry };
}
