import { cameraPlanes, prepareDraw } from './Visibility.js';
import { terrainLight } from '../lighting/TerrainLight.js';
import * as THREE from 'three';
import { Chunk } from './Chunk.js';
import { VoxelMesher } from './VoxelMesher.js';
import { textureAtlas } from './TextureAtlas.js';
import { BLOCKS, BLOCK_DEFS } from './Blocks.js';
import { WORLD_HEIGHT } from './WorldGen.js';

const sides = [
  ['west', 'east', -1, 0],
  ['east', 'west', 1, 0],
  ['north', 'south', 0, -1],
  ['south', 'north', 0, 1],
];

function unpack(arrays, range) {
  if (!arrays) return null;
  const geo = new THREE.BufferGeometry();
  for (const [name, array] of Object.entries(arrays)) {
    if (name === 'index') geo.setIndex(new THREE.BufferAttribute(array, 1));
    else geo.setAttribute(name, new THREE.BufferAttribute(array, name === 'uv' ? 2 : 3));
  }
  if (range) geo.userData = range;
  return geo;
}

export class ChunkManager {
  constructor(scene, worldGen, software = false) {
    this.software = software;
    this.scene = scene;
    this.changed = true;
    this.worldGen = worldGen;
    this.chunks = new Map();
    this.edits = new Map();
    this.renderDistance = 5;
    this.dirty = new Set();
    this.needed = [];
    this.visible = new Set();
    this.solidMaterial = software
      ? terrainLight(textureAtlas.texture)
      : new THREE.MeshLambertMaterial({ map: textureAtlas.texture, vertexColors: true, alphaTest: 0 });
    this.cutoutMaterial = this.solidMaterial.clone();
    if (software) {
      this.cutoutMaterial.uniforms = this.solidMaterial.uniforms;
      this.cutoutMaterial.defines = { CUTOUT: 1 };
    } else this.cutoutMaterial.alphaTest = 0.45;
    this.materials = [this.solidMaterial, this.cutoutMaterial];
    // World-space ripples have no tile seam, texture uploads or CPU animation.
    this.waterMaterial = new THREE.MeshBasicMaterial({
      color: 0x2eb7be,
      transparent: true,
      opacity: 0.76,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.waterMaterial.forceSinglePass = true;
    this.time = { value: 0 };
    this.waterMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.waveTime = this.time;
      shader.vertexShader =
        'varying vec3 waterPos;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nwaterPos=position;');
      shader.fragmentShader =
        'varying vec3 waterPos; uniform float waveTime;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
        vec2 p=floor(waterPos.xz*10.)*.1;
        p.y+=floor(waterPos.y*12.)*.08;
        float ripples=sin(p.y*5.+sin(p.x*2.+waveTime)+waveTime*1.8)+sin(p.y*11.+p.x*1.2-waveTime);
        diffuseColor.rgb *= 0.95+0.12*ripples;
        diffuseColor.rgb += vec3(.58,.69,.64)*smoothstep(1.76,2.,ripples);
      `,
        );
    };
    try {
      this.worker = new Worker(new URL('./terrain.worker.js', import.meta.url), { type: 'module' });
      this.worker.postMessage({ atlas: textureAtlas.uvMap });
      this.worker.onmessage = ({ data }) => this.finish(data);
      // Generation and meshing can run concurrently. A long generation job
      // must not delay the result of a nearby edit.
      this.generator = new Worker(new URL('./terrain.worker.js', import.meta.url), { type: 'module' });
      this.generator.onmessage = ({ data }) => {
        const item = this.generating;
        this.generating = null;
        if (!item || !this.generator) return;
        if (this.visible.has(item.key) && !this.chunks.has(item.key)) {
          this.attach(Object.assign(new Chunk(item.cx, item.cz), { blocks: data.blocks }));
        }
        this.pump();
      };
      this.generator.onerror = () => this.fallback();
      this.worker.onerror = () => this.fallback();
    } catch {
      this.fallback();
    }
  }

  fallback() {
    this.generator?.terminate();
    this.generating = null;
    this.generator = null;
    this.worker?.terminate();
    this.worker = null;
    if (this.meshing) this.dirty.add(this.meshing.chunk);
    this.meshing = null;
    this.center = null;
  }

  getChunkKey(cx, cz) {
    return cx + ',' + cz;
  }
  getChunk(cx, cz) {
    if (this.lastChunk && this.lastChunk.cx === cx && this.lastChunk.cz === cz) return this.lastChunk;
    return (this.lastChunk = this.chunks.get(this.getChunkKey(cx, cz)));
  }
  getBlock(x, y, z) {
    if (y < 0 || y >= WORLD_HEIGHT) return BLOCKS.AIR;
    return (
      this.getChunk(Math.floor(x / 16), Math.floor(z / 16))?.blocks[
        (y | 0) * 256 + (z & 15) * 16 + (x & 15)
      ] ?? BLOCKS.AIR
    );
  }

  setBlock(x, y, z, id) {
    if (![x, y, z, id].every(Number.isSafeInteger) || y < 0 || y >= WORLD_HEIGHT || !BLOCK_DEFS[id])
      return false;
    const chunk = this.getChunk(Math.floor(x / 16), Math.floor(z / 16));
    if (!chunk) return false;
    const index = Chunk.getIndex(x & 15, y, z & 15);
    const previous = chunk.blocks[index];
    if (previous === id) return false;
    // Retain the original values only for edited chunks. Undoing a change
    // can then drop its saved delta, including large temporary builds.
    chunk.original ??= new Map();
    if (!chunk.original.has(index)) chunk.original.set(index, previous);
    if (!chunk.setBlock(x & 15, y, z & 15, id)) return false;
    let edits = this.edits.get(chunk.key);
    if (chunk.original.get(index) === id) {
      edits?.delete(index);
      chunk.original.delete(index);
      if (!edits?.size) this.edits.delete(chunk.key);
    } else {
      if (!edits) this.edits.set(chunk.key, (edits = new Map()));
      edits.set(index, id);
    }
    if (id === BLOCKS.WATER || previous === BLOCKS.WATER || id === BLOCKS.AIR)
      this.onChange?.(x, y, z, previous, id);
    else if (
      [BLOCKS.TORCH, BLOCKS.SIGNAL_LAMP, BLOCKS.FARMLAND, BLOCKS.SPROUT, BLOCKS.YOUNG_WHEAT].some(
        (v) => id === v || previous === v,
      )
    )
      this.onChange?.(x, y, z, previous, id);
    chunk.needsRebuild = true;
    this.dirty.add(chunk);
    if (!(x & 15) || (x & 15) === 15 || !(z & 15) || (z & 15) === 15)
      for (const n of Object.values(chunk.neighbors)) if (n?.needsRebuild) this.dirty.add(n);
    return true;
  }

  setBlocksBatch(blocks) {
    for (const b of blocks) {
      this.loadChunk(Math.floor(b.x / 16), Math.floor(b.z / 16));
      this.setBlock(b.x, b.y, b.z, b.blockId);
    }
  }

  // Explicit loads are reserved for spawn, teleport and edits outside the view.
  loadChunk(cx, cz) {
    const current = this.getChunk(cx, cz);
    if (current) return current;
    const chunk = new Chunk(cx, cz);
    this.worldGen.generateChunkData(cx, cz, chunk.blocks);
    return this.attach(chunk);
  }

  attach(chunk) {
    const { cx, cz } = chunk;
    chunk.key = this.getChunkKey(cx, cz);
    for (const [i, id] of this.edits.get(chunk.key) ?? []) {
      chunk.original ??= new Map();
      chunk.original.set(i, chunk.blocks[i]);
      chunk.blocks[i] = id;
    }
    this.chunks.set(chunk.key, chunk);
    for (const [side, opposite, x, z] of sides) {
      const other = this.getChunk(cx + x, cz + z);
      if (!other) continue;
      chunk.neighbors[side] = other;
      other.neighbors[opposite] = chunk;
      if (other.solidMesh || this.meshing?.chunk === other) this.dirty.add(other);
    }
    this.dirty.add(chunk);
    this.onLoad?.(chunk);
    return chunk;
  }

  unload(chunk) {
    if (this.lastChunk === chunk) this.lastChunk = null;
    this.chunks.delete(chunk.key);
    this.dirty.delete(chunk);
    for (const [side, opposite] of sides) {
      const neighbor = chunk.neighbors[side];
      if (neighbor) {
        neighbor.neighbors[opposite] = null;
        this.dirty.add(neighbor);
      }
    }
    chunk.solidMesh?.removeFromParent();
    chunk.transparentMesh?.removeFromParent();
    chunk.dispose();
    this.onUnload?.(chunk);
  }

  plan(pos) {
    const x = Math.floor(pos.x / 16),
      z = Math.floor(pos.z / 16),
      r = this.renderDistance;
    const center = [x, z, r].join();
    if (this.center === center) return;
    this.center = center;
    this.visible.clear();
    this.needed = [];
    for (let dz = -r; dz <= r; dz++)
      for (let dx = -r; dx <= r; dx++) {
        const d = dx * dx + dz * dz;
        if (d > r * r) continue;
        const cx = x + dx,
          cz = z + dz,
          key = this.getChunkKey(cx, cz);
        this.visible.add(key);
        if (!this.chunks.has(key)) this.needed.push({ cx, cz, d, key });
      }
    this.needed.sort((a, b) => a.d - b.d);
    this.trim(x, z);
  }

  trim(x, z) {
    for (const chunk of this.chunks.values()) {
      if ((chunk.cx - x) ** 2 + (chunk.cz - z) ** 2 > (this.renderDistance + 1) ** 2) this.unload(chunk);
    }
  }

  install(chunk, solid, water) {
    this.changed = true;
    const replace = (key, geo, material) => {
      const old = chunk[key];
      old?.removeFromParent();
      old?.sourceGeometry.dispose();
      chunk[key] = null;
      if (!geo) return;
      const mesh = new THREE.Mesh(geo, material);
      mesh.sourceGeometry = geo;
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = key === 'solidMesh';
      mesh.castShadow = key === 'solidMesh';
      chunk[key] = mesh;
      this.scene.add(mesh);
    };
    replace('solidMesh', solid, this.materials);
    replace('transparentMesh', water, this.waterMaterial);
    chunk.needsRebuild = this.dirty.has(chunk);
  }

  get job() {
    return this.meshing || this.generating;
  }

  finish(data) {
    const work = this.meshing;
    this.meshing = null;
    if (!work || !this.worker) return;
    const { chunk, key } = work;
    if (this.chunks.get(key) === chunk) {
      if (!this.visible.has(key)) this.dirty.add(chunk);
      else this.install(chunk, unpack(data.solid, data.range), unpack(data.water));
    }
    this.pump();
  }

  pump() {
    if (this.needed.length && !this.generating) {
      let item;
      while (this.needed.length) {
        const next = this.needed.shift();
        if (!this.chunks.has(next.key)) {
          item = next;
          break;
        }
      }
      if (item) {
        if (this.generator) {
          this.generating = item;
          this.generator.postMessage(item);
        } else {
          this.loadChunk(item.cx, item.cz);
          return;
        }
      }
    }
    if (this.meshing) return;
    let next;
    for (const chunk of this.dirty) {
      if (!this.visible.has(chunk.key)) continue;
      if (chunk.solidMesh && chunk.needsRebuild) {
        next = chunk;
        break;
      }
      if (
        !next &&
        (!(this.needed.length || this.generating) || Object.values(chunk.neighbors).every(Boolean))
      )
        next = chunk;
    }
    if (!next) return;
    this.dirty.delete(next);
    next.needsRebuild = false;
    if (!this.worker) {
      const { solidGeo, transGeo } = VoxelMesher.buildChunkGeometry(next, textureAtlas.uvMap);
      this.install(next, solidGeo, transGeo);
      return;
    }
    this.meshing = { chunk: next, key: next.key };
    const neighbors = {};
    const transfers = [];
    for (const [side, neighbor] of Object.entries(next.neighbors)) {
      if (!neighbor) continue;
      // A mesh reads only the border of each neighbour. Transfer the four
      // 16-by-height strips instead of cloning four complete chunk arrays.
      const edge = new Uint16Array(WORLD_HEIGHT * 16);
      const row = side === 'north' || side === 'south';
      const start = side === 'north' ? 240 : side === 'west' ? 15 : 0;
      const step = row ? 1 : 16;
      for (let y = 0; y < WORLD_HEIGHT; y++) {
        const base = y * 256 + start;
        for (let i = 0; i < 16; i++) edge[y * 16 + i] = neighbor.blocks[base + i * step];
      }
      neighbors[side] = edge;
      transfers.push(edge.buffer);
    }
    this.worker.postMessage({ cx: next.cx, cz: next.cz, blocks: next.blocks, neighbors }, transfers);
  }

  update(pos) {
    this.plan(pos);
    this.pump();
    for (const chunk of this.chunks.values()) {
      const geo = chunk.solidMesh?.sourceGeometry;
      if (!geo) continue;
      const { buried, cut, maxY, grassEnd } = geo.userData;
      const distance = (pos.x - chunk.cx * 16 - 8) ** 2 + (pos.z - chunk.cz * 16 - 8) ** 2;
      const surface = pos.y > cut + 3;
      const start = surface ? (distance > 38 * 38 ? grassEnd : buried) : 0;
      geo.startAt = start;
      if (geo.surface !== surface) {
        geo.surface = surface;
        const low = surface ? cut : 0;
        geo.boundingSphere = new THREE.Sphere(
          new THREE.Vector3(chunk.cx * 16 + 8, (low + maxY) / 2, chunk.cz * 16 + 8),
          Math.hypot(8, 8, (maxY - low) / 2),
        );
      }
      chunk.solidMesh.visible = distance <= (this.renderDistance * 16 + 9) ** 2;
      if (chunk.transparentMesh) chunk.transparentMesh.visible = chunk.solidMesh.visible;
    }
    this.time.value = performance.now() * 0.001;
    if (this.chunks.size > this.visible.size + 40) this.trim(Math.floor(pos.x / 16), Math.floor(pos.z / 16));
  }

  prepare(camera, shadows) {
    const planes = cameraPlanes(camera);
    for (const chunk of this.chunks.values()) {
      const mesh = chunk.solidMesh;
      if (!mesh?.visible) continue;
      const geo = mesh.sourceGeometry;
      const sphere = geo.boundingSphere;
      if (!sphere) {
        mesh.visible = false;
        continue;
      }
      if (!shadows && planes.some((p) => p.distanceToPoint(sphere.center) < -sphere.radius)) continue;
      mesh.geometry = prepareDraw(geo, geo.startAt, camera.position, planes, shadows);
    }
    return planes;
  }

  dispose() {
    this.generator?.terminate();
    this.generating = null;
    this.generator = null;
    this.worker?.terminate();
    for (const chunk of this.chunks.values()) this.unload(chunk);
    this.solidMaterial.dispose();
    this.cutoutMaterial.dispose();
    this.waterMaterial.dispose();
  }
}
