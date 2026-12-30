import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { prepareDraw, cameraPlanes } from '../src/game/world/Visibility.js';
import { Chunk } from '../src/game/world/Chunk.js';
import { BLOCKS } from '../src/game/world/Blocks.js';
import { VoxelMesher } from '../src/game/world/VoxelMesher.js';
import { Herd } from '../src/game/entities/Herd.js';
import { Stag } from '../src/game/entities/Stag.js';

test('frustum culling preserves every potentially visible triangle at negative chunk borders', () => {
  const chunk = new Chunk(-1, -2);
  for (let x = 0; x < 16; x++)
    for (let z = 0; z < 16; z++) {
      chunk.setBlock(x, 62, z, BLOCKS.GRASS);
      chunk.setBlock(x, 63, z, [BLOCKS.STONE, BLOCKS.OAK_FENCE, BLOCKS.POPPY, BLOCKS.OAK_SLAB][x % 4]);
    }
  const { solidGeo: g } = VoxelMesher.buildChunkGeometry(
    chunk,
    new Proxy({}, { get: () => ({ u0: 0, v0: 0, u1: 1, v1: 1 }) }),
  );
  const idx = g.index.array.slice();
  const camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 128);
  const points = g.attributes.position;
  const normals = g.attributes.normal;
  let reduced = false;
  for (const position of [
    [-11, 65, -28],
    [1, 68, -25],
    [-9, 59, -17],
    [-16, 65, -32],
  ]) {
    camera.position.set(...position);
    camera.lookAt(-8, 63, -24);
    const planes = cameraPlanes(camera);
    const draw = prepareDraw(g, 0, camera.position, planes, false);
    const drawn = new Set(draw.index.array.subarray(0, draw.drawRange.count));
    assert.equal(
      draw.groups.reduce((n, g) => n + g.count, 0),
      draw.drawRange.count,
    );
    if (draw.drawRange.count < idx.length) reduced = true;
    for (let i = 0; i < idx.length; i += 3) {
      const vertices = Array.from(idx.slice(i, i + 3), (j) =>
        new THREE.Vector3().fromBufferAttribute(points, j),
      );
      const normal = new THREE.Vector3().fromBufferAttribute(normals, idx[i]);
      if (planes.some((plane) => vertices.every((v) => plane.distanceToPoint(v) < 0))) continue;
      if (i >= g.userData.grassEnd && normal.dot(camera.position.clone().sub(vertices[0])) < 0) continue;
      for (let k = i; k < i + 3; k++) assert.ok(drawn.has(idx[k]), 'missing vertex ' + idx[k]);
    }
  }
  assert.ok(reduced);
  prepareDraw(g, 0, camera.position, cameraPlanes(camera), true);
  assert.deepEqual(g.index.array, idx);
  assert.equal(g.drawRange.count, idx.length);
});

test('joint animation is drawn in one instanced mesh and removed creatures leave no ghost', () => {
  const scene = new THREE.Scene();
  const herd = new Herd(scene);
  const stag = new Stag(scene, {}, 1, 2, 3);
  herd.register(stag);
  herd.update([stag]);
  assert.equal(scene.children.length, 1);
  assert.ok(herd.mesh.count > 26);
  const matrix = new THREE.Matrix4();
  herd.mesh.getMatrixAt(0, matrix);
  assert.equal(matrix.elements[12], 1);
  stag.group.position.x += 5;
  herd.update([stag]);
  herd.mesh.getMatrixAt(0, matrix);
  assert.equal(matrix.elements[12], 6);
  herd.update([]);
  assert.equal(herd.mesh.count, 0);
  herd.dispose();
});

test('contact shadows stop at a ledge and clear on despawn', () => {
  const scene = new THREE.Scene();
  const herd = new Herd(scene);
  const stag = new Stag(scene, {}, 0.8, 67, 0.5);
  herd.register(stag);
  const world = { getBlock: (x, y, z) => (x === 0 && z === 0 && y === 66 ? BLOCKS.GRASS : BLOCKS.AIR) };
  herd.update([stag], null, world);
  const patch = herd.contactMesh;
  assert.equal(patch.count, 1);
  const matrix = new THREE.Matrix4();
  patch.getMatrixAt(0, matrix);
  assert.ok(matrix.elements[12] + matrix.elements[0] / 2 <= 1.00001);
  herd.update([], null, world);
  assert.equal(patch.visible, false);
  herd.dispose();
  assert.equal(scene.children.length, 0);
});

test('tool meshes retain different colours, holes and outward-facing normals', async () => {
  const { extrudePixels } = await import('../src/game/crafting/Extrusion.js');
  const build = (w, pixels) =>
    extrudePixels(
      pixels.flatMap((n) => [n, 0, 0, n ? 255 : 0]),
      w,
      pixels.length / w,
    );
  assert.equal(build(2, [1, 1, 1, 1]).indices.length / 6, 10);
  const two = build(2, [1, 255]);
  assert.equal(two.indices.length / 6, 10);
  assert.ok(two.colors.includes(1));
  const g = build(3, [1, 1, 1, 1, 0, 1, 1, 1, 1]);
  assert.equal(g.indices.length / 6, 24);
  for (let i = 0; i < g.indices.length; i += 3) {
    const vertex = (j) => new THREE.Vector3().fromArray(g.positions, g.indices[i + j] * 3);
    const n = vertex(1)
      .sub(vertex(0))
      .cross(vertex(2).sub(vertex(0)))
      .normalize();
    assert.ok(n.dot(new THREE.Vector3().fromArray(g.normals, g.indices[i] * 3)) > 0.999);
  }
});

test('water only submits positions while terrain retains light, texture and axis normals', () => {
  const chunk = new Chunk(0, 0);
  chunk.setBlock(6, 68, 6, BLOCKS.WATER);
  chunk.setBlock(6, 67, 6, BLOCKS.STONE);
  const { solidGeo, transGeo } = VoxelMesher.buildChunkGeometry(chunk, {
    stone: { u0: 0, v0: 0, u1: 1, v1: 1 },
  });
  assert.deepEqual(Object.keys(transGeo.attributes), ['position']);
  assert.equal(transGeo.index.count, 5 * 6);
  assert.ok(solidGeo.attributes.normal.array instanceof Int8Array);
  for (const attribute of Object.values(solidGeo.attributes)) assert.equal(attribute.count, 24);
});
