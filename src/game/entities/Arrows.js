import { parts } from '../world/BlockShapes.js';
import * as THREE from 'three';
import { getBlockDef } from '../world/Blocks.js';
import { sound } from '../audio/SoundSynthesizer.js';

// Moving projectiles use the live voxel grid, so placing a wall can stop a shot.
export class Arrows {
  constructor(scene, world, mobs) {
    this.scene = scene;
    this.world = world;
    this.mobs = mobs;
    this.active = [];
    this.geometry = new THREE.BoxGeometry(0.052, 0.052, 0.68);
    this.material = new THREE.MeshLambertMaterial({ color: 0xffbd65 });
  }
  fire(origin, direction, hostile = false) {
    if (this.active.length >= 48) return;
    const mesh = new THREE.Mesh(this.geometry, this.material);
    mesh.position.copy(origin);
    const velocity = direction
      .clone()
      .normalize()
      .multiplyScalar(hostile ? 16 : 25);
    this.active.push({ mesh, velocity, hostile, age: 0 });
    this.scene.add(mesh);
  }
  update(dt, player) {
    const steps = Math.max(1, Math.ceil(dt * 120));
    const step = dt / steps;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const arrow = this.active[i];
      const { mesh, velocity, hostile } = arrow;
      const p = mesh.position;
      arrow.age += dt;
      let done = arrow.age > 3;
      for (let j = 0; j < steps && !done; j++) {
        velocity.y -= step * 9.8;
        p.addScaledVector(velocity, step);
        const x = Math.floor(p.x),
          y = Math.floor(p.y),
          z = Math.floor(p.z);
        const id = this.world.getBlock(x, y, z);
        const shape = parts(id, this.world, x, y, z);
        if (
          getBlockDef(id).solid &&
          (!shape ||
            shape.some(
              ([a, b, c, d, e, f]) =>
                p.x >= x + a && p.x <= x + d && p.y >= y + b && p.y <= y + e && p.z >= z + c && p.z <= z + f,
            ))
        ) {
          sound.playDigTick('wood');
          done = true;
          break;
        }
        if (hostile) {
          const box = player.physics.getAABB();
          if (
            p.x >= box.minX &&
            p.x <= box.maxX &&
            p.y >= box.minY &&
            p.y <= box.maxY &&
            p.z >= box.minZ &&
            p.z <= box.maxZ
          ) {
            player.takeDamage(2, 'Archer');
            done = true;
          }
        } else {
          for (const mob of this.mobs.mobs) {
            const q = mob.position;
            if (
              !mob.isDead &&
              Math.abs(p.x - q.x) < 0.52 &&
              Math.abs(p.z - q.z) < 0.52 &&
              p.y >= q.y &&
              p.y < q.y + 1.6
            ) {
              mob.takeDamage(9, velocity.clone().normalize());
              done = true;
              break;
            }
          }
        }
      }
      if (done) {
        mesh.removeFromParent();
        this.active.splice(i, 1);
      } else {
        mesh.rotation.set(0, Math.atan2(velocity.x, velocity.z), 0, 'YXZ');
        mesh.rotateX(-Math.atan2(velocity.y, Math.hypot(velocity.x, velocity.z)));
      }
    }
  }
  clear() {
    for (const { mesh } of this.active) mesh.removeFromParent();
    this.active = [];
  }
  dispose() {
    this.clear();
    this.geometry.dispose();
    this.material.dispose();
  }
}
