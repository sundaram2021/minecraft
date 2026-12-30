import { Mob } from './Mob.js';

// Ridge stags graze in clearings, watch approaching players and bolt uphill.
export class Stag extends Mob {
  constructor(scene, world, x, y, z) {
    super(scene, world, x, y, z, 'stag');
    this.health = this.maxHealth = 14;
    const chestnut = this.createColorMaterial(0xb86134),
      flank = this.createColorMaterial(0xe99049),
      ivory = this.createColorMaterial(0xffdfa5),
      hoof = this.createColorMaterial(0x412635);
    this.palette = this.materials.map((m) => m.color.clone());
    const box = this.part.bind(this);
    this.body = box(this.group, chestnut, 0.62, 0.58, 1.24, 0, 1.06, 0);
    box(this.body, ivory, 0.57, 0.14, 0.97, 0, -0.26, 0.03);
    this.tail = box(this.body, ivory, 0.16, 0.24, 0.21, 0, 0.1, 0.68);
    this.neck = box(this.group, flank, 0.37, 0.69, 0.41, 0, 1.46, -0.58);
    this.neck.rotation.x = -0.32;
    this.head = box(this.neck, chestnut, 0.4, 0.35, 0.57, 0, 0.36, -0.13);
    box(this.head, ivory, 0.31, 0.19, 0.26, 0, -0.09, -0.32);
    box(this.head, hoof, 0.25, 0.12, 0.12, 0, -0.04, -0.42);
    this.legs = [];
    for (const side of [-1, 1]) {
      box(this.head, hoof, 0.06, 0.08, 0.09, 0.2 * side, 0.014, -0.15);
      const ear = box(this.head, flank, 0.19, 0.12, 0.1, 0.25 * side, 0.21, 0.12);
      ear.rotation.z = side * 0.56;
      const horn = box(this.head, ivory, 0.073, 0.39, 0.08, side * 0.124, 0.34, 0.04);
      horn.rotation.z = -side * 0.33;
      box(horn, ivory, 0.21, 0.07, 0.07, side * 0.09, 0.15, 0);
      box(horn, ivory, 0.06, 0.2, 0.07, side * 0.19, 0.22, 0);
      box(horn, ivory, 0.07, 0.18, 0.07, 0, 0.25, 0);
      for (const z of [-1, 1]) {
        const leg = box(this.group, chestnut, 0.16, 0.46, 0.18, side * 0.19, 0.74, z * 0.43);
        box(leg, flank, 0.119, 0.44, 0.136, 0, -0.43, 0);
        box(leg, hoof, 0.136, 0.12, 0.18, 0, -0.68, -0.02);
        this.legs.push({ leg, phase: side * z });
      }
      for (let j = 0; j < 5; j++)
        box(this.body, ivory, 0.025, 0.052, 0.092, 0.31 * side, 0.14 - (j % 2) * 0.11, j * 0.16 - 0.23);
    }
    this.time = Math.random() * 4;
  }
  restoreOriginalColors() {
    this.materials.forEach((m, i) => m.color.copy(this.palette[i]));
  }
  update(dt, pos) {
    this.time += dt;
    this.stateTimer -= dt;
    const dist = this.position.distanceTo(pos);
    if (dist < 5.5) {
      this.state = 'flee';
      this.stateTimer = 1.55;
      this.yaw = Math.atan2(pos.x - this.position.x, pos.z - this.position.z);
    } else if (this.stateTimer <= 0) {
      this.stateTimer = 2 + Math.random() * 3;
      this.state = this.state === 'idle' ? 'wander' : 'idle';
      this.yaw += Math.random() * 2 - 1;
    }
    const speed = this.state === 'flee' ? 5.7 : this.state === 'wander' ? 1.36 : 0;
    this.velocity.x = -Math.sin(this.yaw) * speed;
    this.velocity.z = -Math.cos(this.yaw) * speed;
    this.updatePhysics(dt);
    this.updateAnimation(dt, speed);
    const bob = Math.sin(this.walkAnimTime);
    this.neck.rotation.x =
      dist < 9 ? -0.21 : speed ? -0.4 + bob * 0.05 : -0.89 + 0.63 * Math.cos(this.time * 1.7);
    this.head.rotation.x = -this.neck.rotation.x * 0.7;
    this.tail.rotation.x = Math.sin(this.time * 3) * 0.24;
    for (const { leg, phase } of this.legs) leg.rotation.x = bob * 0.62 * phase;
  }
}
