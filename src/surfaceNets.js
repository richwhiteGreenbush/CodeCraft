// Naive Surface Nets: extracts a smooth, organic iso-surface from a scalar
// density field. Unlike the old per-voxel cube faces, this produces a single
// continuous, higher-poly mesh whose vertices sit wherever the field actually
// crosses the isolevel - so terrain reads as rounded/organic rather than
// blocky, without changing what the underlying voxel data represents.
//
// Algorithm: for every cell in the grid whose 8 corners don't all agree on
// which side of `isoLevel` they're on, place one vertex inside that cell
// (averaged from where the field crosses the isolevel along the cell's 12
// edges). Then, for every grid edge (walked axis by axis) where the field
// crosses the isolevel, stitch the up-to-4 neighboring cells' vertices into a
// quad. Triangle winding is corrected per-triangle by comparing its face
// normal against the direction the surface should face (from the solid side
// toward the empty side), so no per-axis winding table is needed.

const CORNER_OFFSETS = [
  [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
  [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
];
const CUBE_EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

// density: flat Float32Array indexed density[i + j*dimX + k*dimX*dimY],
// length dimX*dimY*dimZ. Returns a shared-vertex triangle mesh in the same
// (i, j, k) coordinate space as the density grid (i.e. grid index == local
// position, fractional at the surface).
export function surfaceNets(dimX, dimY, dimZ, density, isoLevel) {
  const cellsX = dimX - 1;
  const cellsY = dimY - 1;
  const cellsZ = dimZ - 1;
  const dIdx = (i, j, k) => i + j * dimX + k * dimX * dimY;
  const cIdx = (i, j, k) => i + j * cellsX + k * cellsX * cellsY;

  const cellVertex = new Int32Array(Math.max(1, cellsX * cellsY * cellsZ)).fill(-1);
  const positions = [];
  const cornerVals = new Float32Array(8);

  for (let k = 0; k < cellsZ; k++) {
    for (let j = 0; j < cellsY; j++) {
      for (let i = 0; i < cellsX; i++) {
        let minV = Infinity;
        let maxV = -Infinity;
        for (let c = 0; c < 8; c++) {
          const o = CORNER_OFFSETS[c];
          const v = density[dIdx(i + o[0], j + o[1], k + o[2])];
          cornerVals[c] = v;
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
        // Uniform cell (fully inside or fully outside) - no surface here.
        if (minV >= isoLevel || maxV < isoLevel) continue;

        let sx = 0, sy = 0, sz = 0, count = 0;
        for (const [a, b] of CUBE_EDGES) {
          const va = cornerVals[a];
          const vb = cornerVals[b];
          const insideA = va >= isoLevel;
          const insideB = vb >= isoLevel;
          if (insideA === insideB) continue;
          const t = (isoLevel - va) / (vb - va);
          const pa = CORNER_OFFSETS[a];
          const pb = CORNER_OFFSETS[b];
          sx += pa[0] + (pb[0] - pa[0]) * t;
          sy += pa[1] + (pb[1] - pa[1]) * t;
          sz += pa[2] + (pb[2] - pa[2]) * t;
          count++;
        }
        if (count === 0) continue;

        const vIndex = positions.length / 3;
        positions.push(i + sx / count, j + sy / count, k + sz / count);
        cellVertex[cIdx(i, j, k)] = vIndex;
      }
    }
  }

  const indices = [];

  function pushTriangle(ia, ib, ic, expectedDir) {
    const ax = positions[ia * 3], ay = positions[ia * 3 + 1], az = positions[ia * 3 + 2];
    const bx = positions[ib * 3], by = positions[ib * 3 + 1], bz = positions[ib * 3 + 2];
    const cx = positions[ic * 3], cy = positions[ic * 3 + 1], cz = positions[ic * 3 + 2];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const dot = nx * expectedDir[0] + ny * expectedDir[1] + nz * expectedDir[2];
    if (dot < 0) indices.push(ia, ic, ib);
    else indices.push(ia, ib, ic);
  }

  // For every axis, walk the grid edges parallel to it; wherever the field
  // crosses isoLevel along that edge, connect the 4 cells sharing the edge.
  function stitchAxis(axis) {
    const dims = [dimX, dimY, dimZ];
    const cellDims = [cellsX, cellsY, cellsZ];
    const a1 = (axis + 1) % 3;
    const a2 = (axis + 2) % 3;
    const p = [0, 0, 0];

    for (p[a2] = 1; p[a2] < cellDims[a2]; p[a2]++) {
      for (p[a1] = 1; p[a1] < cellDims[a1]; p[a1]++) {
        for (p[axis] = 0; p[axis] < dims[axis] - 1; p[axis]++) {
          const va = density[dIdx(p[0], p[1], p[2])];
          const q = [p[0], p[1], p[2]];
          q[axis] += 1;
          const vb = density[dIdx(q[0], q[1], q[2])];
          const insideA = va >= isoLevel;
          const insideB = vb >= isoLevel;
          if (insideA === insideB) continue;

          const cellAt = (da1, da2) => {
            const r = [p[0], p[1], p[2]];
            r[a1] += da1;
            r[a2] += da2;
            return cellVertex[cIdx(r[0], r[1], r[2])];
          };
          const v00 = cellAt(-1, -1);
          const v10 = cellAt(0, -1);
          const v11 = cellAt(0, 0);
          const v01 = cellAt(-1, 0);
          if (v00 < 0 || v10 < 0 || v11 < 0 || v01 < 0) continue;

          const dir = [0, 0, 0];
          dir[axis] = insideA ? 1 : -1;
          pushTriangle(v00, v10, v11, dir);
          pushTriangle(v00, v11, v01, dir);
        }
      }
    }
  }

  stitchAxis(0);
  stitchAxis(1);
  stitchAxis(2);

  return {
    positions: Float32Array.from(positions),
    indices: Uint32Array.from(indices),
  };
}
