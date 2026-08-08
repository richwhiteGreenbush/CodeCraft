// Static village layout, stamped into chunk data once at world-generation
// time (see World.generate()). Everything here uses World.setBlockNoMesh -
// callers are expected to remesh afterwards in one pass rather than per block.
import { BLOCK } from './blocks.js';
import { FLAT_HEIGHT } from './config.js';

const GROUND = FLAT_HEIGHT; // y of the walkable surface; GROUND - 1 is the top solid block.

function fillBox(world, x0, x1, y0, y1, z0, z1, id) {
  const xa = Math.min(x0, x1), xb = Math.max(x0, x1);
  const ya = Math.min(y0, y1), yb = Math.max(y0, y1);
  const za = Math.min(z0, z1), zb = Math.max(z0, z1);
  for (let x = xa; x <= xb; x++) {
    for (let y = ya; y <= yb; y++) {
      for (let z = za; z <= zb; z++) {
        world.setBlockNoMesh(x, y, z, id);
      }
    }
  }
}

// Hollow rectangular shell (walls only) used for building exteriors.
function fillWalls(world, x0, x1, y0, y1, z0, z1, id) {
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      if (x !== x0 && x !== x1 && z !== z0 && z !== z1) continue;
      for (let y = y0; y <= y1; y++) world.setBlockNoMesh(x, y, z, id);
    }
  }
}

// Straight paved path along x (z0===z1) or z (x0===x1), `columns` wide.
function buildPath(world, x0, z0, x1, z1, columns) {
  if (x0 === x1) {
    const za = Math.min(z0, z1), zb = Math.max(z0, z1);
    for (let z = za; z <= zb; z++) {
      for (const dx of columns) world.setBlockNoMesh(x0 + dx, GROUND - 1, z, BLOCK.DIRT);
    }
  } else {
    const xa = Math.min(x0, x1), xb = Math.max(x0, x1);
    for (let x = xa; x <= xb; x++) {
      for (const dz of columns) world.setBlockNoMesh(x, GROUND - 1, z0 + dz, BLOCK.DIRT);
    }
  }
}

function buildPond(world, cx, cz, radius) {
  const r2 = radius * radius;
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      if (dx * dx + dz * dz > r2) continue;
      const x = cx + dx;
      const z = cz + dz;
      world.setBlockNoMesh(x, GROUND - 1, z, BLOCK.AIR);
      world.setBlockNoMesh(x, GROUND - 2, z, BLOCK.GLASS);
    }
  }
}

function buildTree(world, x, z) {
  for (let y = GROUND; y < GROUND + 3; y++) world.setBlockNoMesh(x, y, z, BLOCK.WOOD);
  const c1 = GROUND + 3;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) world.setBlockNoMesh(x + dx, c1, z + dz, BLOCK.GRASS);
  }
  const c2 = GROUND + 4;
  world.setBlockNoMesh(x, c2, z, BLOCK.GRASS);
  world.setBlockNoMesh(x + 1, c2, z, BLOCK.GRASS);
  world.setBlockNoMesh(x - 1, c2, z, BLOCK.GRASS);
  world.setBlockNoMesh(x, c2, z + 1, BLOCK.GRASS);
  world.setBlockNoMesh(x, c2, z - 1, BLOCK.GRASS);
}

const LIBRARY = { x0: -24, x1: -11, z0: -128, z1: -114 };
const LIBRARY_DOOR_X = [-18, -17];
const LIBRARY_WALL_TOP = GROUND + 4;

function buildLibrary(world) {
  const { x0, x1, z0, z1 } = LIBRARY;
  fillBox(world, x0 + 1, x1 - 1, GROUND - 1, GROUND - 1, z0 + 1, z1 - 1, BLOCK.WOOD);
  fillWalls(world, x0, x1, GROUND, LIBRARY_WALL_TOP, z0, z1, BLOCK.WOOD);
  fillBox(world, x0, x1, LIBRARY_WALL_TOP + 1, LIBRARY_WALL_TOP + 1, z0, z1, BLOCK.ROCK);

  // Windows along both long side walls.
  for (let z = z0 + 2; z <= z1 - 2; z += 3) {
    world.setBlockNoMesh(x0, GROUND + 2, z, BLOCK.GLASS);
    world.setBlockNoMesh(x1, GROUND + 2, z, BLOCK.GLASS);
  }
  // Door on the wall facing the park (+z side).
  for (const dx of LIBRARY_DOOR_X) {
    world.setBlockNoMesh(dx, GROUND, z1, BLOCK.AIR);
    world.setBlockNoMesh(dx, GROUND + 1, z1, BLOCK.AIR);
  }
}

