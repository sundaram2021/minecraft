const assert = require('node:assert/strict');
module.exports = async function traverse(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.waitForFunction(() => window.game?.ready && game.modelContext, null, { timeout: 90000 });
  await page.evaluate(async () => {
    game.setting('auto', false);
    game.setting('distance', 5);
    await webmcp.callTool('session_control', { action: 'start', mode: 'creative' });
    await webmcp.callTool('set_flying', { flying: true, direction: 'up', blocks: 11 });
    await webmcp.callTool('look_at', { yaw: 90, pitch: -21 });
  });
  await page.waitForFunction(
    () => {
      const c = game.chunkManager;
      return !c.job && !c.needed.length && ![...c.dirty].some((q) => c.visible.has(q.key));
    },
    null,
    { timeout: 120000 },
  );
  await page.keyboard.down('w');
  const result = await page.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const stats = [];
    const pos = game.player.physics.position;
    const cm = game.chunkManager;
    const start = pos.clone();
    const latency = [],
      changes = [];
    for (const build of [false, true]) {
      const frames = [],
        tris = [],
        calls = [];
      const origin = pos.clone();
      let previous = await frame();
      let i = 0;
      // Fly continuously across chunk borders. Place a bridge row per block travelled.
      while (origin.distanceTo(pos) < 34) {
        if (frames.length > 1200) throw Error('No movement');
        while (build && i < 34 && i <= Math.ceil(origin.distanceTo(pos))) {
          const x = Math.floor(origin.x) - i - 5,
            y = Math.floor(pos.y) - 3;
          const blocks = Array.from({ length: 8 }, (_, k) => ({
            x,
            y,
            z: k - 4,
            block: k === 0 || k === 7 ? 'stone_bricks' : 'oak_planks',
          }));
          const t = performance.now();
          const out = await webmcp.callTool('set_blocks_batch', { blocks });
          if (!out.success) throw Error(out.message);
          latency.push(performance.now() - t);
          changes.push([x, y]);
          i++;
        }
        const time = await frame();
        frames.push(time - previous);
        previous = time;
        tris.push(game.renderer.info.render.triangles);
        calls.push(game.renderer.info.render.calls);
      }
      const mean = (v) => v.reduce((s, t) => s + t, 0) / v.length;
      frames.sort((a, b) => a - b);
      stats.push({
        stage: build ? 'building' : 'exploring',
        distance: origin.distanceTo(pos).toFixed(1),
        frames: frames.length,
        fps: +(1000 / mean(frames)).toFixed(1),
        p95ms: +frames[Math.floor(frames.length * 0.95)].toFixed(1),
        triangles: Math.round(mean(tris)),
        calls: Math.round(mean(calls)),
        edits: i * 8,
      });
    }
    const canvas = game.renderer.domElement;
    return {
      renderer: game.software ? 'software' : 'hardware',
      size: [canvas.width, canvas.height],
      viewDistance: cm.renderDistance,
      auto: game.autoQuality,
      shadows: game.renderer.shadowMap.enabled,
      distance: start.distanceTo(pos),
      stats,
      allPlaced:
        changes.length === 34 &&
        changes.every(([x, y]) => {
          for (let z = -4; z < 4; z++) {
            if (cm.getBlock(x, y, z) !== (z === -4 || z === 3 ? 38 : 7)) return false;
          }
          return true;
        }),
      maxEditMs: Math.max(...latency),
      chunks: cm.chunks.size,
    };
  });
  await page.keyboard.up('w');
  console.log(result);
  assert.ok(result.distance > 65 && result.allPlaced);
  assert.equal(result.viewDistance, 5);
  assert.equal(result.auto, false);
  assert.deepEqual(result.size, [1280, 720]);
  assert.deepEqual(errors, []);
  for (const sample of result.stats) {
    if (process.env.MIN_FPS)
      assert.ok(sample.fps >= Number(process.env.MIN_FPS), sample.stage + ' missed frame-rate target');
    if (process.env.MAX_P95_MS)
      assert.ok(sample.p95ms <= Number(process.env.MAX_P95_MS), sample.stage + ' missed frame-time target');
  }
};
