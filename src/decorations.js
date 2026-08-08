import * as THREE from 'three';

// Standalone higher-poly decoration meshes, shown alongside the voxel world
// to prove the renderer isn't limited to cube primitives. These are pure
// visual objects (like billboard.js's signs) - not voxel data, so they don't
// participate in placement/breaking or collision.

// A smooth, round sphere - the opposite end of the "poly count" spectrum
// from a flat-faced cube.
export function createSphere({ radius = 1.2, color = '#3fa9c9' } = {}) {
  const geometry = new THREE.SphereGeometry(radius, 48, 32);
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.25, metalness: 0.55 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = radius;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.add(mesh);
  return group;
}

// A 4-sided pyramid (a cone with 4 radial segments), rotated so its faces -
// not its edges - face the cardinal directions.
export function createPyramid({ radius = 1.6, height = 2.6, color = '#d7b56d' } = {}) {
  const geometry = new THREE.ConeGeometry(radius, height, 4);
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.05, flatShading: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = height / 2;
  mesh.rotation.y = Math.PI / 4;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.add(mesh);
  return group;
}

// A tapered trunk plus several overlapping low-poly (faceted icosahedron)
// foliage clumps, forming a fuller, more organic canopy than the game's
// 13-block voxel trees.
export function createDetailedTree({
  trunkHeight = 2.4,
  trunkRadius = 0.32,
  foliageRadius = 1.35,
  trunkColor = '#6b4a2c',
  foliageColors = ['#3c7a2e', '#4f9438', '#2f6624'],
} = {}) {
  const group = new THREE.Group();

  const trunkGeometry = new THREE.CylinderGeometry(trunkRadius * 0.6, trunkRadius, trunkHeight, 10);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: trunkColor, roughness: 0.95 });
  const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
  trunk.position.y = trunkHeight / 2;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  // A handful of overlapping faceted globs, offset around and above the
  // trunk top, gives a fuller silhouette than a single sphere would.
  const clumps = [
    { dx: 0, dz: 0, dy: 0.55, scale: 1.0 },
    { dx: 0.75, dz: 0.2, dy: 0.05, scale: 0.72 },
    { dx: -0.7, dz: 0.35, dy: 0.15, scale: 0.68 },
    { dx: 0.1, dz: -0.75, dy: -0.05, scale: 0.7 },
    { dx: -0.2, dz: 0.7, dy: -0.15, scale: 0.66 },
  ];
  clumps.forEach((c, i) => {
    const geometry = new THREE.IcosahedronGeometry(foliageRadius * c.scale, 1);
    const color = foliageColors[i % foliageColors.length];
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true });
    const clump = new THREE.Mesh(geometry, material);
    clump.position.set(c.dx, trunkHeight + foliageRadius * 0.5 + c.dy, c.dz);
    clump.castShadow = true;
    clump.receiveShadow = true;
    group.add(clump);
  });

  return group;
}
