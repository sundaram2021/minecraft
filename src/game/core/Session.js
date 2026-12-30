import { BLOCK_DEFS, BLOCKS } from '../world/Blocks.js';
import { chestManager } from '../world/ChestManager.js';
import { furnaceManager } from '../world/FurnaceManager.js';
import { worldStorage } from '../storage/WorldStorage.js';
import { itemAtlas } from '../crafting/ItemAtlas.js';

export function snapshot(game) {
  const { player: p, cameraController: c, skybox, weather } = game;
  return {
    version: 3,
    playerPos: { ...p.physics.position },
    yaw: c.yaw,
    pitch: c.pitch,
    health: p.health,
    hunger: p.hunger,
    oxygen: p.oxygen,
    inventory: p.inventory,
    selected: p.selectedHotbarIndex,
    gameMode: p.gameMode,
    flying: p.physics.isFlying,
    timeOfDay: skybox.timeOfDay,
    day: game.day,
    progress: game.progress,
    weather: {
      isRaining: weather.isRaining,
      isSnowing: weather.isSnowing,
      timer: weather.timer,
      intensity: weather.intensity,
    },
    edits: Array.from(game.chunkManager.edits, ([key, edits]) => [key, Array.from(edits)]),
    levels: [...game.water.levels],
    pending: [...game.water.queue],
    chests: [...chestManager.chests],
    furnaces: [...furnaceManager.furnaces],
    crops: [...game.crops],
    drops: game.itemDrops.map((d) => ({
      id: d.itemId,
      count: d.count,
      ...d.position,
      age: d.age,
      durability: d.durability,
      maxDurability: d.maxDurability,
    })),
  };
}
const coord = (n) => Number.isFinite(n) && Math.abs(n) <= 1e6;
const validPos = (p) => p && [p.x, p.y, p.z].every(coord);
const validSlot = (s) =>
  s === null ||
  (s &&
    Number.isInteger(s.count) &&
    s.count > 0 &&
    s.count <= 64 &&
    (typeof s.id === 'number'
      ? s.id > 0 && !!BLOCK_DEFS[s.id]
      : typeof s.id === 'string' && Object.hasOwn(itemAtlas.cache, s.id)) &&
    (s.durability === undefined ||
      (Number.isInteger(s.durability) &&
        s.durability > 0 &&
        Number.isInteger(s.maxDurability) &&
        s.maxDurability >= s.durability)));
const slots = (a, len) => Array.isArray(a) && a.length === len && a.every(validSlot);
const pairs = (arr, n, check) =>
  Array.isArray(arr) &&
  arr.every(
    (pair) =>
      Array.isArray(pair) &&
      pair.length === 2 &&
      typeof pair[0] === 'string' &&
      pair[0].split(',').length === n &&
      pair[0].split(',').every((v) => /^-?\d+$/.test(v) && coord(Number(v))) &&
      check(pair[1]),
  );
export function validSave(s) {
  return (
    validPos(s?.playerPos) &&
    ['creative', 'survival'].includes(s.gameMode) &&
    slots(s.inventory, 36) &&
    [s.health, s.hunger, s.oxygen ?? 20].every((v) => Number.isFinite(v) && v >= 0 && v <= 20) &&
    [s.timeOfDay, s.pitch ?? 0, s.yaw ?? 0, s.day ?? 1, s.progress ?? 0].every(Number.isFinite) &&
    Number.isInteger(s.selected ?? 0) &&
    (s.selected ?? 0) >= 0 &&
    (s.selected ?? 0) < 9 &&
    pairs(
      s.edits ?? [],
      2,
      (a) =>
        Array.isArray(a) &&
        a.every(
          (e) =>
            Array.isArray(e) &&
            e.length === 2 &&
            Number.isInteger(e[0]) &&
            e[0] >= 0 &&
            e[0] < 32768 &&
            Number.isInteger(e[1]) &&
            !!BLOCK_DEFS[e[1]],
        ),
    ) &&
    pairs(s.levels ?? [], 3, (v) => Number.isInteger(v) && v > 0 && v <= 6) &&
    Array.isArray(s.pending ?? []) &&
    (s.pending ?? []).every((k) => typeof k === 'string' && /^-?\d+,-?\d+,-?\d+$/.test(k)) &&
    pairs(s.chests ?? [], 3, (a) => slots(a, 27)) &&
    pairs(s.crops ?? [], 3, Number.isFinite) &&
    pairs(
      s.furnaces ?? [],
      3,
      (f) =>
        f &&
        [f.input, f.fuel, f.output].every(validSlot) &&
        [f.cookTime, f.burnTime, f.burnTotal].every(Number.isFinite),
    ) &&
    Array.isArray(s.drops ?? []) &&
    (s.drops ?? []).every((d) => validPos(d) && validSlot(d) && Number.isFinite(d.age))
  );
}

