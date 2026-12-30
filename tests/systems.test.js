import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCKS as B, BLOCK_DEFS, getBlockDef } from '../src/game/world/Blocks.js';
import { RECIPES } from '../src/game/crafting/Recipes.js';
import { craft, insert, move, requirements, stack, needsTable } from '../src/game/crafting/Inventory.js';
import { FurnaceManager } from '../src/game/world/FurnaceManager.js';
import { SimplexNoise } from '../src/game/world/SimplexNoise.js';
import { BiomeGenerator } from '../src/game/world/BiomeGenerator.js';
import { WorldGen } from '../src/game/world/WorldGen.js';
import { Chunk } from '../src/game/world/Chunk.js';
import { WaterFlow } from '../src/game/world/WaterFlow.js';
import { Player } from '../src/game/entities/Player.js';
import { StructureBuilder } from '../src/game/world/StructureBuilder.js';

const pack = () => Array(36).fill(null);
test('all recipes conserve ingredients and enforce the right station', () => {
  for (const r of RECIPES) {
    const slots = pack();
    assert.ok(r.result.id);
    for (const cost of requirements(r)) {
      assert.ok(cost.id);
      assert.ok(insert(slots, cost));
    }
    if (needsTable(r)) {
      const before = structuredClone(slots);
      assert.equal(craft(slots, r, false), false);
      assert.deepEqual(slots, before);
    }
    assert.ok(craft(slots, r, true), String(r.result.id));
    assert.deepEqual(slots.filter(Boolean), [r.result]);
  }
});
test('tools never stack and a failed transfer never duplicates an item', () => {
  const slots = [stack('coal', 63), stack('apple', 64)];
  assert.equal(insert(slots, stack('coal', 2)), false);
  assert.equal(slots[0].count, 63);
  assert.ok(move(slots, 1, 0));
  assert.ok(insert([null, null], { ...stack('iron_pickaxe'), count: 2 }));
  assert.equal(insert([null], { ...stack('iron_pickaxe'), count: 2 }), false);
  const split = [stack('coal', 20), null];
  assert.ok(move(split, 0, 1, true));
  assert.deepEqual(
    split.map((s) => s.count),
    [19, 1],
  );
});
test('crafting allows mixed planks, rolls back on overflow, rejects invalid counts', () => {
  const bench = RECIPES.find((r) => r.result.id === B.CRAFTING_TABLE);
  const slots = [stack(B.BIRCH_PLANKS, 2), stack(B.SPRUCE_PLANKS, 2)];
  assert.ok(craft(slots, bench));
  for (const n of [0, -1, 1.5, 65, Infinity]) {
    assert.equal(craft(slots, bench, true, n), false);
  }
  const full = [stack(B.OAK_LOG, 5)];
  assert.equal(craft(full, RECIPES[0]), false);
  assert.deepEqual(full, [stack(B.OAK_LOG, 5)]);
});
test('furnace consumes fuel, produces iron and stops on a full output', () => {
  const engine = new FurnaceManager();
  const f = engine.getOrCreate(-4, 20, 5);
  f.input = stack(B.IRON_ORE, 2);
  f.fuel = stack('coal');
  for (let i = 0; i < 600; i++) engine.update(1 / 60);
  assert.deepEqual(f.output, stack('iron_ingot'));
  assert.equal(f.fuel, null);
  f.output.count = 64;
  for (let i = 0; i < 700; i++) engine.update(1 / 60);
  assert.equal(f.input.count, 1);
});
test('world chunks repeat exactly across regeneration, including negative coordinates and the tower', () => {
  const noise = new SimplexNoise(1337);
  const world = new WorldGen(noise, new BiomeGenerator(noise));
  function make(x, z) {
    const c = new Chunk(x, z);
    world.generateChunkData(x, z, c.blocks);
    return c;
  }
  for (const [x, z] of [
    [-1, -1],
    [0, 0],
    [1, -3],
    [-22, 14],
    [10, 15],
  ]) {
    const c = make(x, z);
    assert.deepEqual(c.blocks, make(x, z).blocks);
    for (const id of new Set(c.blocks)) assert.ok(BLOCK_DEFS[id]);
  }
  assert.equal(make(1, -3).getBlock(3, 74, 8), B.CRAFTING_TABLE);
  assert.equal(make(0, -1).getBlock(0, 62, 0), B.WATER);
  assert.equal(make(0, 0).getBlock(0, 66, 0), B.GRASS);
});
test('all six structures have valid blocks and integer coordinates', () => {
  for (const name of ['cottage', 'castle', 'watchtower', 'fountain', 'pyramid', 'portal']) {
    const blocks = StructureBuilder.getStructureBlocks(name, -7, 70, 9);
    assert.ok(blocks.length > 10);
    for (const { x, y, z, blockId } of blocks) {
      assert.ok(BLOCK_DEFS[blockId], name);
      assert.ok([x, y, z].every(Number.isInteger));
    }
  }
});
test('fluid falls and spreads, then drains after source removal', () => {
  const map = new Map();
  const world = {
    getChunk: () => true,
    getBlock: (x, y, z) => (y <= 10 ? B.STONE : map.get([x, y, z].join()) || B.AIR),
    setBlock(x, y, z, id) {
      const key = [x, y, z].join();
      const old = this.getBlock(x, y, z);
      if (old === id) return false;
      if (id === B.AIR) map.delete(key);
      else map.set(key, id);
      flow.changed(x, y, z, old, id);
      return true;
    },
  };
  const flow = new WaterFlow(world);
  world.setBlock(0, 15, 0, B.WATER);
  for (let i = 0; i < 40; i++) flow.update(0.2);
  assert.equal(world.getBlock(3, 11, 0), B.WATER);
  assert.equal(world.getBlock(7, 11, 0), B.AIR);
  world.setBlock(0, 15, 0, B.AIR);
  for (let i = 0; i < 80; i++) flow.update(0.2);
  assert.equal(map.size, 0);
});
test('player can walk, cannot cross a wall, and can jump onto a block', () => {
  const world = { getBlock: (x, y, z) => (y < 66 || (y === 66 && z < 0) ? B.STONE : B.AIR) };
  const p = new Player(world);
  p.physics.position.set(0.5, 66, 2);
  for (let i = 0; i < 100; i++) p.update(1 / 90, { forward: true }, 0);
  assert.ok(p.physics.position.z < 1 && p.physics.position.z >= 0.299);
  for (let i = 0; i < 95; i++) p.update(1 / 90, { forward: true, jump: i < 5 }, 0);
  assert.ok(p.physics.position.z < 0);
  assert.equal(p.physics.position.y, 67);
  assert.ok(getBlockDef(world.getBlock(0, 66, -1)).solid);
});

