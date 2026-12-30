const assert = require('node:assert/strict');
async function stress(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.waitForFunction(() => window.game?.ready && game.modelContext, null, { timeout: 60000 });
  const stats = await page.evaluate(async () => {
    const waitFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const invoke = async (name, args) => {
      const result = await window.webmcp.callTool(name, args);
      if (result.success === false) throw Error(name + ' ' + result.message);
      return result;
    };
    const cm = game.chunkManager;
    game.setting('auto', false);
    game.setting('distance', Number(new URLSearchParams(location.search).get('distance')) || 5);
    const settle = async () => {
      const deadline = performance.now() + 90000;
      while (cm.job || cm.needed.length || [...cm.dirty].some((c) => cm.visible.has(c.key))) {
        if (performance.now() > deadline) throw Error('Chunk queue stalled');
        await waitFrame();
      }
    };
    await settle();
    await invoke('session_control', { action: 'start', mode: 'creative' });
    await invoke('set_flying', { flying: true, direction: 'up', blocks: 7 });
    await invoke('set_weather', { weather: 'rain' });
    for (let i = 0; i < 20; i++)
      await invoke('spawn_mob', {
        type: ['sheep', 'cow', 'fox', 'wolf', 'chicken'][i % 5],
        x: (i % 10) - 5,
        z: -4 - (i % 6),
        y: 69,
      });
    const blocks = Array.from({ length: 4096 }, (_, i) => ({
      x: (i % 32) - 16,
      z: (Math.floor(i / 32) % 32) - 16,
      y: 92 + Math.floor(i / 1024),
      block: 'oak_planks',
    }));
    const times = [];
    for (let n = 0; n < 12; n++) {
      const t = performance.now();
      await invoke('set_blocks_batch', { blocks });
      if (cm.getBlock(-16, 92, -16) !== 7) throw Error('Edit lost');
      await invoke('undo_last_build', {});
      if (cm.getBlock(-16, 92, -16) !== 0) throw Error('Undo mismatch');
      times.push(performance.now() - t);
      await waitFrame();
    }
    for (const type of ['castle', 'cottage', 'fountain', 'watchtower', 'pyramid', 'portal']) {
      await invoke('build_structure', { type, instant: true });
      await waitFrame();
      await invoke('undo_last_build', {});
    }
    await settle();
    const frames = [];
    const start = await waitFrame();
    let last = start;
    for (let i = 0; i < 45; i++) {
      game.cameraController.yaw += 0.037;
      const now = await waitFrame();
      frames.push(now - last);
      last = now;
    }
    const render = { ...game.renderer.info.render };
    const mobs = game.mobManager.mobs.length;
    for (let i = 1; i <= 10; i++) {
      await invoke('teleport', { x: 40 * i, y: 98, z: i % 2 ? 96 : -96 });
      await waitFrame();
    }
    await invoke('teleport', { x: 0, y: 80, z: 0 });
    await settle();
    const visible = [...cm.visible].filter((key) => cm.chunks.get(key)?.solidMesh).length;
    times.sort((a, b) => a - b);
    frames.sort((a, b) => a - b);
    return {
      renderer: game.software ? 'software' : 'hardware',
      width: game.renderer.domElement.width,
      height: game.renderer.domElement.height,
      mobs,
      render,
      editUndoMedianMs: times[6],
      editUndoWorstMs: times.at(-1),
      fps: (1000 * frames.length) / (last - start),
      p95ms: frames[Math.floor(frames.length * 0.95)],
      chunks: cm.chunks.size,
      visible,
      expected: cm.visible.size,
      geometry: game.renderer.info.memory.geometries,
    };
  });
  console.log(stats);
  assert.equal(stats.visible, stats.expected);
  assert.ok(stats.chunks <= 120);
  assert.deepEqual(errors, []);
  if (process.env.MIN_FPS) assert.ok(stats.fps >= Number(process.env.MIN_FPS), 'Missed frame-rate target');
  if (process.env.MAX_P95_MS)
    assert.ok(stats.p95ms <= Number(process.env.MAX_P95_MS), 'Missed frame-time target');
}
module.exports = stress;
