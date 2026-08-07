import { CHUNK_SIZE, WORLD_HEIGHT } from './config.js';
import { BLOCK } from './blocks.js';

export class Chunk {
  constructor(cx, cz) {
    this.cx = cx;
    this.cz = cz;
    this.data = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * WORLD_HEIGHT);
    this.opaqueMesh = null;
    this.glassMesh = null;
  }

  index(x, y, z) {
    return x + z * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE;
  }

  get(x, y, z) {
    if (x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE || y < 0 || y >= WORLD_HEIGHT) {
      return BLOCK.AIR;
    }
    return this.data[this.index(x, y, z)];
  }

  set(x, y, z, id) {
    this.data[this.index(x, y, z)] = id;
  }
}