import { Movement } from '../src/game/webmcp/Movement.js';
import { Arrows } from '../src/game/entities/Arrows.js';
import { Vector3, Scene } from 'three';

test('half steps lift the player and a low ceiling prevents stepping up', () => {
  for (const roof of [true, false]) {
    const world = {
      getBlock: (x, y, z) =>
        y < 66 || (roof && y === 68) ? B.STONE : y === 66 && z < 0 ? B.OAK_SLAB : B.AIR,
    };
    const p = new Player(world);
    p.physics.position.set(0.5, 66, 2);
    for (let i = 0; i < 100; i++) p.update(1 / 90, { forward: true }, 0);
    assert.equal(p.physics.position.y, roof ? 66 : 66.5);
    assert.equal(p.physics.position.z < 0, !roof);
  }
});
test('a WebMCP walk stops at a wall and cancelling releases the controls', async () => {
  const player = new Player({ getBlock: (x, y, z) => (y < 66 || z < 0 ? B.STONE : B.AIR) });
  player.physics.position.set(0.5, 66, 2);
  const move = new Movement();
  const pending = move.begin({ player }, { direction: 'forward', distance: 5 });
  for (let i = 0; i < 100 && move.active; i++) {
    player.update(1 / 90, move.active.keys, 0);
    move.active.after(1 / 90);
  }
  assert.equal((await pending).message, 'Path blocked.');
  assert.ok(player.physics.position.z >= 0.299);
  const controller = new AbortController();
  const back = move.begin({ player }, { direction: 'backward', distance: 2 }, controller);
  controller.abort();
  assert.equal((await back).success, false);
  assert.equal(move.active, null);
});
test('arrows drop in flight, collide with walls and fly over half-height cover', () => {
  const mob = {
    position: new Vector3(0.5, 66, -3),
    health: 20,
    takeDamage(n) {
      this.health -= n;
    },
  };
  for (const wall of [B.STONE, B.STONE_SLAB]) {
    const world = { getBlock: (x, y, z) => (z === -1 && y === 66 ? wall : B.AIR) };
    const scene = new Scene();
    const arrows = new Arrows(scene, world, { mobs: [mob] });
    arrows.fire(new Vector3(0.5, 66.9, 2), new Vector3(0, 0, -1));
    arrows.update(0.05);
    assert.ok(arrows.active[0].mesh.position.y < 66.9);
    arrows.update(0.2);
    assert.equal(mob.health, wall === B.STONE ? 20 : 11);
    assert.equal(scene.children.length, 0);
    arrows.dispose();
  }
});

