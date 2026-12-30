import { BLOCKS as B } from './Blocks.js';

// Local bounds shared by terrain rendering and collision. A missing entry
// means that the block uses its normal unit cube or plant geometry.
const slab = [[0, 0, 0, 1, 0.5, 1]];
const shapes = {
  [B.OAK_SLAB]: slab,
  [B.STONE_SLAB]: slab,
  [B.COBBLESTONE_SLAB]: slab,
  [B.OAK_STAIRS]: [...slab, [0, 0.5, 0, 1, 1, 0.5]],
  [B.IRON_BARS]: [
    [0.4375, 0, 0, 0.5625, 1, 1],
    [0, 0, 0.4375, 1, 1, 0.5625],
  ],
  [B.TORCH]: [
    [0.44, 0, 0.44, 0.56, 0.57, 0.56, 'oak_log_side'],
    [0.4, 0.57, 0.4, 0.6, 0.78, 0.6, 'glowstone'],
  ],
};
const fences = new Map();
export function parts(id, world, x, y, z) {
  if (id !== B.OAK_FENCE) return shapes[id];
  let mask = 0;
  if (world.getBlock(x - 1, y, z) === id) mask |= 1;
  if (world.getBlock(x + 1, y, z) === id) mask |= 2;
  if (world.getBlock(x, y, z - 1) === id) mask |= 4;
  if (world.getBlock(x, y, z + 1) === id) mask |= 8;
  if (!fences.has(mask)) {
    const boxes = [[0.375, 0, 0.375, 0.625, 1, 0.625]];
    for (const h of [0.31, 0.72]) {
      if (mask & 1) boxes.push([0, h, 0.44, 0.375, h + 0.14, 0.56]);
      if (mask & 2) boxes.push([0.625, h, 0.44, 1, h + 0.14, 0.56]);
      if (mask & 4) boxes.push([0.44, h, 0, 0.56, h + 0.14, 0.375]);
      if (mask & 8) boxes.push([0.44, h, 0.625, 0.56, h + 0.14, 1]);
    }
    fences.set(mask, boxes);
  }
  return fences.get(mask);
}