function buildSandbox(world, x0, x1, z0, z1) {
  fillWalls(world, x0, x1, GROUND, GROUND, z0, z1, BLOCK.WOOD);
  fillBox(world, x0 + 1, x1 - 1, GROUND - 1, GROUND - 1, z0 + 1, z1 - 1, BLOCK.DIRT);
}

function buildSwingSet(world, x0, x1, z0, z1) {
  const top = GROUND + 3;
  for (const x of [x0, x1]) {
    for (const z of [z0, z1]) fillBox(world, x, x, GROUND, top, z, z, BLOCK.WOOD);
  }
  fillWalls(world, x0, x1, top, top, z0, z1, BLOCK.WOOD);

  const midZ = Math.round((z0 + z1) / 2);
  const seatX1 = x0 + Math.round((x1 - x0) / 3);
  const seatX2 = x1 - Math.round((x1 - x0) / 3);
  for (const sx of [seatX1, seatX2]) {
    world.setBlockNoMesh(sx, top - 1, midZ, BLOCK.WOOD);
    world.setBlockNoMesh(sx, top - 2, midZ, BLOCK.WOOD);
  }
}

function buildSlide(world, x0, x1, zFar, zNear) {
  const dir = zNear > zFar ? 1 : -1;
  const span = Math.abs(zNear - zFar);
  const half = Math.floor(span / 2);
  for (let i = 0; i <= span; i++) {
    const z = zFar + i * dir;
    const stepHeight = i <= half ? i : span - i;
    if (stepHeight === 0) continue;
    fillBox(world, x0, x1, GROUND, GROUND + stepHeight - 1, z, z, BLOCK.WOOD);
  }
}

function buildPlayground(world) {
  buildSandbox(world, 13, 18, -126, -121);
  buildSwingSet(world, 20, 25, -125, -122);
  buildSlide(world, 14, 19, -119, -114);
}

// Park's near edge sits at z = -64; spawn a couple of blocks south of it so
// the player starts right outside the park rather than a long walk away.
export const SPAWN = { x: 0.5, z: -62 };

const POND_CENTER = { x: 0, z: -82 };
const TREES = [
  [-14, -68], [14, -68],
  [-14, -92], [14, -92],
  [-8, -95], [8, -95],
  [-17, -80], [17, -80],
];

// Controls-reminder signs (see billboard.js). All face +z, which is the
// direction every approach path travels from, so an arriving player always
// sees the front of the sign.
export const BILLBOARDS = [
  { x: SPAWN.x, z: SPAWN.z - 3 }, // right at the park entrance
  { x: 0, z: -96 }, // park fork, before the library/playground paths split
  { x: 6, z: -78 }, // beside the pond
  { x: LIBRARY_DOOR_X[0] + 0.5, z: LIBRARY.z1 + 2 }, // just outside the library door
];

export function buildVillage(world) {
  // Short entrance path from spawn into the park.
  buildPath(world, 0, SPAWN.z, 0, -72, [-1, 0, 1]);

  buildPond(world, POND_CENTER.x, POND_CENTER.z, 5);
  for (const [tx, tz] of TREES) buildTree(world, tx, tz);

  // Branch paths from the park back edge to the library door and the playground.
  buildPath(world, 0, -99, LIBRARY_DOOR_X[0] + 1, -99, [0, -1]);
  buildPath(world, LIBRARY_DOOR_X[0] + 1, -99, LIBRARY_DOOR_X[0] + 1, LIBRARY.z1, [0, -1]);
  buildPath(world, 0, -99, 17, -99, [0, -1]);
  buildPath(world, 17, -99, 17, -116, [0, 1]);

  buildLibrary(world);
  buildPlayground(world);
}
