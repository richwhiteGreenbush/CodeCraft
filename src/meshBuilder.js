import * as THREE from 'three';
import { CHUNK_SIZE, WORLD_HEIGHT } from './config.js';
import { BLOCK, faceMaterialIndex } from './blocks.js';

// Each face: outward normal, its 4 corners (unit-cube local coords) wound
// counter-clockwise as seen from outside the cube (so default backface
// culling keeps hidden interior faces from ever being rasterized), and
// which texture role (top/bottom/side) it should sample.
const FACES = [
  { dir: [1, 0, 0], faceDir: 'side', corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { dir: [-1, 0, 0], faceDir: 'side', corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]] },
  { dir: [0, 1, 0], faceDir: 'top', corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { dir: [0, -1, 0], faceDir: 'bottom', corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { dir: [0, 0, 1], faceDir: 'side', corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { dir: [0, 0, -1], faceDir: 'side', corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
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

// Builds merged, face-culled geometry for one chunk. `world` supplies
// getBlock(worldX, worldY, worldZ) so faces on chunk borders are culled
// correctly against the neighboring chunk's data too.
export function buildChunkGeometry(chunk, world) {
  const opaqueBuckets = new Map();
  const glassBucket = newBucket();
  const originX = chunk.cx * CHUNK_SIZE;
  const originZ = chunk.cz * CHUNK_SIZE;

  for (let y = 0; y < WORLD_HEIGHT; y++) {
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const block = chunk.get(x, y, z);
        if (block === BLOCK.AIR) continue;
        const wx = originX + x;
        const wz = originZ + z;
        const isGlass = block === BLOCK.GLASS;

        for (const face of FACES) {
          const neighbor = world.getBlock(wx + face.dir[0], y + face.dir[1], wz + face.dir[2]);
          const visible = neighbor === BLOCK.AIR || (neighbor === BLOCK.GLASS && !isGlass);
          if (!visible) continue;

          if (isGlass) {
            pushFace(glassBucket, x, y, z, face);
          } else {
            const matIdx = faceMaterialIndex(block, face.faceDir);
            if (!opaqueBuckets.has(matIdx)) opaqueBuckets.set(matIdx, newBucket());
            pushFace(opaqueBuckets.get(matIdx), x, y, z, face);
          }
        }
      }
    }
  }

  const opaqueGeometry = bucketToGeometry(opaqueBuckets);
  const glassGeometry = glassBucket.indices.length > 0 ? bucketToGeometry(new Map([[0, glassBucket]])) : null;

  return { opaqueGeometry, glassGeometry };
}
