// Run against the production preview with Playwright and Chromium installed.
// Each run gets an isolated context, including fresh IndexedDB storage.
const assert = require('node:assert/strict');
async function play(page, native = false) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.waitForFunction(() => window.game?.ready && game.modelContext, null, { timeout: 90000 });
  await page.click('#start-game-btn', { timeout: 90000 });
  await page.waitForFunction(() => game.started);
  const call = async (name, args = {}) => {
    const result = await page.evaluate(
      async ([n, a, native]) => {
        if (!native) return window.webmcp.callTool(n, a);
        const context = document.modelContext ?? navigator.modelContext;
        if (!context || context === game.modelContext) throw Error('Native ModelContext unavailable');
        const tools = await context.getTools();
        const tool = tools.find((t) => t.name === n);
        if (!tool) throw Error('Missing native tool ' + n);
        const out = await context.executeTool(tool, a);
        return typeof out === 'string' ? JSON.parse(out) : out;
      },
      [name, args, native],
    );
    assert.notEqual(result.success, false, name + ' ' + result.message);
    return result;
  };
  await page.evaluate(() => game.setting('distance', 3));
  const count = await page.evaluate(async () => (await webmcp.getTools()).length);
  assert.equal(count, 30);
  console.log('game started', native ? 'native WebMCP' : 'local bridge');
  const state = await call('get_player_state');
  assert.equal(state.gameMode, 'survival');
  await page.keyboard.down('w');
  await page.waitForFunction(() => game.player.physics.position.z < 0);
  await page.keyboard.up('w');
  await page.keyboard.press('e');
  await page.waitForSelector('.workspace');
  await call('give_item', { item: 'oak_log', count: 4 });
  const plank = page
    .locator('.recipe')
    .filter({ has: page.getByText('Oak Planks', { exact: true }) })
    .getByText('Craft', { exact: true });
  await plank.first().click({ timeout: 90000 });
  await page
    .locator('.recipe')
    .filter({ hasText: 'Crafting Table' })
    .getByText('Craft', { exact: true })
    .click();
  await page.keyboard.press('e');
  await page.waitForFunction(() => !game.busy);
  // The keyboard release can land several frames later on software WebGL.
  // Set a repeatable viewpoint before testing line of sight to stations.
  await call('teleport', { x: 0.5, y: 67, z: 0.5 });
  const table = { x: 2, y: 67, z: -2 };
  await call('place_block', { ...table, block: 'crafting_table' });
  await call('look_at', { targetPos: { x: 2.5, y: 67.5, z: -1.5 } });
  assert.equal((await call('get_target_block')).block?.name, 'crafting_table');
  assert.equal((await call('use_held_item', { action: 'use' })).menu, 'table');
  await call('session_control', { action: 'close' });
  const recipe = async (name) => (await call('list_recipes', { filter: name })).recipes[0].index;
  await call('craft_item', { index: await recipe('oak_planks'), times: 2 });
  await call('craft_item', { index: await recipe('stick') });
  await call('craft_item', { index: await recipe('wooden_pickaxe'), ...table });
  const find = async (name) => (await call('list_inventory')).items.find((s) => s.name === name).slotIndex;
  await call('move_inventory_item', { from: await find('wooden_pickaxe'), to: 0 });
  await call('select_hotbar_slot', { slotIndex: 0 });
  console.log('table, pack and pickaxe passed');
  const furnace = { x: 1, y: 67, z: -2 };
  const chest = { x: 2, y: 67, z: -1 };
  await call('place_block', { ...furnace, block: 'furnace' });
  await call('place_block', { ...chest, block: 'chest' });
  for (const item of ['iron_ore', 'coal']) {
    await call('give_item', { item, count: 1 });
    await call('station_action', { ...furnace, action: 'deposit', index: await find(item) });
  }
  await call('look_at', { targetPos: { x: 1.5, y: 67.5, z: -1.5 } });
  assert.equal((await call('use_held_item', { action: 'use' })).menu, 'furnace');
  await page.waitForFunction(() => document.querySelector('.smelt [title="Iron Ingot"]'), null, {
    timeout: 90000,
  });
  await call('station_action', { ...furnace, action: 'withdraw', index: 2 });
  await call('session_control', { action: 'close' });
  await call('station_action', { ...chest, action: 'deposit', index: await find('iron_ingot') });
  console.log('smelting and chest passed');
  await call('set_weather', { weather: 'rain' });
  await call('set_time_of_day', { time: 'night' });
  await call('spawn_mob', { type: 'fox', x: 1, y: 68, z: 1 });
  await call('attack_mob', { mobType: 'fox', damage: 1 });
  await call('get_journey');
  await call('list_available_blocks');
  await call('get_target_block');
  await call('mine_block', { ...table });
  await call('set_game_mode', { mode: 'creative' });
  await call('set_flying', { flying: true, direction: 'up', blocks: 6 });
  await call('move_player', { direction: 'right', distance: 1 });
  await call('build_structure', { type: 'cottage', origin: { x: -16, y: 70, z: 5 }, instant: true });
  await call('undo_last_build');
  await call('build_shape', {
    shape: 'sphere',
    radius: 4,
    origin: { x: 20, y: 80, z: 5 },
    block: 'glass',
    hollow: true,
  });
  await call('clear_area', { x1: 14, x2: 26, y1: 72, y2: 86, z1: 0, z2: 10 });
  await call('set_blocks_batch', {
    blocks: [
      { x: -16, y: 81, z: 1, block: 'signal_lamp' },
      { x: -17, y: 81, z: 1, block: 'glass' },
    ],
    animated: true,
  });
  await call('teleport', { x: 20.5, y: 74, z: -36.5 });
  await call('place_block', { x: 20, y: 74, z: -38, block: 'signal_lamp' });
  assert.match((await call('get_journey')).objective, /Beacon lit/);
  await call('teleport', { x: 320, y: 105, z: 240 });
  await call('teleport', { x: 0.5, y: 69, z: 0.5 });
  await call('session_control', { action: 'save' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.game?.ready && game.modelContext, null, { timeout: 90000 });
  await call('session_control', { action: 'start' });
  assert.equal((await call('inspect_blocks', { x: -16, y: 81, z: 1 })).blockId, 124);
  assert.equal((await call('station_action', { ...chest, action: 'inspect' })).chest[0].id, 'iron_ingot');
  assert.equal((await call('get_player_state')).gameMode, 'creative');
  assert.match((await call('get_journey')).objective, /Beacon lit/);
  // A build and immediate undo can overtake the terrain worker. Check the
  // geometry itself at the intersection of four chunks for stale blocks.
  if (!native) {
    await page.waitForFunction(() => game.nearbyReady() && !game.chunkManager.job);
    const observed = await page.evaluate(async () => {
      const cm = game.chunkManager;
      const blocks = [-1, 0].flatMap((x) => [-1, 0].map((z) => ({ x, y: 121, z, block: 'stone' })));
      const chunks = blocks.map(({ x, z }) => cm.getChunk(x, z));
      const original = chunks.map((c) => c.solidMesh.sourceGeometry);
      const placed = await webmcp.callTool('set_blocks_batch', { blocks });
      const outstanding = cm.inFlight.length;
      const undone = await webmcp.callTool('undo_last_build', {});
      if (!placed.success || !undone.success) throw Error('Overlapping edits failed');
      const limit = performance.now() + 30000;
      while (
        chunks.some(
          (c, i) => cm.inFlight.includes(c) || cm.dirty.has(c) || c.solidMesh.sourceGeometry === original[i],
        )
      ) {
        if (performance.now() > limit) throw Error('Stale border mesh');
        await new Promise(requestAnimationFrame);
      }
      return {
        outstanding,
        restored:
          chunks.every((c) => c.solidMesh.sourceGeometry.userData.maxY <= 121) &&
          blocks.every((b) => cm.getBlock(b.x, b.y, b.z) === 0),
      };
    });
    assert.equal(observed.outstanding, 4);
    assert.ok(observed.restored);
  }
  assert.deepEqual(errors, []);
  console.log('PASS: keyboard, inventory, recipes, furnace, chest, all 30 tools, unload and reload');
}
module.exports = play;
