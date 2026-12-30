import * as THREE from 'three';
import { itemAtlas } from './ItemAtlas.js';

// Extrude the same hand-drawn pixel patterns that the pack uses. Instances
// share one cube and one draw call per item. No sprite billboards in the world.
const patterns = new Map();
export function itemMesh(id, size) {
  const canvas = itemAtlas.patterns.get(id);
  if (!canvas) return null;
  if (!patterns.has(id)) {
    const { width: w, height: h } = canvas;
    const bytes = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    const pixels = [];
    for (let i = 0; i < bytes.length; i += 4) {
      if (bytes[i + 3] < 100) continue;
      const color = new THREE.Color().setRGB(
        bytes[i] / 255,
        bytes[i + 1] / 255,
        bytes[i + 2] / 255,
        THREE.SRGBColorSpace,
      );
      pixels.push([((i / 4) % w) - w / 2 + 0.5, h / 2 - Math.floor(i / 4 / w) - 0.5, color]);
    }
    patterns.set(id, pixels);
  }
  const pixels = patterns.get(id);
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1.75),
    new THREE.MeshLambertMaterial(),
    pixels.length,
  );
  const matrix = new THREE.Matrix4();
  pixels.forEach(([x, y, color], i) => {
    mesh.setMatrixAt(i, matrix.makeTranslation(x, y, 0));
    mesh.setColorAt(i, color);
  });
  mesh.scale.setScalar(size / canvas.width);
  return mesh;
}
