import { parts } from '../world/BlockShapes.js';
import * as THREE from 'three';
import { BLOCKS, getBlockDef } from '../world/Blocks.js';
import { textureAtlas } from '../world/TextureAtlas.js';

export class Raycaster {
  constructor(scene, chunkManager) {
    this.scene = scene;
    this.chunkManager = chunkManager;
    this.maxDistance = 5.5;

    // Selection Wireframe Outline
    const wireGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002));
    const wireMat = new THREE.LineBasicMaterial({
      color: 0xfff4cb,
      transparent: true,
      opacity: 0.75,
      linewidth: 1,
      depthTest: true,
    });
    this.selectionBox = new THREE.LineSegments(wireGeo, wireMat);
    this.selectionBox.visible = false;
    this.scene.add(this.selectionBox);

    // Break Stage Cracking Overlay Mesh
    const breakGeo = new THREE.BoxGeometry(1.004, 1.004, 1.004);
    this.breakMaterial = new THREE.MeshBasicMaterial({
      map: textureAtlas.texture,
      transparent: true,
      opacity: 0.8,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.breakOverlay = new THREE.Mesh(breakGeo, this.breakMaterial);
    this.breakOverlay.visible = false;
    this.scene.add(this.breakOverlay);
  }

  // Fast Voxel DDA (Digital Differential Analyzer) Raycast
  castRay(origin, direction, range = this.maxDistance) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);

    const stepX = direction.x > 0 ? 1 : direction.x < 0 ? -1 : 0;
    const stepY = direction.y > 0 ? 1 : direction.y < 0 ? -1 : 0;
    const stepZ = direction.z > 0 ? 1 : direction.z < 0 ? -1 : 0;

    const deltaX = stepX !== 0 ? Math.abs(1 / direction.x) : Infinity;
    const deltaY = stepY !== 0 ? Math.abs(1 / direction.y) : Infinity;
    const deltaZ = stepZ !== 0 ? Math.abs(1 / direction.z) : Infinity;

    let maxX = !stepX ? Infinity : stepX > 0 ? (x + 1 - origin.x) * deltaX : (origin.x - x) * deltaX;
    let maxY = !stepY ? Infinity : stepY > 0 ? (y + 1 - origin.y) * deltaY : (origin.y - y) * deltaY;
    let maxZ = !stepZ ? Infinity : stepZ > 0 ? (z + 1 - origin.z) * deltaZ : (origin.z - z) * deltaZ;

    let faceNormal = new THREE.Vector3(0, 0, 0);
    let distTraveled = 0;

    while (distTraveled < range) {
      const blockId = this.chunkManager.getBlock(x, y, z);
      if (blockId !== BLOCKS.AIR) {
        const def = getBlockDef(blockId);
        if (!def.liquid) {
          const shape = parts(blockId, this.chunkManager, x, y, z);
          let bounds = null,
            distance = distTraveled;
          if (shape) {
            const ray = new THREE.Ray(origin, direction);
            const box = new THREE.Box3();
            const point = new THREE.Vector3();
            distance = range;
            for (const part of shape) {
              const [a, b, c, d, e, f] = part;
              box.min.set(x + a, y + b, z + c);
              box.max.set(x + d, y + e, z + f);
              if (!ray.intersectBox(box, point) || origin.distanceTo(point) >= distance) continue;
              bounds = part;
              distance = origin.distanceTo(point);
              if (Math.abs(point.x - box.min.x) < 1e-6) faceNormal.set(-1, 0, 0);
              else if (Math.abs(point.x - box.max.x) < 1e-6) faceNormal.set(1, 0, 0);
              else if (Math.abs(point.y - box.min.y) < 1e-6) faceNormal.set(0, -1, 0);
              else if (Math.abs(point.y - box.max.y) < 1e-6) faceNormal.set(0, 1, 0);
              else faceNormal.set(0, 0, point.z < box.min.z + 1e-6 ? -1 : 1);
            }
          }
          if (!shape || bounds)
            return {
              bounds,
              hit: true,
              blockId,
              blockPos: new THREE.Vector3(x, y, z),
              faceNormal: faceNormal.clone(),
              placePos: new THREE.Vector3(x + faceNormal.x, y + faceNormal.y, z + faceNormal.z),
              distance,
            };
        }
      }

      if (maxX < maxY) {
        if (maxX < maxZ) {
          distTraveled = maxX;
          maxX += deltaX;
          x += stepX;
          faceNormal.set(-stepX, 0, 0);
        } else {
          distTraveled = maxZ;
          maxZ += deltaZ;
          z += stepZ;
          faceNormal.set(0, 0, -stepZ);
        }
      } else {
        if (maxY < maxZ) {
          distTraveled = maxY;
          maxY += deltaY;
          y += stepY;
          faceNormal.set(0, -stepY, 0);
        } else {
          distTraveled = maxZ;
          maxZ += deltaZ;
          z += stepZ;
          faceNormal.set(0, 0, -stepZ);
        }
      }
    }

    return { hit: false };
  }

  // Update target wireframe and break overlay
  updateTarget(targetHit, breakProgress = 0) {
    if (targetHit && targetHit.hit) {
      const { blockPos } = targetHit;
      const [a, b, c, d, e, f] = targetHit.bounds ?? [0, 0, 0, 1, 1, 1];
      this.selectionBox.position.set(
        blockPos.x + (a + d) / 2,
        blockPos.y + (b + e) / 2,
        blockPos.z + (c + f) / 2,
      );
      this.selectionBox.scale.set(d - a, e - b, f - c);
      this.selectionBox.visible = true;

      if (breakProgress > 0) {
        const stage = Math.min(9, Math.floor(breakProgress * 10));
        const uv = textureAtlas.getUV(`destroy_stage_${stage}`);

        // Update overlay UVs
        const geo = this.breakOverlay.geometry;
        const uvs = geo.attributes.uv;
        for (let i = 0; i < uvs.count; i += 4) {
          uvs.setXY(i, uv.u0, uv.v0);
          uvs.setXY(i + 1, uv.u1, uv.v0);
          uvs.setXY(i + 2, uv.u0, uv.v1);
          uvs.setXY(i + 3, uv.u1, uv.v1);
        }
        uvs.needsUpdate = true;

        this.breakOverlay.position.copy(this.selectionBox.position);
        this.breakOverlay.scale.copy(this.selectionBox.scale);
        this.breakOverlay.visible = true;
      } else {
        this.breakOverlay.visible = false;
      }
    } else {
      this.selectionBox.visible = false;
      this.breakOverlay.visible = false;
    }
  }
}
