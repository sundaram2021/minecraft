import * as THREE from 'three';

// Tessellate a pixel silhouette once. Merge equal-colour rectangles on each
// flat face, but keep every change in colour and every hole along the edge.
export function extrudePixels(bytes, width, height) {
  const count = width * height;
  const paint = new Uint32Array(count),
    used = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const j = i * 4;
    if (bytes[j + 3] >= 100) paint[i] = 1 + (bytes[j] << 16) + (bytes[j + 1] << 8) + bytes[j + 2];
  }
  const positions = [],
    colors = [],
    normals = [],
    indices = [];
  const color = new THREE.Color();
  const depth = 0.875;
  function quad(rgb, x, y, z, ux, uy, uz, vx, vy, vz, axis, sign) {
    const i = positions.length / 3;
    x -= width / 2;
    y = height / 2 - y;
    positions.push(
      x,
      y,
      z,
      x + ux,
      y + uy,
      z + uz,
      x + ux + vx,
      y + uy + vy,
      z + uz + vz,
      x + vx,
      y + vy,
      z + vz,
    );
    color.setHex(rgb - 1, THREE.SRGBColorSpace);
    for (let n = 0; n < 4; n++) {
      normals.push(axis === 0 ? sign : 0, axis === 1 ? sign : 0, axis === 2 ? sign : 0);
      colors.push(color.r, color.g, color.b);
    }
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x,
        rgb = paint[i];
      if (!rgb) continue;
      if (!used[i]) {
        let w = 1,
          h = 1;
        while (x + w < width && !used[i + w] && paint[i + w] === rgb) w++;
        outer: while (y + h < height) {
          for (let k = i + h * width; k < i + h * width + w; k++)
            if (used[k] || paint[k] !== rgb) break outer;
          h++;
        }
        for (let j = 0; j < h; j++) used.fill(1, i + j * width, i + j * width + w);
        quad(rgb, x, y + h, depth, w, 0, 0, 0, h, 0, 2, 1);
        quad(rgb, x, y, -depth, w, 0, 0, 0, -h, 0, 2, -1);
      }
      // The side faces of adjoining pixels are completely internal, even
      // when the two pixels have different colours.
      if (x === 0 || !paint[i - 1]) quad(rgb, x, y, -depth, 0, -1, 0, 0, 0, 2 * depth, 0, -1);
      if (x === width - 1 || !paint[i + 1]) quad(rgb, x + 1, y + 1, -depth, 0, 1, 0, 0, 0, 2 * depth, 0, 1);
      if (y === 0 || !paint[i - width]) quad(rgb, x, y, depth, 1, 0, 0, 0, 0, -2 * depth, 1, 1);
      if (y === height - 1 || !paint[i + width]) quad(rgb, x, y + 1, -depth, 1, 0, 0, 0, 0, 2 * depth, 1, -1);
    }
  return {
    positions: new Float32Array(positions),
    colors: new Float32Array(colors),
    normals: new Int8Array(normals),
    indices: new Uint16Array(indices),
  };
}
