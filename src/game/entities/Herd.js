import { Coats } from './Coats.js';
import * as THREE from 'three';
import { getBlockDef } from '../world/Blocks.js';

// Animate the existing joints in local space, then submit their world matrices
// to a single box mesh. Skin and face tiles can vary independently on each joint.
export class Herd {
  constructor(scene) {
    const capacity = 2048;
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), capacity);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(
      THREE.DynamicDrawUsage,
    );
    if (typeof document !== 'undefined') this.coats = new Coats(mesh);
    this.mesh = mesh;
    this.mat = new THREE.Matrix4();
    scene.add(mesh);
  }
  register(mob) {
    const pieces = [];
    let compatible = true;
    mob.group.traverse((o) => {
      if (!o.isMesh) return;
      const materials = Array.isArray(o.material) ? o.material : [o.material];
      if (
        o.geometry.type !== 'BoxGeometry' ||
        materials.some(
          (mat) =>
            !mat.isMeshLambertMaterial ||
            mat.transparent ||
            (mat.map &&
              (!this.coats ||
                !mat.map.isCanvasTexture ||
                mat.map.image.width !== 16 ||
                mat.map.image.height !== 16)),
        ) ||
        materials.slice(0, 5).some((m) => m !== materials[0])
      ) {
        compatible = false;
        return;
      }
      const material = materials[0],
        face = materials[5] ?? material;
      const { width, height, depth } = o.geometry.parameters;
      pieces.push({ node: o, material, face, dimensions: new THREE.Vector3(width, height, depth) });
    });
    if (!compatible || !pieces.length) return;
    if (this.coats)
      for (const part of pieces) {
        part.tile = this.coats.tile(part.material.map);
        part.front = this.coats.tile(part.face.map);
      }
    mob.parts = pieces;
    mob.group.removeFromParent();
  }
  // When sun shadows are off, project a small contact patch onto the
  // actual solid voxels under each animal. Clip at ledges and water.
  contacts(mobs, world) {
    if (!this.contactMesh) {
      const geo = new THREE.PlaneGeometry().rotateX(-Math.PI / 2);
      const material = new THREE.MeshBasicMaterial({
        color: 0x221935,
        transparent: true,
        opacity: 0.29,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const contact = new THREE.InstancedMesh(geo, material, 28 * 9);
      contact.frustumCulled = false;
      contact.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.mesh.parent.add(contact);
      this.contactMesh = contact;
    }
    const batch = this.contactMesh;
    let i = 0;
    for (const mob of mobs) {
      const { x, y, z } = mob.position;
      const floor = Math.floor(y - 0.01);
      if (y - floor < 0.95 || !mob.group.visible) continue;
      const r = mob.type === 'chicken' ? 0.29 : mob.type === 'fox' ? 0.36 : 0.52;
      for (let a = Math.floor(x - r); a < x + r; a++)
        for (let b = Math.floor(z - r); b < z + r; b++) {
          if (!getBlockDef(world.getBlock(a, floor, b)).solid) continue;
          const l = Math.max(x - r, a),
            t = Math.max(z - r, b),
            w = Math.min(x + r, a + 1) - l,
            d = Math.min(z + r, b + 1) - t;
          batch.setMatrixAt(
            i++,
            this.mat.makeScale(w, 1, d).setPosition(l + w / 2, floor + 1.003, t + d / 2),
          );
        }
    }
    batch.count = i;
    batch.visible = i > 0;
    if (i) {
      batch.instanceMatrix.clearUpdateRanges();
      batch.instanceMatrix.addUpdateRange(0, i * 16);
      batch.instanceMatrix.needsUpdate = true;
    }
  }
  update(mobs, planes, ground) {
    if (ground) this.contacts(mobs, ground);
    else if (this.contactMesh) this.contactMesh.visible = false;
    const mesh = this.mesh;
    let i = 0;
    for (const mob of mobs) {
      if (!mob.parts || !mob.group.visible) continue;
      // Bound the whole rig including antlers and swinging limbs. A
      // shadow update needs the off-camera animals as well.
      if (planes && planes.some((p) => p.distanceToPoint(mob.position) < -4)) continue;
      mob.group.updateMatrixWorld();
      for (const { node, dimensions, material, tile, front } of mob.parts) {
        if (!node.visible || !node.parent.visible) continue;
        mesh.setMatrixAt(i, this.mat.copy(node.matrixWorld).scale(dimensions));
        this.coats?.cells.setXY(i, tile, front);
        mesh.setColorAt(i++, material.color);
      }
    }
    mesh.count = i;
    for (const attr of [mesh.instanceMatrix, mesh.instanceColor, this.coats?.cells]) {
      if (!attr || !i) continue;
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, i * attr.itemSize);
      attr.needsUpdate = true;
    }
    mesh.visible = i > 0;
  }
  dispose() {
    this.coats?.dispose();
    for (const mesh of [this.mesh, this.contactMesh]) {
      if (!mesh) continue;
      mesh.dispose();
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
