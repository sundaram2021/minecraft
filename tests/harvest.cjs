// Fresh survival save. No give_item, instant mining or world-changing fixtures.
const assert = require('node:assert/strict');
module.exports = async function harvest(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.waitForFunction(() => window.game?.ready && game.modelContext, null, { timeout: 90000 });
  await page.click('#start-game-btn', { timeout: 60000 });
  await page.waitForFunction(() => game.started && game.inputManager.isPointerLocked);
  const call = (name, args = {}) =>
    page.evaluate(([name, args]) => webmcp.callTool(name, args), [name, args]);
  const aim = () => call('look_at', { targetPos: { x: -4.5, y: 68.5, z: -1.5 } });
  const frame = () =>
    page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(true))));
  const before = (await call('list_inventory')).items;
  assert.equal(before[0].name, 'wooden_axe');
  assert.ok(!before.some((s) => s.name === 'oak_log'));
  const icons = page.locator('.hotbar .slot img');
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('.hotbar .slot img')].filter(
        (img) => img.naturalWidth > 0 && img.width >= 40,
      ).length === 9,
  );
  assert.equal(await icons.count(), 9);
  await page.keyboard.press('2');
  await page.waitForFunction(() => game.handViewModel.currentSlot?.id === 'wooden_pickaxe');
  await page.keyboard.press('1');
  await page.waitForFunction(() => game.handViewModel.currentSlot?.id === 'wooden_axe');
  await aim();
  assert.equal((await call('get_target_block')).block.name, 'oak_log');
  await page.mouse.down();
  // Chromium can move the cursor on pointer capture. Reacquire the target.
  await frame();
  await aim();
  await page.waitForFunction(() => game.chunkManager.getBlock(-5, 68, -2) === 0, null, { timeout: 45000 });
  await page.mouse.up();
  await frame();
  await aim();
  await page.keyboard.down('w');
  await page.waitForFunction(() => game.player.physics.position.x <= -3, null, { timeout: 45000 });
  await page.keyboard.up('w');
  await page.waitForFunction(() => game.player.inventory.some((s) => s?.id === 5));
  const items = (await call('list_inventory')).items;
  assert.equal(items[0].durability, before[0].durability - 1);
  assert.ok(items.some((s) => s.name === 'oak_log'));
  await page.keyboard.press('e');
  await page.waitForSelector('.workspace');
  const plank = page
    .locator('.recipe')
    .filter({ has: page.getByText('Oak Planks', { exact: true }) })
    .getByText('Craft', { exact: true });
  await plank.first().click();
  assert.ok((await call('list_inventory')).items.some((s) => s.name === 'oak_planks' && s.count === 4));
  assert.deepEqual(errors, []);
  console.log('PASS: chopped oak, walked to drop, picked up wood, crafted planks and verified wear');
};
