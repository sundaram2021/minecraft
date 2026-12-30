import * as THREE from 'three';
import { BLOCKS } from '../world/Blocks.js';

// Fixed budget avoids a shader recompile whenever a torch is placed or mined.
export class LightEngine {
  constructor(scene) {
    this.torchLights = new Map();
    this.pool = Array.from({ length: 4 }, () => {
      const light = new THREE.PointLight(0xffad48, 0, 11, 1.55);
      scene.add(light);
      return light;
    });
  }
  addTorch(x, y, z) {
    this.torchLights.set([x, y, z].join(), new THREE.Vector3(x + 0.5, y + 0.76, z + 0.5));
  }
  removeTorch(x, y, z) {
    this.torchLights.delete([x, y, z].join());
  }
  load(chunk) {
    for (const id of [BLOCKS.TORCH, BLOCKS.SIGNAL_LAMP])
      for (let i = chunk.blocks.indexOf(id); i !== -1; i = chunk.blocks.indexOf(id, i + 1)) {
        this.addTorch(chunk.cx * 16 + (i & 15), i >> 8, chunk.cz * 16 + ((i >> 4) & 15));
      }
  }
  unload(chunk) {
    for (const [key, p] of this.torchLights)
      if (Math.floor(p.x / 16) === chunk.cx && Math.floor(p.z / 16) === chunk.cz)
        this.torchLights.delete(key);
  }
  update(pos, held) {
    const near = [];
    for (const light of this.torchLights.values()) if (pos.distanceToSquared(light) < 400) near.push(light);
    near.sort((a, b) => pos.distanceToSquared(a) - pos.distanceToSquared(b));
    if (held) near.unshift(new THREE.Vector3(pos.x, pos.y + 1.4, pos.z));
    this.pool.forEach((light, i) => {
      if (near[i]) light.position.copy(near[i]);
      light.intensity = near[i] ? 6.6 + Math.sin(performance.now() * 0.008 + i) * 0.48 : 0;
    });
  }
}
