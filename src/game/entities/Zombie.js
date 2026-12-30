import { Mob } from './Mob.js';
import { sound } from '../audio/SoundSynthesizer.js';

export class Zombie extends Mob {
  constructor(scene, chunkManager, x, y, z) {
    super(scene, chunkManager, x, y, z, 'zombie');
    this.health = 20;
    this.maxHealth = 20;
    this.moveSpeed = 2.4;
    this.attackCooldown = 0;

    this.buildMesh();
  }

  buildMesh() {
    this.bark = this.createColorMaterial(0x725139);
    this.moss = this.createColorMaterial(0x719148);
    const glow = this.createColorMaterial(0xffbc53);
    this.body = this.part(this.group, this.bark, 0.83, 0.85, 0.54, 0, 0.88, 0);
    this.head = this.part(this.group, this.moss, 0.74, 0.53, 0.62, 0, 1.52, -0.07);
    this.part(this.head, this.bark, 0.6, 0.36, 0.13, 0, -0.1, -0.31);
    this.part(this.body, this.moss, 0.95, 0.27, 0.63, 0, 0.33, 0.02);
    for (const side of [-1, 1]) {
      this.part(this.head, glow, 0.112, 0.12, 0.07, side * 0.14, -0.06, -0.38);
      this.part(this.head, this.bark, 0.12, 0.5, 0.15, side * 0.28, 0.43, 0);
      this.part(this.head, this.moss, 0.33, 0.19, 0.32, side * 0.37, 0.64, 0);
      this[side < 0 ? 'legL' : 'legR'] = this.part(
        this.group,
        this.bark,
        0.29,
        0.56,
        0.35,
        side * 0.22,
        0.28,
        0,
      );
      const arm = this.part(this.group, this.bark, 0.25, 0.73, 0.35, side * 0.57, 0.83, -0.06);
      this.part(arm, this.moss, 0.34, 0.33, 0.47, 0, 0.35, 0);
      this[side < 0 ? 'armL' : 'armR'] = arm;
    }
  }
  restoreOriginalColors() {
    this.bark.color.setHex(0x725139);
    this.moss.color.setHex(0x719148);
  }

  update(dt, playerPos, playerEntity) {
    if (this.attackCooldown > 0) {
      this.attackCooldown -= dt;
    }

    const distToPlayer = this.position.distanceTo(playerPos);
    let speed = 0;

    if (distToPlayer < 16.0) {
      const dx = playerPos.x - this.position.x;
      const dz = playerPos.z - this.position.z;
      this.yaw = Math.atan2(-dx, -dz);

      speed = this.moveSpeed;
      this.velocity.x = -Math.sin(this.yaw) * speed;
      this.velocity.z = -Math.cos(this.yaw) * speed;

      // Occasional zombie groan sound
      if (Math.random() < 0.006) {
        sound.playZombieGroan();
      }

      // Attack player on contact
      if (distToPlayer < 1.3 && this.attackCooldown <= 0 && playerEntity) {
        playerEntity.takeDamage(3, 'Briar walker');
        this.attackCooldown = 1.0;
      }
    } else {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.stateTimer = 2 + Math.random() * 3;
        this.state = Math.random() < 0.4 ? 'wander' : 'idle';
        if (this.state === 'wander') {
          this.yaw = Math.random() * Math.PI * 2;
        }
      }

      if (this.state === 'wander') {
        speed = this.moveSpeed * 0.5;
        this.velocity.x = -Math.sin(this.yaw) * speed;
        this.velocity.z = -Math.cos(this.yaw) * speed;
      } else {
        this.velocity.x = 0;
        this.velocity.z = 0;
      }
    }

    this.updatePhysics(dt);
    this.updateAnimation(dt, speed);
  }
}
