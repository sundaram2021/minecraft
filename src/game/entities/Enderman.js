import { Mob } from './Mob.js';

export class Enderman extends Mob {
  constructor(scene, chunkManager, x, y, z) {
    super(scene, chunkManager, x, y, z, 'enderman');
    this.health = 40;
    this.maxHealth = 40;
    this.moveSpeed = 2.2;
    this.teleportTimer = 3 + Math.random() * 5;
    this.attackTimer = 0;
    this.phase = 0;
    this.aggro = false;
    this.buildMesh();
  }
  // A hovering, three-eyed crystal ray with hinged wings.
  buildMesh() {
    this.bodyMat = this.createColorMaterial(0x335299);
    this.eyeMat = this.createColorMaterial(0x6cfff0);
    const trim = this.createColorMaterial(0x8875d6);
    this.body = this.part(this.group, this.bodyMat, 0.72, 0.44, 1.16, 0, 1, 0);
    for (let i = -1; i <= 1; i++) this.part(this.body, this.eyeMat, 0.115, 0.115, 0.05, i * 0.2, 0, -0.59);
    for (const side of [-1, 1]) {
      const wing = this.part(this.body, trim, 0.75, 0.13, 0.74, side * 0.69, 0, 0.04);
      this.part(wing, this.eyeMat, 0.36, 0.09, 0.42, side * 0.52, 0, 0.12);
      this[side > 0 ? 'right' : 'left'] = wing;
    }
    this.part(this.body, trim, 0.19, 0.19, 0.85, 0, 0, 0.85);
    this.part(this.body, this.eyeMat, 0.27, 0.27, 0.23, 0, 0, 1.34);
  }
  restoreOriginalColors() {
    this.bodyMat.color.setHex(0x335299);
    this.eyeMat.color.setHex(0x6cfff0);
  }
  takeDamage(amount, dir) {
    super.takeDamage(amount, dir);
    // teleport on hit
    this.teleportRandom();
  }
  teleportRandom() {
    const ang = Math.random() * Math.PI * 2;
    const dist = 6 + Math.random() * 10;
    const nx = this.position.x + Math.sin(ang) * dist;
    const nz = this.position.z + Math.cos(ang) * dist;
    // find ground
    let ny = this.position.y;
    for (let y = 120; y > 2; y--) {
      const b = this.chunkManager.getBlock(Math.floor(nx), y, Math.floor(nz));
      if (b !== 0) {
        ny = y + 1;
        break;
      }
    }
    this.position.set(nx, ny, nz);
    this.group.position.copy(this.position);
  }
  update(dt, playerPos, playerEntity) {
    this.teleportTimer -= dt;
    if (this.teleportTimer <= 0) {
      this.teleportTimer = 6 + Math.random() * 8;
      if (Math.random() < 0.25) this.teleportRandom();
    }
    const dist = this.position.distanceTo(playerPos);
    if (dist < 14) {
      this.aggro = true;
      this.yaw = Math.atan2(this.position.x - playerPos.x, this.position.z - playerPos.z);
    } else if (dist > 28) this.aggro = false;
    let speed = 0;
    if (this.aggro) {
      speed = 3.4;
      this.velocity.x = -Math.sin(this.yaw) * speed;
      this.velocity.z = -Math.cos(this.yaw) * speed;
      if (dist < 1.4 && this.attackTimer <= 0) {
        if (playerEntity) playerEntity.takeDamage(5, 'Crystal ray');
        this.attackTimer = 1.0;
      }
    } else {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.stateTimer = 3 + Math.random() * 4;
        this.state = Math.random() < 0.5 ? 'wander' : 'idle';
        if (this.state === 'wander') this.yaw = Math.random() * Math.PI * 2;
      }
      if (this.state === 'wander') {
        speed = this.moveSpeed;
        this.velocity.x = -Math.sin(this.yaw) * speed;
        this.velocity.z = -Math.cos(this.yaw) * speed;
      } else {
        this.velocity.x = 0;
        this.velocity.z = 0;
      }
    }
    if (this.attackTimer > 0) this.attackTimer -= dt;
    else this.attackTimer = 0;
    this.updatePhysics(dt);
    this.updateAnimation(dt, speed);
    this.phase += dt;
    this.body.position.y = 1 + 0.2 * Math.cos(this.phase * 2);
    this.left.rotation.z = Math.sin(this.phase * 5) * 0.5;
    this.right.rotation.z = -this.left.rotation.z;
  }
}
