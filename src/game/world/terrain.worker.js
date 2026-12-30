import { SimplexNoise } from './SimplexNoise.js';
import { BiomeGenerator } from './BiomeGenerator.js';
import { WorldGen } from './WorldGen.js';
import { Chunk } from './Chunk.js';
import { VoxelMesher } from './VoxelMesher.js';

const noise = new SimplexNoise(1337);
const generator = new WorldGen(noise, new BiomeGenerator(noise));
let atlas;

self.onmessage = ({ data }) => {
  if (data.atlas) {
    atlas = data.atlas;
    return;
  }
  const { cx, cz, blocks, neighbors } = data;
  const chunk = new Chunk(cx, cz);
  if (!blocks) {
    generator.generateChunkData(cx, cz, chunk.blocks);
    self.postMessage({ blocks: chunk.blocks }, [chunk.blocks.buffer]);
    return;
  }
  chunk.blocks = blocks;
  for (const [side, array] of Object.entries(neighbors)) {
    const row = side === 'north' || side === 'south';
    chunk.neighbors[side] = {
      getBlock(x, y, z) {
        const i = row ? x : z;
        return i < 0 || i >= 16 ? 0 : (array[y * 16 + i] ?? 0);
      },
    };
  }
  const transfer = [];
  function pack(geo) {
    if (!geo) return null;
    const attrs = { index: geo.index.array };
    for (const [name, attribute] of Object.entries(geo.attributes)) attrs[name] = attribute.array;
    transfer.push(...Object.values(attrs).map((a) => a.buffer));
    return attrs;
  }
  const { solidGeo, transGeo } = VoxelMesher.buildChunkGeometry(chunk, atlas);
  if (solidGeo) transfer.push(solidGeo.userData.cells.buffer);
  self.postMessage({ solid: pack(solidGeo), water: pack(transGeo), range: solidGeo?.userData }, transfer);
};
