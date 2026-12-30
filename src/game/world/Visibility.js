import * as THREE from 'three';

// Partition exposed faces into small spatial cells in the terrain worker.
// Keep the original per-vertex UVs, light, occlusion and triangle diagonals.
// Faces in a cell are contiguous, so visible runs can be copied in bulk.
export function partition(geometry) {
  const { position, normal } = geometry.attributes;
  const p = position.array,
    n = normal.array,
    idx = geometry.index.array;
  const { buried, grassEnd, opaqueStart } = geometry.userData;
  const runs = [];
  function bins(from, to, plants) {
    const cells = new Map();
    for (let i = from; i < to; i += 6) {
      const v = idx[i] * 3,
        b = idx[i + 2] * 3;
      // The first and third indices are opposite corners for either AO diagonal.
      const x = Math.floor((p[v] + p[b]) / 8) * 4;
      const y = Math.floor((p[v + 1] + p[b + 1]) / 8) * 4;
      const z = Math.floor((p[v + 2] + p[b + 2]) / 8) * 4;
      const key = (x & 31) * 8192 + y * 32 + (z & 31);
      let cell = cells.get(key);
      if (!cell) {
        cell = { x, y, z, faces: [[], [], [], [], [], [], []] };
        cells.set(key, cell);
      }
      // Plant quads have up-facing lighting normals but two visible sides.
      const crossed =
        plants || (n[v + 1] !== 0 && (p[v + 1] !== p[b + 1] || p[v + 1] !== p[idx[i + 1] * 3 + 1]));
      const axis = n[v] ? 0 : n[v + 1] ? 1 : 2;
      const side = crossed ? 6 : axis * 2 + Number(n[v + axis] < 0);
      cell.faces[side].push(idx[i], idx[i + 1], idx[i + 2], idx[i + 3], idx[i + 4], idx[i + 5]);
    }
    let cursor = from;
    for (const { x, y, z, faces } of cells.values()) {
      runs.push(x, y, z, cursor);
      for (const face of faces) {
        idx.set(face, cursor);
        cursor += face.length;
        runs.push(cursor);
      }
    }
  }
  bins(0, buried, false);
  bins(buried, grassEnd, true);
  bins(grassEnd, opaqueStart, false);
  bins(opaqueStart, idx.length, false);
  geometry.userData.cells = new Int32Array(runs);
}

const clip = new THREE.Matrix4();
const frustum = new THREE.Frustum();

export function cameraPlanes(camera) {
  camera.updateMatrixWorld();
  clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  return frustum.setFromProjectionMatrix(clip).planes;
}

// Positive support point of the AABB on each plane. Only reject cells that
// are entirely outside, including at chunk borders and negative coordinates.
function outside(planes, x, y, z) {
  for (let j = 0; j < 6; j++) {
    const { normal: n, constant } = planes[j];
    if (
      n.x * (n.x > 0 ? x + 4 : x) + n.y * (n.y > 0 ? y + 4 : y) + n.z * (n.z > 0 ? z + 4 : z) + constant <
      -0.01
    )
      return true;
  }
  return false;
}

// Opaque ground and buildings write depth first. Only leaves, glass,
// flowers and the underground prefix need a shader with alpha discard.
function ranges(geo, first, opaqueStart, end) {
  geo.clearGroups();
  if (end > opaqueStart) geo.addGroup(opaqueStart, end - opaqueStart, 0);
  if (opaqueStart > first) geo.addGroup(first, opaqueStart - first, 1);
  geo.setDrawRange(first, end - first);
}

export function prepareDraw(geo, start, eye, planes, shadows) {
  const { cells, opaqueStart } = geo.userData;
  if (!cells || shadows) {
    if (geo.lastStart !== start) {
      ranges(geo, start, opaqueStart, geo.index.count);
      geo.lastStart = start;
    }
    return geo;
  }

  // The sun sees a different set of faces. Keep its full index buffer
  // resident so refreshing the shadow map never re-uploads every chunk.
  const first = !geo.compact;
  if (first) {
    const compact = new THREE.BufferGeometry();
    compact.attributes = { ...geo.attributes };
    const dst = new geo.index.array.constructor(geo.index.count);
    compact.setIndex(new THREE.BufferAttribute(dst, 1).setUsage(THREE.DynamicDrawUsage));
    geo.compact = compact;
    geo.activeCells = new Uint8Array(cells.length / 11);
    geo.addEventListener('dispose', () => compact.dispose());
  }
  const compact = geo.compact;
  compact.boundingSphere = geo.boundingSphere;
  const index = compact.index;
  const active = geo.activeCells;
  let changed = first;
  for (let i = 0, j = 0; i < cells.length; i += 11, j++) {
    const x = cells[i],
      y = cells[i + 1],
      z = cells[i + 2];
    let mask = 0;
    if (cells[i + 3] >= start && !outside(planes, x, y, z)) {
      // Keep both orientations when the eye lies within the cell.
      mask =
        64 |
        (eye.x >= x ? 1 : 0) |
        (eye.x <= x + 4 ? 2 : 0) |
        (eye.y >= y ? 4 : 0) |
        (eye.y <= y + 4 ? 8 : 0) |
        (eye.z >= z ? 16 : 0) |
        (eye.z <= z + 4 ? 32 : 0);
    }
    if (mask !== active[j]) {
      active[j] = mask;
      changed = true;
    }
  }
  if (!changed) return compact;
  let count = 0,
    alpha = 0;
  const src = geo.index.array,
    dst = index.array;
  for (let j = 0; j < active.length; j++) {
    if (!active[j]) continue;
    let mask = active[j];
    for (let k = j * 11 + 3; mask; mask >>= 1, k++) {
      if (!(mask & 1)) continue;
      for (let a = cells[k], b = cells[k + 1]; a < b; a++) dst[count++] = src[a];
    }
    if (cells[j * 11 + 3] < opaqueStart) alpha = count;
  }
  ranges(compact, 0, alpha, count);
  if (count) {
    index.clearUpdateRanges();
    index.addUpdateRange(0, count);
    index.needsUpdate = true;
  }
  return compact;
}
