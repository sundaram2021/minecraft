import * as THREE from 'three';
import { getBlockDef } from '../world/Blocks.js';

export class Mob {
  constructor(scene, chunkManager, x, y, z, type = 'zombie') {
    this.scene = scene;
    this.chunkManager = chunkManager;
    this.type = type;

    this.position = new THREE.Vector3(x, y, z);
    this.velocity = new THREE.Vector3(0, 0, 0);
    this.yaw = Math.random() * Math.PI * 2;
    this.targetYaw = this.yaw;

    this.health = 20;
    this.maxHealth = 20;
    this.isDead = false;
    this.hurtTimer = 0;
    this.walkAnimTime = 0;
    this.onGround = false;

    // AI timer & states
    this.state = 'idle'; // 'idle', 'wander', 'chase', 'flee', 'attack'
    this.stateTimer = 1 + Math.random() * 3;

    this.group = new THREE.Group();
    this.group.position.copy(this.position);
    this.scene.add(this.group);

    // Rigs to animate
    this.head = null;
    this.body = null;
    this.legL = null;
    this.legR = null;
    this.legBL = null;
    this.legBR = null;
    this.armL = null;
    this.armR = null;
    this.materials = [];
  }

  part(parent, mat, w, h, d, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  // Create solid colored material
  createColorMaterial(color) {
    const mat = new THREE.MeshLambertMaterial({ color });
    this.materials.push(mat);
    return mat;
  }

  takeDamage(amount, knockbackDir = null) {
    if (this.isDead) return;
    this.health -= amount;
    this.hurtTimer = 0.25; // Flash red

    if (knockbackDir) {
      this.velocity.x += knockbackDir.x * 6.0;
      this.velocity.y += 4.5;
      this.velocity.z += knockbackDir.z * 6.0;
    }

    if (this.health <= 0) {
      this.isDead = true;
    }
  }

  updatePhysics(dt) {
    const at = (x, y, z) =>
      getBlockDef(this.chunkManager.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)));
    const p = this.position;
    const water = at(p.x, p.y + 0.32, p.z).liquid;
    this.velocity.y = water
      ? Math.min(2.6, this.velocity.y + dt * 30)
      : Math.max(-16, this.velocity.y - dt * 25);
    const x = p.x + this.velocity.x * dt,
      z = p.z + this.velocity.z * dt;
    if (at(x, p.y + 0.05, z).solid || at(x, p.y + 1, z).solid) {
      if ((this.onGround || water) && !at(x, p.y + 1.1, z).solid && !at(x, p.y + 2, z).solid)
        this.velocity.y = 7.7;
      else if (this.onGround) this.yaw += 1.7;
    } else if (this.chunkManager.getChunk(Math.floor(x / 16), Math.floor(z / 16))) {
      p.x = x;
      p.z = z;
    }
    const dest = p.y + this.velocity.y * dt;
    this.onGround = false;
    if (this.velocity.y < 0 && at(p.x, dest, p.z).solid) {
      p.y = Math.floor(dest) + 1;
      this.velocity.y = 0;
      this.onGround = true;
    } else p.y = dest;

    this.group.position.copy(this.position);
    const angle = this.yaw - this.group.rotation.y;
    this.group.rotation.y += Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-14 * dt));
  }

  updateAnimation(dt, speed) {
    if (speed > 0.1) {
      this.walkAnimTime += dt * 8.0;
    } else {
      this.walkAnimTime = 0;
    }

    const swing = Math.sin(this.walkAnimTime) * 0.6;

    if (this.legL) this.legL.rotation.x = swing;
    if (this.legR) this.legR.rotation.x = -swing;
    if (this.legBL) this.legBL.rotation.x = -swing;
    if (this.legBR) this.legBR.rotation.x = swing;

    if (this.armL) this.armL.rotation.x = -swing;
    if (this.armR) this.armR.rotation.x = swing;

    // Hurt flash tint
    if (!this.restingColors) this.restingColors = this.materials.map((m) => m.color.clone());
    if (this.hurtTimer > 0) {
      this.wasHurt = true;
      this.hurtTimer -= dt;
      for (const mat of this.materials) {
        mat.color.setHex(0xff3333);
      }
    } else if (this.wasHurt) {
      this.materials.forEach((m, i) => m.color.copy(this.restingColors[i]));
      this.restoreOriginalColors();
      this.wasHurt = false;
    }
  }

  restoreOriginalColors() {}

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((part) => part.geometry?.dispose());
    for (const mat of this.materials) {
      mat.map?.dispose();
      mat.dispose();
    }
  }
}