export function restore(game, s) {
  if (!validSave(s)) throw Error('Invalid world file');
  const { player: p, chunkManager: cm, cameraController: c } = game;
  game.movement.active?.cancel();
  game.cancelBuild();
  game.webMcpUndoStack = [];
  game.mobManager.clear();
  game.arrows.clear();
  for (const d of game.itemDrops) d.dispose();
  game.itemDrops = [];
  for (const chunk of cm.chunks.values()) cm.unload(chunk);
  cm.center = null;
  cm.edits = new Map((s.edits ?? []).map(([key, arr]) => [key, new Map(arr)]));
  chestManager.chests = new Map(s.chests);
  furnaceManager.furnaces = new Map(s.furnaces);
  game.crops = new Map(s.crops);
  game.water.levels = new Map(s.levels);
  game.water.queue = new Set(s.pending);
  game.day = s.day ?? 1;
  game.progress = s.progress ?? 0;
  p.physics.position.copy(s.playerPos);
  p.physics.velocity.set(0, 0, 0);
  p.physics.isFlying = s.gameMode === 'creative' && !!s.flying;
  p.wasInAir = false;
  Object.assign(p, {
    health: s.health,
    hunger: s.hunger,
    oxygen: s.oxygen ?? 20,
    inventory: s.inventory,
    gameMode: s.gameMode,
    selectedHotbarIndex: s.selected ?? 0,
  });
  if ((s.version ?? 1) < 3 && s.gameMode === 'survival') p.supplyTools();
  c.yaw = s.yaw ?? 0;
  c.pitch = s.pitch ?? -0.14;
  c.updateLook(0, 0);
  game.skybox.setTimeOfDay(s.timeOfDay);
  if (s.weather) {
    for (const key of ['isRaining', 'isSnowing', 'intensity', 'timer'])
      if (typeof s.weather[key] === typeof game.weather[key]) game.weather[key] = s.weather[key];
  }
  cm.loadChunk(Math.floor(s.playerPos.x / 16), Math.floor(s.playerPos.z / 16));
  // The v3 spawn ledge is one block higher along the old river bank.
  const pos = p.physics.position;
  if (
    (s.version ?? 1) < 3 &&
    pos.x >= 0 &&
    pos.x < 6 &&
    pos.z >= -5 &&
    pos.z < -2 &&
    pos.y >= 65 &&
    pos.y < 67
  ) {
    const x = Math.floor(pos.x),
      z = Math.floor(pos.z);
    if (cm.getBlock(x, Math.floor(pos.y), z) === BLOCKS.GRASS) pos.y = Math.floor(pos.y) + 1;
  }
  cm.update(p.physics.position);
  for (const d of s.drops ?? []) {
    const drop = game.spawnItemDrop(d.id, d.count, d.x, d.y, d.z, d);
    drop.velocity.set(0, 0, 0);
    drop.age = d.age;
  }
  game.broadcastUI();
}
export async function save(game) {
  if (!game.started) return false;
  try {
    return await worldStorage.saveWorld('autosave', snapshot(game));
  } catch {
    return false;
  }
}
