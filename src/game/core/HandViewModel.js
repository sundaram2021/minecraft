import { itemMesh } from '../crafting/ItemMesh.js';
import * as THREE from 'three';
import { textureAtlas } from '../world/TextureAtlas.js';
import { getBlockDef } from '../world/Blocks.js';

export class HandViewModel {
  constructor(camera) {
    this.camera = camera;
    this.group = new THREE.Group();
    this.camera.add(this.group);

    this.cache = new Map();
    this.currentMesh = null;
    this.swingProgress = 0;
    this.isSwinging = false;
    this.currentSlot = null;
    this.walkBobTimer = 0;

    // Base transform in camera space (lower right)
    this.basePos = new THREE.Vector3(0.51, -0.28, -0.62);
    this.baseRot = new THREE.Euler(0.2, -0.32, 0.12);

    this.group.position.copy(this.basePos);
    this.group.rotation.copy(this.baseRot);

    this.updateHeldItem(null);
  }

  triggerSwing() {
    this.isSwinging = true;
    this.swingProgress = 0;
  }

  // Create textured glove canvas
  createGloveTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    // Upper sleeve (Ranger’s classic cyan shirt #226863)
    ctx.fillStyle = '#226863';
    ctx.fillRect(0, 0, 32, 28);
    ctx.fillStyle = '#9d542d';
    ctx.fillRect(0, 26, 32, 2); // Hem
    ctx.fillStyle = '#e4ac43';
    ctx.fillRect(0, 2, 32, 3); // Highlight

    // Skin (Ranger’s tanned skin #975734)
    ctx.fillStyle = '#975734';
    ctx.fillRect(0, 28, 32, 36);
    // Knuckle & muscle shading
    ctx.fillStyle = '#9e6d42';
    ctx.fillRect(4, 34, 24, 2);
    ctx.fillRect(4, 52, 24, 4); // Knuckles
    ctx.fillStyle = '#cca072';
    ctx.fillRect(2, 36, 4, 16); // Highlight

    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    return tex;
  }

  updateHeldItem(slot) {
    if (this.currentMesh && this.currentSlot?.id === slot?.id) return;
    this.currentSlot = slot;
    this.equipTime = 0.14;

    if (this.currentMesh) {
      this.group.remove(this.currentMesh);
      this.cache.set(this.currentId, this.currentMesh);
      if (this.cache.size > 11) {
        const oldest = this.cache.keys().next().value;
        this.release(this.cache.get(oldest));
        this.cache.delete(oldest);
      }
    }
    this.currentId = slot?.id;
    this.currentMesh = this.cache.get(this.currentId);
    if (this.currentMesh) {
      this.cache.delete(this.currentId);
      this.group.add(this.currentMesh);
      return;
    }

    if (!slot) {
      // Ranger sleeve
      const armGeo = new THREE.BoxGeometry(0.18, 0.58, 0.18);
      const armMat = new THREE.MeshLambertMaterial({
        map: this.createGloveTexture(),
      });
      this.currentMesh = new THREE.Mesh(armGeo, armMat);
      this.currentMesh.position.set(0, -0.05, 0);
      this.currentMesh.rotation.set(-0.35, 0.25, -0.22);
      this.group.add(this.currentMesh);
      return;
    }

    if (typeof slot.id === 'number' && slot.id !== 22) {
      // 2. Held 3D Voxel Block (Tilted isometric preview)
      const geo = new THREE.BoxGeometry(0.28, 0.28, 0.28);
      const mat = new THREE.MeshLambertMaterial({
        map: textureAtlas.texture,
        transparent: false,
      });
      this.currentMesh = new THREE.Mesh(geo, mat);

      const def = getBlockDef(slot.id);
      let texKey = 'dirt';
      if (def.textures) {
        texKey = def.textures.top || def.textures.all || def.textures.side || 'dirt';
      }

      const uvs = geo.attributes.uv;
      for (let i = 0; i < uvs.count; i += 4) {
        const face = ['east', 'west', 'top', 'bottom', 'south', 'north'][i / 4];
        const uv = textureAtlas.getUV(def.textures[face] || def.textures.side || texKey);
        uvs.setXY(i, uv.u0, uv.v1);
        uvs.setXY(i + 1, uv.u1, uv.v1);
        uvs.setXY(i + 2, uv.u0, uv.v0);
        uvs.setXY(i + 3, uv.u1, uv.v0);
      }
      uvs.needsUpdate = true;

      this.currentMesh.position.set(0, 0, 0);
      this.currentMesh.rotation.set(0.35, 0.65, 0);
      this.group.add(this.currentMesh);
    } else {
      const tool = /_(pickaxe|axe|shovel|sword|hoe)$/.test(slot.id);
      this.currentMesh = itemMesh(slot.id === 22 ? 'torch' : slot.id, tool ? 0.38 : 0.32);
      if (!this.currentMesh) return;
      this.currentMesh.rotation.set(-0.21, 0.28, tool ? 0.85 : slot.id === 'bow' ? 0.76 : 0.16);
      this.group.add(this.currentMesh);
    }
  }

  release(mesh) {
    if (!mesh) return;
    mesh.traverse((part) => {
      if (part.isInstancedMesh) part.dispose();
      part.geometry?.dispose();
      if (part.material?.map && part.material.map !== textureAtlas.texture) part.material.map.dispose();
      part.material?.dispose();
    });
  }

  dispose() {
    this.group.removeFromParent();
    this.release(this.currentMesh);
    for (const mesh of this.cache.values()) this.release(mesh);
    this.cache.clear();
  }

  update(dt, isMoving = false, speed = 0) {
    // 1. Natural Walk Bobbing
    if (isMoving && speed > 0.5) {
      this.walkBobTimer += dt * 8.5;
      const bobX = Math.sin(this.walkBobTimer * 0.5) * 0.018;
      const bobY = Math.abs(Math.sin(this.walkBobTimer)) * 0.022;
      this.basePos.x = 0.51 + bobX;
      this.basePos.y = -0.28 + bobY;
    } else {
      this.walkBobTimer = 0;
      this.basePos.set(0.51, -0.28, -0.62);
    }

    this.basePos.x *= Math.min(1, this.camera.aspect / 1.54);
    this.equipTime = Math.max(0, this.equipTime - dt);
    this.basePos.y -= this.equipTime * 1.15;
    // 2. Mining / Attack Swing Physics
    if (this.isSwinging) {
      this.swingProgress += dt * 5.5; // Quick snappy swing ~0.18s
      if (this.swingProgress >= 1.0) {
        this.swingProgress = 0;
        this.isSwinging = false;
      }

      // Parabolic forward chop with roll
      const swingAngle = Math.sin(this.swingProgress * Math.PI);
      this.group.position.set(
        this.basePos.x - swingAngle * 0.18,
        this.basePos.y - swingAngle * 0.14,
        this.basePos.z + swingAngle * 0.12,
      );
      this.group.rotation.set(
        this.baseRot.x + swingAngle * 0.95,
        this.baseRot.y - swingAngle * 0.75,
        this.baseRot.z + swingAngle * 0.66,
      );
    } else {
      this.group.position.copy(this.basePos);
      this.group.rotation.copy(this.baseRot);
    }
  }
}
