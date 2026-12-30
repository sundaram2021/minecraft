// The starting basin fades into the larger noise-driven world. All coordinates
// here are global, so trees and the beacon can cross chunk seams.
import { BLOCKS as B } from './Blocks.js';

export function hash(x, z) {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function valleyHeight(x, z, base, noise) {
  const d = Math.hypot(x, z);
  if (d > 104) return base;
  const river = z + 16 + Math.sin(x * 0.13) * 4 + Math.sin(x * 0.04) * 8;
  const bank = Math.abs(river);
  const hill = Math.min(1, Math.max(0, (bank - 5) / 12));
  const ridge = (a, b, r, h) => Math.max(0, 1 - Math.hypot(x - a, z - b) / r) * h;
  const peaks = Math.max(
    ridge(-29, -54, 24, 32),
    ridge(2, -65, 21, 28),
    ridge(37, -62, 24, 35),
    ridge(-50, 22, 24, 22),
  );
  const rough = noise.fbm2D(x * 0.043, z * 0.043, 3, 2, 0.5);
  let y = 58 + Math.min(5, bank * 0.8) + hill * (4 + rough * 4 + peaks * (1 + rough * 0.34));
  // Grassy landing, gently stepped down to the water.
  if (Math.abs(x) < 12 && z >= -9 && z <= 7) {
    const w = Math.min(1, (12 - Math.abs(x)) / 6, (z + 9) / 4, (7 - z) / 4);
    y += (66 + Math.min(0, (z + 2) * 0.7) - y) * w;
  }
  // A level grassy lip at the edge of the initial clearing.
  if(x>=0 && x<=5 && z>=-5 && z<=-3)y=Math.max(y,z===-5?65:66)
  const shelf = Math.max(0, Math.min(1, (15 - Math.hypot(x - 20, z + 38)) / 9));
  y += (72 - y) * shelf;
  const t = Math.min(1, Math.max(0, (d - 70) / 34));
  return Math.round(y + (base - y) * t * t * (3 - 2 * t));
}

export function decorateValley(gen, cx, cz, blocks) {
  const x0 = cx * 16,
    z0 = cz * 16;
  const put = (x, y, z, id, empty = false) => {
    if (x < x0 || x >= x0 + 16 || z < z0 || z >= z0 + 16 || y >= 128) return;
    const i = y * 256 + (z - z0) * 16 + x - x0;
    if (!empty || !blocks[i]) blocks[i] = id;
  };
  for (let z = z0 - 3; z < z0 + 19; z++)
    for (let x = x0 - 3; x < x0 + 19; x++) {
      if (Math.hypot(x, z) > 70 || Math.hypot(x - 20, z + 38) < 7) continue;
      const home = (x === -5 && z === -2) || (x === 7 && z === -3);
      const meadow = Math.hypot(x, z) < 9 || (z < 0 && z > -36 && x > 2 && x < 22 && x < -z * 0.95);
      const tree = home || (!meadow && hash(x, z) < 0.032 && (z > -26 || Math.abs(x) > 6));
      const roll = hash(x + 93, z - 777);
      if (!tree && roll > 0.34) continue;
      const h = gen.getHeight(x, z) + 1;
      if (h < 65 || h > 83) continue;
      if (!tree) {
        if (Math.abs(x) < 3 && z >= -4 && z <= 2) continue;
        put(
          x,
          h,
          z,
          roll < 0.042 ? B.POPPY : roll < 0.079 ? B.DANDELION : roll < 0.11 ? B.ASTER : B.TALL_GRASS,
          true,
        );
        continue;
      }
      const pine = !home && (z < -20 || hash(z, x) < 0.4);
      const gold = !pine && (home ? x > 0 : hash(z, x) > 0.78);
      const height = home ? 7 : (pine ? 8 : 5) + Math.floor(roll * 3);
      for (let i = 0; i < height; i++) put(x, h + i, z, pine ? B.SPRUCE_LOG : gold ? B.BIRCH_LOG : B.OAK_LOG);
      for (let i = pine ? 2 : height - 3; i <= height + 1; i++) {
        const r = pine ? Math.min(Math.ceil((height + 1 - i) / 3), i % 2 ? 1 : 3) : i >= height ? 1 : 2;
        for (let a = -r; a <= r; a++)
          for (let b = -r; b <= r; b++) {
            if (a * a + b * b > r * r + 1 || (Math.abs(a) + Math.abs(b) > 2 && hash(x + a, z + b) < 0.14))
              continue;
            put(x + a, h + i, z + b, pine ? B.SPRUCE_LEAVES : gold ? B.BIRCH_LEAVES : B.OAK_LEAVES, true);
          }
      }
    }
  // Spring flows out of a stone lip and down to the river. The channel is
  // composed of editable water voxels, including the vertical fall.
  for (let x = 11; x <= 14; x++)
    for (let z = -36; z <= -26; z++) {
      const ledge = z < -27;
      const top = ledge ? 70 : z === -27 ? 70 : 62;
      const h = gen.getHeight(x, z);
      if (x === 11 || x === 14) {
        if (ledge) for (let y = h; y <= 70; y++) put(x, y, z, B.MOSSY_COBBLESTONE);
        continue;
      }
      if (ledge) for (let y = h; y <= 69; y++) put(x, y, z, B.STONE);
      for (let y = ledge ? 70 : 62; y <= top; y++) put(x, y, z, B.WATER);
      for (let y = top + 1; y < 81; y++) put(x, y, z, B.AIR);
    }
  if (x0 > 26 || x0 + 15 < 15 || z0 > -33 || z0 + 15 < -43) return;
  // A walk-in signal tower with a stocked work area and a copper roof.
  const set = (x, y, z, id) => put(20 + x, 73 + y, -38 + z, id);
  for (let x = -4; x <= 4; x++)
    for (let z = -4; z <= 4; z++) {
      const r = Math.max(Math.abs(x), Math.abs(z));
      if (r <= 3) {
        set(x, 0, z, B.STONE_BRICKS);
        for (let y = 1; y <= 9; y++) {
          const window = (y === 3 || y === 7) && (!x || !z);
          const doorway = z === 3 && !x && y < 4;
          const trim = Math.abs(x) === 3 && Math.abs(z) === 3;
          set(
            x,
            y,
            z,
            r < 3 || doorway
              ? B.AIR
              : trim
                ? B.SPRUCE_LOG
                : window
                  ? B.GLOWSTONE
                  : y === 5
                    ? B.SPRUCE_PLANKS
                    : B.STONE_BRICKS,
          );
        }
      }
      if (r < 2 && z === 4) set(x, 0, z, B.COBBLESTONE);
      set(x, 10, z, B.SPRUCE_PLANKS);
      if (r === 4) set(x, 11, z, B.OAK_FENCE);
      if (Math.abs(x) === 2 && Math.abs(z) === 2) for (let i = 11; i <= 14; i++) set(x, i, z, B.SPRUCE_LOG);
      if (r <= 1) for (let i = 11; i <= 13; i++) set(x, i, z, B.GLOWSTONE);
      if (r <= 3) set(x, 17 - r, z, r === 3 ? B.ACACIA_PLANKS : B.ORANGE_TERRACOTTA);
    }
  for (let i = 18; i <= 21; i++) set(0, i, 0, B.SPRUCE_LOG);
  for (let x = 1; x <= 4; x++) set(x, x < 3 ? 21 : 20, 0, B.RED_WOOL);
  set(-2, 1, -2, B.CHEST);
  set(-1, 1, -2, B.CRAFTING_TABLE);
  set(0, 1, -2, B.FURNACE);
  set(1, 1, -2, B.TORCH);
}
