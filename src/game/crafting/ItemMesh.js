import * as THREE from 'three';
import { itemAtlas } from './ItemAtlas.js';
import { extrudePixels } from './Extrusion.js';

const patterns = new Map();
export function itemMesh(id, size) {
  const canvas = itemAtlas.patterns.get(id);
  if (!canvas) return null;
  const { width, height } = canvas;
  if (!patterns.has(id)) {
    const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
    patterns.set(id, extrudePixels(data, width, height));
  }
  // CPU arrays are immutable. Each held item or loose drop owns its GPU
  // buffers so removing it never invalidates another copy in the world.
  const p = patterns.get(id);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(p.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(p.normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(p.colors, 3));
  geo.setIndex(new THREE.BufferAttribute(p.indices, 1));
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.scale.setScalar(size / width);
  return mesh;
}
