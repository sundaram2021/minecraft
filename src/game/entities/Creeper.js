import * as THREE from 'three';
import { Mob } from './Mob.js';
import { sound } from '../audio/SoundSynthesizer.js';
import { BLOCKS } from '../world/Blocks.js';

export class Creeper extends Mob {
  constructor(scene, chunkManager, particleEngine, x, y, z) {
    super(scene, chunkManager, x, y, z, 'creeper');
    this.particleEngine = particleEngine;
    this.health = 20;
    this.maxHealth = 20;
    this.moveSpeed = 2.2;

    this.fuseTime = 0;
    this.fuseDuration = 1.4;
    this.isHissing = false;
    this.exploded = false;

    this.buildMesh();
  }

  // A low, six-legged basalt beetle with a glowing amber pressure sac.
  buildMesh() {
    this.bodyMat = this.createColorMaterial(0x433556);
    this.faceMat = this.createColorMaterial(0xf97e38);
    const dark = this.createColorMaterial(0x241e33);
    const tip = this.createColorMaterial(0xffdc76);
    this.body = this.part(this.group, this.bodyMat, 1, 0.62, 1.18, 0, 0.65, 0);
    this.part(this.body, this.faceMat, 0.86, 0.32, 0.85, 0, 0.39, 0.06);
    this.part(this.body, tip, 0.6, 0.23, 0.54, 0, 0.59, 0.06);
    this.head = this.part(this.group, dark, 0.8, 0.46, 0.42, 0, 0.56, -0.68);
    for (const side of [-1, 1]) {
      this.part(this.head, tip, 0.16, 0.13, 0.06, side * 0.22, 0.04, -0.225);
      this.part(this.head, this.faceMat, 0.1, 0.22, 0.34, side * 0.34, -0.08, -0.34);
      this.part(this.body, dark, 0.15, 0.26, 0.92, side * 0.49, 0.22, 0);
      for (let i = -1; i <= 1; i++) {
        const leg = this.part(this.group, dark, 0.16, 0.46, 0.18, side * 0.53, 0.23, 0.43 * i);
        leg.rotation.z = side * 0.35;
        if (i !== 0) this['leg' + (i > 0 ? 'B' : '') + (side > 0 ? 'R' : 'L')] = leg;
      }
    }
  }

  restoreOriginalColors() {
    if (!this.isHissing) {
      this.bodyMat.color.setHex(0x433556);
      this.faceMat.color.setHex(0xf97e38);
    }
  }

  explode(playerEntity) {
    if (this.exploded) return;
    this.exploded = true;
    this.isDead = true;

    const ex = Math.floor(this.position.x);
    const ey = Math.floor(this.position.y);
    const ez = Math.floor(this.position.z);

    // Audio & particles
    sound.playExplosion();
    if (this.particleEngine) {
      this.particleEngine.spawnExplosion(this.position);
    }

    // Crater block destruction (radius 2.5)
    const radius = 2.5;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dz = -3; dz <= 3; dz++) {
        for (let dx = -3; dx <= 3; dx++) {
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (dist <= radius) {
            const bx = ex + dx;
            const by = ey + dy;
            const bz = ez + dz;
            const bId = this.chunkManager.getBlock(bx, by, bz);
            if (bId !== BLOCKS.AIR && bId !== BLOCKS.BEDROCK) {
              this.chunkManager.setBlock(bx, by, bz, BLOCKS.AIR);
            }
          }
        }
      }
    }

    // Damage player if in range
    if (playerEntity) {
      const dist = this.position.distanceTo(playerEntity.physics.position);
      if (dist < 5.0) {
        const dmg = Math.round((1 - dist / 5.0) * 16);
        const knockDir = new THREE.Vector3()
          .subVectors(playerEntity.physics.position, this.position)
          .normalize();
        playerEntity.takeDamage(Math.max(4, dmg), 'Ember beetle', knockDir);
      }
    }
  }

  update(dt, playerPos, playerEntity) {
    if (this.exploded || this.isDead) return;

    const distToPlayer = this.position.distanceTo(playerPos);
    let speed = 0;

    if (distToPlayer < 14.0) {
      const dx = playerPos.x - this.position.x;
      const dz = playerPos.z - this.position.z;
      this.yaw = Math.atan2(-dx, -dz);

      if (distToPlayer < 3.2) {
        this.velocity.x = this.velocity.z = 0;
        // In fuse range!
        if (!this.isHissing) {
          sound.playCreeperHiss();
          this.isHissing = true;
        }

        this.fuseTime += dt;
        // Inflate scale & flash white
        const scale = 1.0 + (this.fuseTime / this.fuseDuration) * 0.35;
        this.group.scale.set(scale, scale, scale);

        const flash = Math.sin(this.fuseTime * 28) > 0;
        this.bodyMat.color.setHex(flash ? 0xffffff : 0x888888);
        this.faceMat.color.setHex(flash ? 0xffffff : 0x888888);

        if (this.fuseTime >= this.fuseDuration) {
          this.explode(playerEntity);
          return;
        }
      } else {
        // Out of fuse range: defuse
        if (this.isHissing && distToPlayer > 4.5) {
          this.isHissing = false;
          this.fuseTime = 0;
          this.group.scale.set(1, 1, 1);
          this.restoreOriginalColors();
        }

        speed = this.moveSpeed;
        this.velocity.x = -Math.sin(this.yaw) * speed;
        this.velocity.z = -Math.cos(this.yaw) * speed;
      }
    } else {
      this.isHissing = false;
      this.fuseTime = 0;
      this.group.scale.set(1, 1, 1);
      this.restoreOriginalColors();
    }

    this.updatePhysics(dt);
    this.updateAnimation(dt, speed);
  }
}
