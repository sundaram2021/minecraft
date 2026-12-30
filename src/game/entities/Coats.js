import * as THREE from 'three';

// One atlas covers 28 animals with up to three 16px textures each. The
// first white tile preserves the solid colours of untextured joints.
export class Coats {
  constructor(mesh) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 160;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 160, 160);
    this.ctx = ctx;
    const map = new THREE.CanvasTexture(canvas);
    map.magFilter = map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
    map.colorSpace = THREE.SRGBColorSpace;
    this.map = mesh.material.map = map;
    this.tiles = new WeakMap();
    this.free = Array.from({ length: 99 }, (_, i) => 99 - i);
    this.cells = new THREE.InstancedBufferAttribute(
      new Uint8Array(mesh.instanceMatrix.count * 2),
      2,
    ).setUsage(THREE.DynamicDrawUsage);
    mesh.geometry.setAttribute('coat', this.cells);
    mesh.material.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'attribute vec2 coat;\n' +
        shader.vertexShader.replace(
          '#include <uv_vertex>',
          `
        #include <uv_vertex>
        float tile = normal.z < -0.5 ? coat.y : coat.x;
        vMapUv=(vec2(mod(tile,10.),floor(tile*.1))+clamp(uv,.0001,.9999))*.1;
      `,
        );
    };
  }
  tile(map) {
    if (!map) return 0;
    const cached = this.tiles.get(map);
    if (cached) return cached;
    const slot = this.free.pop();
    if (slot === undefined) throw Error('Creature texture atlas full');
    this.ctx.drawImage(map.image, (slot % 10) * 16, 144 - Math.floor(slot / 10) * 16, 16, 16);
    this.tiles.set(map, slot);
    this.map.needsUpdate = true;
    const free = () => {
      this.free.push(slot);
      this.tiles.delete(map);
      map.removeEventListener('dispose', free);
    };
    map.addEventListener('dispose', free);
    return slot;
  }
  dispose() {
    this.map.dispose();
  }
}
