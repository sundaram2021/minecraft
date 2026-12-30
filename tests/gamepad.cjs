// Only the device snapshots are simulated. Chromium runs the production
// input poll, menus, player physics, WebGL renderer and streaming workers.
const assert = require('node:assert/strict');
module.exports = async function gamepad(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.waitForFunction(
    () => window.game?.ready && game.modelContext && document.querySelector('#start-game-btn:enabled'),
  );
  const stats = await page.evaluate(async () => {
    const controller = {
      mapping: 'standard',
      index: 0,
      connected: true,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    };
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [controller.connected ? controller : null],
    });
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(performance.now())));
    const press = async (...buttons) => {
      for (let i = 0; i < controller.buttons.length; i++) {
        const b = controller.buttons[i];
        b.pressed = buttons.includes(i);
        b.value = Number(b.pressed);
      }
      return frame();
    };
    const check = (ok, why) => {
      if (!ok) throw Error(why);
    };
    const until = async (fn, why) => {
      const end = performance.now() + 30000;
      while (!fn()) {
        check(performance.now() < end, why);
        await frame();
      }
    };
    await frame();
    await press(13);
    await press();
    await press(13);
    check(document.activeElement.matches('.mode'), 'D-pad missed mode selector');
    await press();
    await press(0);
    await until(() => document.querySelector('.mode[aria-label*=creative]'), 'Mode change missed');
    await press();
    await press(9);
    check(game.started && game.player.gameMode === 'creative', 'Start button missed');
    await press();
    const call = async (name, args) => {
      const out = await webmcp.callTool(name, args);
      check(out.success, name + ' ' + out.message);
    };
    await call('set_weather', { weather: 'rain' });
    for (let i = 0; i < 20; i++)
      await call('spawn_mob', {
        type: ['pig', 'cow', 'sheep', 'fox'][i % 4],
        x: (i % 10) - 5,
        z: -5 - (i % 6),
        y: 69,
      });
    const cm = game.chunkManager,
      p = game.player.physics;
    await until(() => !cm.job && p.onGround, 'Spawn not ready');
    const responses = [];
    for (let i = 0; i < 8; i++) {
      const prev = game.player.selectedHotbarIndex;
      const next = (prev + (i % 2 ? 8 : 1)) % 9;
      const f = game.renderer.info.render.frame;
      const begin = performance.now();
      const end = await press(i % 2 ? 4 : 5);
      check(
        game.player.selectedHotbarIndex === next &&
          game.handViewModel.currentSlot?.id === game.player.inventory[next].id,
        'Wrong held tool',
      );
      check(game.renderer.info.render.frame === f + 1, 'Missed first rendered frame');
      responses.push(end - begin);
      await frame();
      check(game.player.selectedHotbarIndex === next, 'Held shoulder repeated');
      await press();
    }
    const start = p.position.clone(),
      yaw = game.cameraController.yaw;
    controller.axes = [0.5, -0.6, 0.7, 0.1];
    await press(0, 10);
    check(game.cameraController.yaw < yaw, 'Right stick missed');
    check(p.position.y > start.y, 'Jump missed');
    check(Math.hypot(p.position.x - start.x, p.position.z - start.z) > 0, 'Movement missed');
    controller.connected = false;
    await frame();
    const pad = game.inputManager.pad;
    check(pad.index < 0 && !pad.x && !pad.y && !pad.jump && !pad.sprint, 'Stuck input after disconnect');
    controller.connected = true;
    controller.axes = [0.08, 0.02, 0, 0.1];
    await press();
    check(!pad.x && !pad.y, 'Stick drift');
    await call('set_blocks_batch', {
      blocks: [
        { x: 0, y: 79, z: 0, block: 'stone_bricks' },
        { x: 0, y: 81, z: -4, block: 'stone_bricks' },
      ],
    });
    await call('teleport', { x: 0.5, y: 80, z: 0.5 });
    await call('look_at', { yaw: 0, pitch: 0 });
    await until(() => p.onGround && !cm.job, 'Test wall not ready');
    await press(6);
    check(cm.getBlock(0, 81, -3) === 7, 'Left trigger missed placement');
    await press();
    await press(7);
    check(cm.getBlock(0, 81, -3) === 0, 'Right trigger missed mining');
    await press();
    await press(11);
    check(p.isFlying, 'Right stick click missed flight');
    await press();
    await press(11);
    check(!p.isFlying, 'Right stick click failed to end flight');
    await press();
    await press(3);
    await until(() => game.isBuildMenuOpen && document.querySelector('.panel'), 'Cannot open builds');
    await press();
    await press(1);
    await until(() => !game.busy && !document.querySelector('.panel'), 'Cannot close builds');
    await press();
    await press(2);
    await until(() => game.isInventoryOpen && document.querySelector('.workspace'), 'Cannot open pack');
    await press();
    await press(13);
    check(document.activeElement.closest('.panel'), 'D-pad did not focus pack');
    await press();
    await press(1);
    await until(() => !game.busy && !document.querySelector('.panel'), 'Cannot close pack');
    await press();
    await press(9);
    await until(() => game.isPaused && document.querySelector('.paused'), 'Cannot pause');
    await press();
    await press(9);
    check(!game.isPaused, 'Cannot resume');
    await press();
    return {
      simulated: true,
      samples: responses.length,
      firstFrame: responses.length,
      medianToSubmitMs: +responses.sort((a, b) => a - b)[3].toFixed(1),
      maxToSubmitMs: +responses.at(-1).toFixed(1),
      mobs: game.mobManager.mobs.length,
      rain: game.weather.isRaining,
    };
  });
  console.log('Standard gamepad', JSON.stringify(stats));
  assert.deepEqual(errors, []);
};
