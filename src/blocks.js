// Block type registry. IDs are stored per-voxel in Uint8Array chunk data, so keep them small.
export const BLOCK = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  ROCK: 3,
  WOOD: 4,
  GLASS: 5,
  // Not stored in chunk voxel data - placing this spawns a ProgrammableEntity
  // (see entities.js) instead of a static grid cell. Kept here only so the
  // hotbar can list and select it like any other block.
  PROGRAMMABLE: 6,
};

// Material slot order for the shared opaque material array used by every chunk mesh.
export const MAT = {
  DIRT: 0,
  GRASS_TOP: 1,
  GRASS_SIDE: 2,
  ROCK: 3,
  WOOD_TOP: 4,
  WOOD_SIDE: 5,
};

export const OPAQUE_MATERIAL_COUNT = 6;

export const PROGRAMMABLE_DEFAULT_COLOR = '#ff4fa3';

// Blocks the player can place, in hotbar order.
export const PLACEABLE_BLOCKS = [
  { id: BLOCK.GRASS, name: 'Grass', color: '#5b9c3f' },
  { id: BLOCK.DIRT, name: 'Dirt', color: '#8a5a34' },
  { id: BLOCK.ROCK, name: 'Rock', color: '#8b8b8d' },
  { id: BLOCK.WOOD, name: 'Wood', color: '#7a5330' },
  { id: BLOCK.GLASS, name: 'Glass', color: '#bfe6e0' },
  { id: BLOCK.PROGRAMMABLE, name: 'Program', color: PROGRAMMABLE_DEFAULT_COLOR },
];

// Regular (non-programmable) block types a programmable entity can be set to
// leave behind when it duplicates - see scriptBlocks.js's `set_block_type`.
export const ENTITY_BLOCK_TYPES = PLACEABLE_BLOCKS.filter((b) => b.id !== BLOCK.PROGRAMMABLE);

export function isSolid(id) {
  return id !== BLOCK.AIR;
}

export function isTransparent(id) {
  return id === BLOCK.GLASS;
}

// Returns the opaque material index for a given block+face, or -1 if the block
// is not part of the shared opaque mesh (i.e. it's glass, handled separately).
export function faceMaterialIndex(blockId, faceDir) {
  switch (blockId) {
    case BLOCK.DIRT:
      return MAT.DIRT;
    case BLOCK.GRASS:
      if (faceDir === 'top') return MAT.GRASS_TOP;
      if (faceDir === 'bottom') return MAT.DIRT;
      return MAT.GRASS_SIDE;
    case BLOCK.ROCK:
      return MAT.ROCK;
    case BLOCK.WOOD:
      if (faceDir === 'top' || faceDir === 'bottom') return MAT.WOOD_TOP;
      return MAT.WOOD_SIDE;
    default:
      return -1;
  }
}
