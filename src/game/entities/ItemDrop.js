import { insert } from '../crafting/Inventory.js';
import { itemMesh } from '../crafting/ItemMesh.js';
import * as THREE from 'three';
import { textureAtlas } from '../world/TextureAtlas.js';
import { getBlockDef } from '../world/Blocks.js';
import { sound } from '../audio/SoundSynthesizer.js';

export class ItemDrop {
  constructor(scene, chunkManager, itemId, count, x, y, z, vx = 0, vy = 3.0, vz = 0) {
    this.scene = scene;
    this.chunkManager = chunkManager;
    this.itemId = itemId;
    this.count = count;

    this.position = new THREE.Vector3(x, y, z);
    this.velocity = new THREE.Vector3(vx, vy, vz);
    this.onGround = false;
    this.age = 0;
    this.maxAge = 300; // 5 minutes lifetime
    this.isCollected = false;

    // Create 3D miniature item mesh
    const geo = new THREE.BoxGeometry(0.28, 0.28, 0.28);
    const mat = new THREE.MeshLambertMaterial({
      map: textureAtlas.texture,
      transparent: false,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.copy(this.position);
    this.scene.add(this.mesh);

    // Apply texture UVs if block
    const def = typeof itemId === 'number' ? getBlockDef(itemId) : null;
    let texKey = 'stone';
    if (def && def.textures) {
      texKey = def.textures.top || def.textures.all || def.textures.side || 'dirt';
    }
    const uv = textureAtlas.getUV(texKey);
    const uvs = geo.attributes.uv;
    for (let i = 0; i < uvs.count; i += 4) {
      uvs.setXY(i, uv.u0, uv.v0);
      uvs.setXY(i + 1, uv.u1, uv.v0);
      uvs.setXY(i + 2, uv.u0, uv.v1);
      uvs.setXY(i + 3, uv.u1, uv.v1);
    }
    uvs.needsUpdate = true;
    if (typeof itemId === 'string') {
      const model = itemMesh(itemId, 0.38);
      if (model) {
        this.mesh.removeFromParent();
        geo.dispose();
        mat.dispose();
        this.mesh = model;
        model.position.copy(this.position);
        this.scene.add(model);
      }
    }
  }

  update(dt, playerPos, playerInventory) {
    if (this.isCollected) return true;

    if (!this.chunkManager.getChunk(Math.floor(this.position.x / 16), Math.floor(this.position.z / 16))) {
      this.mesh.visible = false;
      return false;
    }
    this.mesh.visible = true;
    this.age += dt;
    if (this.age > this.maxAge) {
      this.dispose();
      return true;
    }

    // Gentle spinning & hovering animation
    this.mesh.rotation.y += 2.0 * dt;

    const target = playerPos.clone();
    target.y += 0.78;
    const dist = this.position.distanceTo(target);
    // Once in reach, finish the pull even when the player is sprinting
    // past the drop. Avoid snapping back onto the ledge it came from.
    if (dist < 2.85 && this.age > 0.24) this.attracted = true;
    if (dist > 3.5) this.attracted = false;
    if (this.attracted) {
      this.position.lerp(target, 1 - Math.exp(-12 * dt));
      this.velocity.set(0, 0, 0);
      if (
        dist < 0.65 &&
        insert(playerInventory.inventory, {
          id: this.itemId,
          count: this.count,
          durability: this.durability,
          maxDurability: this.maxDurability,
        })
      ) {
        sound.playItemPickup();
        this.isCollected = true;
        this.dispose();
        return true;
      }
    } else if (!this.onGround) this.velocity.y = Math.max(-12, this.velocity.y - 18 * dt);

    // Velocity integration
    this.position.x += this.velocity.x * dt;
    this.position.y += this.velocity.y * dt;
    this.position.z += this.velocity.z * dt;

    // Ground check
    const blockBelow = this.chunkManager.getBlock(
      Math.floor(this.position.x),
      Math.floor(this.position.y - 0.1),
      Math.floor(this.position.z),
    );
    const def = getBlockDef(blockBelow);
    if (!this.attracted && def.solid) {
      this.position.y = Math.floor(this.position.y - 0.1) + 1.1;
      this.velocity.y = 0;
      const friction = Math.exp(-29 * dt);
      this.velocity.x *= friction;
      this.velocity.z *= friction;
      this.onGround = true;
    } else {
      this.onGround = false;
    }

    // Floating bob
    const bob = Math.sin(this.age * 4.0) * 0.04;
    this.mesh.position.set(this.position.x, this.position.y + bob, this.position.z);

    return false;
  }

  dispose() {
    this.scene.remove(this.mesh);
    if (this.mesh.isInstancedMesh) this.mesh.dispose();
    if (this.mesh.geometry) this.mesh.geometry.dispose();

    this.mesh.material.dispose();
  }
}
