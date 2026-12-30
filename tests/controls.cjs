// Timings start at events from the browser input pipeline. A WebGL fence
// observes completion of the first frame carrying the requested change.
// This includes queueing but cannot measure a physical display's scanout.
const assert = require('node:assert/strict');
module.exports = async function controls(page) {
  // Exercise the embedded-game fallback. Headless Chromium can send equal
  // and opposite cursor warps under pointer lock. The survival playthrough
  // covers pointer capture separately. Use the real sandbox permissions.
  await page.route(page.url(), async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: {
        ...response.headers(),
        'content-security-policy': 'sandbox allow-same-origin allow-scripts',
      },
    });
  });
  await page.reload();
  const rounds = Number(process.env.INPUT_ROUNDS || 3);
  assert.ok(Number.isSafeInteger(rounds) && rounds > 0);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.waitForFunction(() => window.game?.ready && game.modelContext);
  await page.waitForSelector('#start-game-btn:enabled');
  await page.click('.mode');
  await page.waitForSelector('.mode[aria-label*=creative]');

  await page.click('#start-game-btn');
  await page.waitForFunction(() => game.started && !game.inputManager.isPointerLocked);
  await page.evaluate(async () => {
    const call = async (name, args) => {
      const result = await webmcp.callTool(name, args);
      if (!result.success) throw Error(name + ': ' + result.message);
    };
    if (game.player.gameMode !== 'creative') throw Error('Select creative mode');
    game.setting('auto', false);
    game.setting('distance', 5);
    const blocks = [];
    for (let x = -8; x <= 8; x++)
      for (let z = -8; z <= 8; z++) blocks.push({ x, y: 79, z, block: 'stone_bricks' });
    blocks.push({ x: 0, y: 81, z: -4, block: 'stone_bricks' });
    await call('set_blocks_batch', { blocks });
    await call('teleport', { x: 0.5, y: 80, z: 0.5 });
    await call('look_at', { yaw: 0, pitch: 0 });
    await call('set_weather', { weather: 'rain' });
    for (let i = 0; i < 20; i++)
      await call('spawn_mob', {
        type: ['cow', 'sheep', 'wolf', 'fox', 'chicken'][i % 5],
        x: (i % 2 ? 1 : -1) * (4 + (i % 4)),
        y: 80,
        z: -1 - Math.floor(i / 4),
      });
  });
  await page.waitForFunction(() => {
    const c = game.chunkManager;
    return (
      game.player.physics.onGround &&
      !c.job &&
      !c.needed.length &&
      ![...c.dirty].some((q) => c.visible.has(q.key))
    );
  });
  await page.evaluate(() => {
    const g = game,
      gl = g.renderer.getContext(),
      p = g.player.physics;
    const stats = (window.probe = { samples: [], frames: [], edits: 0, failed: [], waiting: null });
    const observe = (event) => {
      const w = stats.waiting;
      if (!w || w.start !== undefined || !event.isTrusted || w.type !== event.type) return;
      if (event.type === 'mousemove' && !event.movementX) return;
      w.start = event.timeStamp;
      w.received = performance.now();
      w.frame = g.renderer.info.render.frame;
      w.x = p.position.x;
      w.y = p.position.y;
      w.yaw = g.cameraController.yaw;
    };
    for (const type of ['mousedown', 'mousemove', 'keydown', 'keyup', 'wheel'])
      window.addEventListener(type, observe, true);
    const changed = ({ action, value, x, y, yaw }) => {
      switch (action) {
        case 'hotbar':
        case 'wheel':
          return (
            g.player.selectedHotbarIndex === value &&
            g.handViewModel.currentSlot?.id === g.player.inventory[value].id
          );
        case 'look':
          return g.cameraController.yaw !== yaw;
        case 'strafe':
          return (g.camera.position.x - x) * value > 0.0001;
        case 'stop':
          return Math.abs(p.velocity.x) < 0.2;
        case 'jump':
          return p.position.y > y + 0.01;
        case 'place':
        case 'mine': {
          const c = g.chunkManager.getChunk(0, -1);
          return (
            g.chunkManager.getBlock(0, 81, -3) === value &&
            !c.needsRebuild &&
            !g.chunkManager.dirty.has(c) &&
            !g.chunkManager.inFlight?.includes(c) &&
            g.chunkManager.meshing?.chunk !== c
          );
        }
      }
    };
    // Periodically rebuild an adjacent chunk while moving and targeting.
    const blocks = Array.from({ length: 512 }, (_, i) => ({
      x: 17 + (i % 14),
      y: 76 + Math.floor(i / 196),
      z: -15 + (Math.floor(i / 14) % 14),
      block: 'oak_planks',
    }));
    let pending = false,
      lastEdit = -Infinity,
      put = true;
    const load = async () => {
      if (pending || stats.done || performance.now() - lastEdit < 140) return;
      lastEdit = performance.now();
      pending = true;
      const result = await webmcp.callTool(
        put ? 'set_blocks_batch' : 'undo_last_build',
        put ? { blocks } : {},
      );
      if (!result.success) stats.failed.push(result.message);
      put = !put;
      stats.edits++;
      pending = false;
    };
    const render = g.render.bind(g);
    g.render = function () {
      render();
      const now = performance.now();
      stats.frames.push(now);
      const w = stats.waiting;
      if (w && w.start !== undefined && !w.submitted && changed(w)) {
        w.submitted = true;
        const sample = {
          action: w.action,
          frame: g.renderer.info.render.frame - w.frame,
          dispatch: w.received - w.start,
          handlerToSubmit: now - w.received,
          submit: now - w.start,
        };
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          const state = gl.clientWaitSync(fence, 0, 0);
          if (state === gl.TIMEOUT_EXPIRED) {
            if (!stats.done && performance.now() - w.start < 12000) return setTimeout(poll, 2);
            stats.failed.push('WebGL fence timed out');
          }
          if (state === gl.WAIT_FAILED) stats.failed.push('fence failed');
          gl.deleteSync(fence);
          sample.complete = performance.now() - w.start;
          stats.samples.push(sample);
          stats.waiting = null;
        };
        setTimeout(poll, 0);
      }
      void load();
    };
  });
  async function measure(action, type, value, dispatch) {
    await page.evaluate(
      (w) => {
        window.probe.waiting = w;
      },
      { action, type, value },
    );
    await dispatch();
    if (process.env.VERBOSE) console.log('sent', action, Date.now());
    try {
      await page.waitForFunction(() => !window.probe.waiting, null, { polling: 20, timeout: 12000 });
      if (process.env.VERBOSE) console.log('received', await page.evaluate(() => probe.samples.at(-1)));
    } catch (e) {
      console.log(
        'No response',
        await page.evaluate(() => ({
          wait: probe.waiting,
          locked: game.inputManager.isPointerLocked,
          pos: game.player.physics.position.toArray(),
          selected: game.player.selectedHotbarIndex,
          target: game.chunkManager.getBlock(0, 81, -3),
          busy: game.busy,
        })),
      );
      throw e;
    }
  }
  const press = (key) => () => page.keyboard.press(key);
  const home = async () => {
    await page.evaluate(async () => {
      await webmcp.callTool('teleport', { x: 0.5, y: 80, z: 0.5 });
      await webmcp.callTool('look_at', { yaw: 0, pitch: 0 });
    });
    await page.waitForFunction(() => game.player.physics.onGround);
  };
  for (let round = 0; round < rounds; round++) {
    await measure('hotbar', 'keydown', 1, press('2'));
    await measure('wheel', 'wheel', 0, () => page.mouse.wheel(0, -100));
    await page.evaluate(() => webmcp.callTool('look_at', { yaw: 0, pitch: 60 }));
    await page.mouse.move(640, 360);
    await page.mouse.down();
    await measure('look', 'mousemove', null, () => page.mouse.move(850, 360));
    await page.mouse.up();
    await home();
    await measure('jump', 'keydown', null, press('Space'));
    await page.waitForFunction(() => game.player.physics.onGround);
    for (const dir of [-1, 1]) {
      const key = dir < 0 ? 'a' : 'd';
      await measure('strafe', 'keydown', dir, () => page.keyboard.down(key));
      await measure('stop', 'keyup', 0, () => page.keyboard.up(key));
    }
    await home();
    const click = (button) => async () => {
      await page.mouse.down({ button });
      await page.mouse.up({ button });
    };
    await measure('place', 'mousedown', 7, click('right'));
    await measure('mine', 'mousedown', 0, click('left'));
    console.log('Completed input round', round + 1);
  }
  const result = await page.evaluate(() => {
    const s = probe;
    s.done = true;
    const describe = (values) => {
      values.sort((a, b) => a - b);
      const q = (p) => +values[Math.ceil(p * values.length) - 1].toFixed(1);
      return { median: q(0.5), p95: q(0.95), max: q(1) };
    };
    const subset = s.samples.filter((v) => !['stop', 'mine', 'place'].includes(v.action));
    return {
      renderer: game.software ? 'software' : 'hardware',
      size: [game.renderer.domElement.width, game.renderer.domElement.height],
      samples: s.samples.length,
      mobs: game.mobManager.mobs.length,
      edits: s.edits,
      failures: s.failed,
      frames: s.frames.length,
      immediateInFirstFrame: subset.filter((v) => v.frame === 1).length,
      immediate: subset.length,
      eventQueueMs: describe(subset.map((v) => v.dispatch)),
      handlerToSubmitMs: describe(subset.map((v) => v.handlerToSubmit)),
      timeToSubmitMs: describe(subset.map((v) => v.submit)),
      timeToGpuCompletionMs: describe(subset.map((v) => v.complete)),
      byAction: Object.fromEntries(
        [...new Set(s.samples.map((v) => v.action))].map((action) => [
          action,
          describe(s.samples.filter((v) => v.action === action).map((v) => v.complete)),
        ]),
      ),
    };
  });
  console.log(JSON.stringify(result));
  assert.equal(result.samples, rounds * 10);
  assert.equal(result.immediate, rounds * 6);
  assert.deepEqual(result.failures, []);
  assert.equal(result.immediateInFirstFrame, result.immediate);
  assert.ok(result.edits > 0);
  if (process.env.MAX_INPUT_P95_MS)
    assert.ok(
      result.timeToGpuCompletionMs.p95 <= Number(process.env.MAX_INPUT_P95_MS),
      'Missed input completion target',
    );
  assert.deepEqual(result.size, [1280, 720]);
  assert.deepEqual(errors, []);
};
