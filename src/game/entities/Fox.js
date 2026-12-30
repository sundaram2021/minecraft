import * as THREE from 'three';
import { Mob } from './Mob.js';

export class Fox extends Mob {
  constructor(scene, chunks, x, y, z) {
    super(scene, chunks, x, y, z, 'fox');
    this.health = this.maxHealth = 8;
    this.phase = 0;
    const amber = this.createColorMaterial(0xe57728),
      cream = this.createColorMaterial(0xffedc4),
      dark = this.createColorMaterial(0x32293a);
    this.coat = [amber, cream, dark];
    const box = (parent, mat, w, h, d, x, y, z) => {
      const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      part.position.set(x, y, z);
      parent.add(part);
      return part;
    };
    this.body = box(this.group, amber, 0.49, 0.44, 0.84, 0, 0.53, 0);
    this.head = box(this.group, amber, 0.57, 0.44, 0.46, 0, 0.77, -0.45);
    box(this.head, cream, 0.54, 0.15, 0.35, 0, -0.14, -0.08);
    box(this.head, cream, 0.25, 0.15, 0.19, 0, -0.1, -0.31);
    box(this.head, dark, 0.11, 0.08, 0.07, 0, -0.045, -0.41);
    for (const s of [-1, 1]) {
      const ear = box(this.head, amber, 0.14, 0.21, 0.12, s * 0.195, 0.29, 0.04);
      box(ear, dark, 0.14, 0.065, 0.12, 0, 0.13, 0);
      box(ear, cream, 0.075, 0.13, 0.02, 0, 0, -0.065);
      box(this.head, cream, 0.095, 0.028, 0.04, s * 0.16, 0.096, -0.23);
      box(this.head, cream, 0.018, 0.023, 0.02, s * 0.15, 0.032, -0.26);
      box(this.head, dark, 0.066, 0.078, 0.035, s * 0.16, 0.015, -0.234);
    }
    box(this.body, cream, 0.375, 0.23, 0.18, 0, 0.01, -0.372);
    box(this.body, cream, 0.22, 0.12, 0.17, 0, -0.146, -0.36);
    this.tail = box(this.group, amber, 0.25, 0.26, 0.62, 0, 0.64, 0.62);
    box(this.tail, cream, 0.25, 0.26, 0.22, 0, 0, 0.4);
    for (const [key, x, z] of [
      ['legL', -1, -1],
      ['legR', 1, -1],
      ['legBL', -1, 1],
      ['legBR', 1, 1],
    ])
      this[key] = box(this.group, dark, 0.115, 0.34, 0.14, x * 0.16, 0.17, z * 0.27);
    this.stateTimer = 2;
  }
  restoreOriginalColors() {
    this.coat.forEach((m, i) => m.color.setHex([0xe57728, 0xffedc4, 0x32293a][i]));
  }
  update(dt, pos) {
    this.phase += dt;
    this.stateTimer -= dt;
    const distance = this.position.distanceTo(pos);
    if (distance < 3) {
      this.yaw = Math.atan2(pos.x - this.position.x, pos.z - this.position.z);
      this.state = 'flee';
      this.stateTimer = 0.55;
    } else if (this.stateTimer <= 0) {
      this.state = this.state === 'idle' ? 'wander' : 'idle';
      this.stateTimer = 1 + Math.random() * 2;
      this.yaw += Math.random() * 3 - 1.5;
    }
    const speed = this.state === 'idle' ? 0 : this.state === 'flee' ? 4.1 : 1.65;
    this.velocity.x = -Math.sin(this.yaw) * speed;
    this.velocity.z = -Math.cos(this.yaw) * speed;
    this.updatePhysics(dt);
    this.updateAnimation(dt, speed);
    this.head.rotation.x = speed ? 0.03 : Math.sin(this.phase * 2) * 0.19;
    this.tail.rotation.x = -0.43 + Math.cos(this.phase * 5) * 0.13;
    this.tail.rotation.y = Math.sin(this.phase * 4) * 0.34;
  }
}
