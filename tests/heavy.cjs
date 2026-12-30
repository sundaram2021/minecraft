// Exercise the complete WebMCP validation, edit, mesh, draw and undo pipeline.
// Every state is kept until a world frame has rendered all changed chunks.
const assert = require('node:assert/strict');
module.exports = async function heavy(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.waitForFunction(() => window.game?.ready && game.modelContext);
  const rounds = Number(process.env.ROUNDS ?? 64);
  assert.ok(Number.isSafeInteger(rounds) && rounds > 0);
  const result = await page.evaluate(async (rounds) => {
    const call = async (name, args = {}) => {
      const out = await webmcp.callTool(name, args);
      if (!out.success) throw Error(name + ' ' + out.message);
      return out;
    };
    const cm = game.chunkManager,
      renderer = game.renderer;
    game.setting('auto', false);
    game.setting('distance', 5);
    const next = () => new Promise((resolve) => requestAnimationFrame(() => resolve(performance.now())));
    const ready = () => !cm.job && !cm.needed.length && ![...cm.dirty].some((c) => cm.visible.has(c.key));
    const settle = async () => {
      const end = performance.now() + 90000;
      while (!ready()) {
        if (performance.now() > end) throw Error('Worker queue stalled');
        await next();
      }
    };
    await call('session_control', { action: 'start', mode: 'creative' });
    await call('set_flying', { flying: true, direction: 'up', blocks: 11 });
    await call('set_weather', { weather: 'rain' });
    const types = ['pig', 'cow', 'sheep', 'wolf', 'chicken', 'fox'];
    const count = game.mobManager.maxMobs - game.mobManager.mobs.length;
    for (let i = 0; i < count; i++)
      await call('spawn_mob', {
        type: types[i % types.length],
        x: (i % 10) - 5,
        z: -5 - Math.floor(i / 10) * 2,
        y: 70,
      });
    await settle();
    const population = game.mobManager.mobs.length;
    const blocks = Array.from({ length: 4096 }, (_, i) => ({
      x: (i % 32) - 16,
      z: -32 + ((i >> 5) % 32),
      y: 92 + (i >> 10),
      block: 'oak_planks',
    }));
    const originals = blocks.map((b) => cm.getBlock(b.x, b.y, b.z));
    const chunks = [...new Set(blocks.map((b) => cm.getChunk(Math.floor(b.x / 16), Math.floor(b.z / 16))))];
    if (chunks.length !== 4 || chunks.some((c) => !c.solidMesh)) throw Error('Incomplete build site');
    const previous = cm.edits.size;
    const frames = [],
      edits = [],
      rebuilds = [];
    let last = await next(),
      start = last,
      peak = 0;
    for (let i = 0; i < rounds * 2; i++) {
      const building = i % 2 === 0;
      const before = chunks.map((c) => c.solidMesh.sourceGeometry);
      game.cameraController.yaw = 0.35 * Math.sin(i * 0.21);
      game.cameraController.pitch = building ? 0.39 : -0.26;
      const t = performance.now();
      if (building) await call('set_blocks_batch', { blocks });
      else await call('undo_last_build');
      edits.push(performance.now() - t);
      const deadline = t + 30000;
      do {
        const now = await next();
        frames.push(now - last);
        last = now;
        if (now > deadline) throw Error('Mesh deadline exceeded at step ' + i);
        if (renderer.getContext().isContextLost()) throw Error('WebGL context lost');
        peak = Math.max(peak, renderer.info.memory.geometries);
      } while (
        chunks.some(
          (c, j) =>
            cm.dirty.has(c) ||
            cm.inFlight?.includes(c) ||
            cm.meshing?.chunk === c ||
            c.solidMesh.sourceGeometry === before[j],
        )
      );
      rebuilds.push(last - t);
      for (let j = 0; j < blocks.length; j++) {
        const b = blocks[j];
        if (cm.getBlock(b.x, b.y, b.z) !== (building ? 7 : originals[j]))
          throw Error('Wrong voxel ' + j + ' at step ' + i);
      }
    }
    await settle();
    const describe = (a) => {
      a.sort((a, b) => a - b);
      const q = (v) => +a[Math.ceil(a.length * v) - 1].toFixed(1);
      return { median: q(0.5), p95: q(0.95), max: q(1) };
    };
    const gl = renderer.getContext();
    return {
      renderer: game.software ? 'software' : 'hardware',
      size: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      distance: cm.renderDistance,
      rain: game.weather.isRaining,
      population,
      remaining: game.mobManager.mobs.length,
      rounds,
      placements: rounds * blocks.length,
      restores: rounds * blocks.length,
      frames: frames.length,
      fps: +((1000 * frames.length) / (last - start)).toFixed(1),
      frameMs: describe(frames),
      over50ms: frames.filter((t) => t > 50).length,
      editMs: describe(edits),
      editToRemeshMs: describe(rebuilds),
      peakGeometries: peak,
      finalGeometries: renderer.info.memory.geometries,
      chunks: cm.chunks.size,
      visible: cm.visible.size,
      editsRetained: cm.edits.size - previous,
      undoDepth: game.webMcpUndoStack.length,
    };
  }, rounds);
  console.log('Heavy load', JSON.stringify(result));
  assert.deepEqual(result.size, [1280, 720]);
  assert.equal(result.distance, 5);
  assert.equal(result.rain, true);
  assert.equal(result.population, 28);
  assert.equal(result.undoDepth, 0);
  assert.equal(result.editsRetained, 0);
  assert.ok(result.chunks <= 120 && result.peakGeometries < 400);
  assert.deepEqual(errors, []);
  if (process.env.MIN_FPS) assert.ok(result.fps >= Number(process.env.MIN_FPS), 'Missed frame-rate target');
  if (process.env.MAX_P95_MS)
    assert.ok(result.frameMs.p95 <= Number(process.env.MAX_P95_MS), 'Missed frame-time target');
};