test('the player can swim from the riverbed onto a one-block bank and recover oxygen', () => {
  const world = {
    getBlock: (x, y, z) => (y < 59 || (z < 0 && y <= 63) ? B.STONE : y < 63 ? B.WATER : B.AIR),
  };
  const player = new Player(world);
  const p = player.physics;
  p.position.set(0.5, 59, 3);
  const tick = (keys, n) => {
    for (let i = 0; i < n; i++) player.update(1 / 90, keys, 0);
  };
  tick({}, 180);
  assert.ok(p.headInWater);
  assert.ok(player.oxygen < 16);
  tick({ jump: true, forward: true }, 330);
  assert.ok(p.position.z < 0);
  assert.ok(p.position.y >= 64);
  assert.ok(!p.inWater);
  assert.equal(player.oxygen, 20);
});

test('the field kit is usable, and upgrades never replace earned equipment', () => {
  const player = new Player({});
  assert.deepEqual(
    player.inventory.slice(0, 9).map((s) => s?.id),
    [
      'wooden_axe',
      'wooden_pickaxe',
      'wooden_sword',
      'wooden_shovel',
      'wooden_hoe',
      'bow',
      B.TORCH,
      'apple',
      'wheat_seeds',
    ],
  );
  for (const item of player.inventory.slice(0, 6)) assert.ok(item.durability > 0, item.id);
  assert.deepEqual(player.inventory[9], stack('arrow', 12));
  player.inventory = pack();
  player.inventory[0] = stack('iron_pickaxe');
  player.inventory[0].durability--;
  player.inventory[2] = stack('apple', 3);
  const before = structuredClone(player.inventory);
  player.supplyTools();
  assert.deepEqual(player.inventory[0], before[0]);
  assert.deepEqual(player.inventory[2], before[2]);
  assert.ok(!player.inventory.some((s) => s?.id === 'wooden_pickaxe'));
  const granted = structuredClone(player.inventory);
  player.supplyTools();
  assert.deepEqual(player.inventory, granted);
  player.inventory = pack().fill(stack(B.STONE, 64));
  player.supplyTools();
  assert.deepEqual(player.inventory, pack().fill(stack(B.STONE, 64)));
});

test('walking starts and stops within a handful of frames, and short jumps are buffered', () => {
  const p = new Player({ getBlock: (_x, y) => (y < 66 ? B.STONE : B.AIR) }).physics;
  p.position.set(0.5, 66, 0.5);
  const tick = (keys = {}) => p.update(1 / 90, keys, 0);
  tick();
  for (let i = 0; i < 6; i++) tick({ forward: true });
  assert.ok(-p.velocity.z > p.walkSpeed * 0.9);
  for (let i = 0; i < 6; i++) tick();
  assert.ok(Math.abs(p.velocity.z) < 0.2);
  p.position.y = 66.04;
  p.onGround = false;
  p.lastGrounded = 0.5;
  p.velocity.y = -2;
  tick({ jump: true });
  for (let i = 0; i < 5; i++) tick();
  assert.ok(p.velocity.y > 5);
});

test('a tap between frames survives for one step and blur clears pending input', async () => {
  const { InputManager } = await import('../src/game/core/InputManager.js');
  class TestInput extends InputManager {
    bindEvents() {}
  }
  const input = new TestInput();
  input.started = input.active = () => true;
  const tap = (code) => {
    input.handleKeyDown({ code, target: {}, preventDefault() {} });
    input.handleKeyUp({ code });
  };
  tap('KeyW');
  tap('Space');
  const first = { ...input.sampleKeys() };
  assert.ok(first.forward && first.jump);
  assert.ok(!input.sampleKeys().forward && !input.sampleKeys().jump);
  input.handleKeyDown({ code: 'KeyW', target: {} });
  assert.ok(input.sampleKeys().sprint);
  tap('KeyD');
  input.resetTransientState();
  assert.ok(!Object.values(input.sampleKeys()).some(Boolean));
  const slots = [];
  input.onHotbarSelect = (i) => slots.push(i);
  tap('Digit8');
  tap('Numpad3');
  assert.deepEqual(slots, [7, 2]);
});
