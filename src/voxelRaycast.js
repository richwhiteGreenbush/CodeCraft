import { BLOCK } from './blocks.js';

function frac0(v) {
  return v - Math.floor(v);
}
function frac1(v) {
  return 1 - frac0(v);
}

// Amanatides & Woo voxel traversal: walks the ray one grid cell at a time so
// the first solid block hit is found exactly, along with which face it was
// struck on (needed to know where a new block should be placed).
export function raycastVoxels(world, origin, dir, maxDistance) {
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
  const stepY = dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0;
  const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;

  let tMaxX = dir.x !== 0 ? (dir.x > 0 ? frac1(origin.x) : frac0(origin.x)) / Math.abs(dir.x) : Infinity;
  let tMaxY = dir.y !== 0 ? (dir.y > 0 ? frac1(origin.y) : frac0(origin.y)) / Math.abs(dir.y) : Infinity;
  let tMaxZ = dir.z !== 0 ? (dir.z > 0 ? frac1(origin.z) : frac0(origin.z)) / Math.abs(dir.z) : Infinity;

  const tDeltaX = dir.x !== 0 ? Math.abs(1 / dir.x) : Infinity;
  const tDeltaY = dir.y !== 0 ? Math.abs(1 / dir.y) : Infinity;
  const tDeltaZ = dir.z !== 0 ? Math.abs(1 / dir.z) : Infinity;

  let normal = [0, 0, 0];
  let t = 0;

  while (t <= maxDistance) {
    const block = world.getBlock(x, y, z);
    if (block !== BLOCK.AIR) {
      return {
        block: [x, y, z],
        normal,
        place: [x + normal[0], y + normal[1], z + normal[2]],
        t,
      };
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX;
      t = tMaxX;
      tMaxX += tDeltaX;
      normal = [-stepX, 0, 0];
    } else if (tMaxY < tMaxZ) {
      y += stepY;
      t = tMaxY;
      tMaxY += tDeltaY;
      normal = [0, -stepY, 0];
    } else {
      z += stepZ;
      t = tMaxZ;
      tMaxZ += tDeltaZ;
      normal = [0, 0, -stepZ];
    }
  }
  return null;
}
