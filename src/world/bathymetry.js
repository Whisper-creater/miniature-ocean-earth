import * as THREE from "three";
import { createRandom } from "../random.js";

// The canyon runs away from the camera along -Z. Build more rows in the
// near field, where a pebble can occupy several pixels even at normal zoom.
const { floor, sin, cos, abs, min, max, PI } = Math;
const tau = PI * 2;
const smooth = (x) => x * x * (3 - 2 * x);
const ramp = (lo, hi, x) => smooth(min(1, max(0, (x - lo) / (hi - lo))));
const noiseTable = Float32Array.from({ length: 128 * 128 }, createRandom(23787));
function noise(x, z) {
  const row = floor(z),
    col = floor(x);
  const a = (row & 127) * 128,
    b = ((row + 1) & 127) * 128;
  const i = col & 127,
    j = (col + 1) & 127;
  const u = smooth(x - col),
    v = smooth(z - row);
  return (
    (noiseTable[a + i] * (1 - u) + noiseTable[a + j] * u) * (1 - v) +
    (noiseTable[b + i] * (1 - u) + noiseTable[b + j] * u) * v
  );
}

export function shelf(x, z) {
  const edge = abs(x) + 2.3 * sin(0.42 * z + 0.13 * x) + 4.6 * noise(0.22 * x, 0.13 * z);
  return ramp(9.7 - 0.139 * z, 22 - 0.22 * z, edge) * ramp(1.9, 6.8, -z);
}

export function height(x, z) {
  const r = shelf(x, z);
  const erosion =
    (noise(0.34 * x, 0.4 * z) - 0.5) * 2.8 +
    (noise(0.96 * x, 0.71 * z) - 0.5) * 1.36 +
    noise(2.8 * x, 2.03 * z) * 0.65;
  const spine = 4.71 + 1.95 * noise(0.18 * x, 0.11 * z) - 0.074 * z + 1.55 * sin(0.088 * x - 0.28 * z);
  const sand = 0.35 * sin(0.6 * z + 0.31 * x) + 0.21 * cos(0.63 * x - 0.17 * z) + 0.47 * noise(0.21 * x, 0.29 * z);
  return -10.98 + 0.091 * z + sand + r * (spine + erosion - 0.51);
}

const columns = 114,
  rows = 66;
function bottom() {
  const points = [],
    reef = [],
    triangles = [];
  for (let j = -6; j <= rows; j++) {
    const f = max(0, j / rows);
    const z = j < 0 ? -1.9 - j * 0.78 : -1.9 - 23 * f - 41 * f * f;
    const span = (24 - min(-1.9, z)) * 0.77 + 3.5 * (1 - f);
    for (let i = 0; i <= columns; i++) {
      const x = span * ((2 * i) / columns - 1),
        y = height(x, z) - ramp(-1.9, 2.7, z) * 2.48;
      points.push(x, y, z);
      reef.push(shelf(x, z));
      const n = (j + 6) * (columns + 1) + i;
      if (i && j > -6) triangles.push(n - columns - 2, n - columns - 1, n, n - columns - 2, n, n - 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute("shelf", new THREE.Float32BufferAttribute(reef, 1));
  geo.setIndex(triangles);
  geo.computeVertexNormals();
  return geo;
}

// Bake two light-space height maps at load time. Red is the coral shelf,
// green the low sunset over the kelp, blue the contact shadows in the sand.
// Alpha stores the vertical clearance for swimmers, without a GPU readback.
function contactMap() {
  const size = 512;
  const mask = new Uint8Array(size * size * 4);
  for (let i = 2; i < mask.length; i += 4) mask[i] = 255;
  const texture = new THREE.DataTexture(mask, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  function darken(x, z, width, depth, strength) {
    const sx = x * 8 + 256,
      sy = -z * 8,
      rx = width * 8,
      ry = depth * 8;
    const left = max(0, floor(sx - rx)),
      right = min(size, sx + rx);
    for (let j = max(0, floor(sy - ry)); j < min(size, sy + ry); j++) {
      const v = (j + 0.5 - sy) / ry;
      for (let i = left; i < right; i++) {
        const u = (i + 0.5 - sx) / rx,
          a = max(0, 1 - u * u - v * v);
        const k = 4 * (j * size + i) + 2;
        mask[k] = max(32, mask[k] * (1 - strength * smooth(a)));
      }
    }
  }
  function cast(geometry, channel) {
    const vertices = geometry.attributes.position.array,
      indices = geometry.index.array;
    const light = new Float32Array(vertices.length);
    const slope = channel === 0 ? 0.42 : channel === 1 ? -0.62 : 0;
    for (let i = 0; i < light.length; i += 3) {
      const h = vertices[i + 1];
      light[i] = (vertices[i] - h * slope) * 8 + 255.5;
      light[i + 1] = -(vertices[i + 2] + (channel === 3 ? 0 : h * 0.32)) * 8 - 0.5;
      light[i + 2] = (h + 18) * 10;
    }
    const { start, count } = geometry.drawRange;
    const end = min(start + count, indices.length);
    for (let k = start; k < end; k += 3) {
      const i = indices[k] * 3,
        j = indices[k + 1] * 3,
        l = indices[k + 2] * 3;
      const ax = light[i],
        az = light[i + 1],
        ay = light[i + 2];
      const bx = light[j],
        bz = light[j + 1],
        by = light[j + 2];
      const cx = light[l],
        cz = light[l + 1],
        cy = light[l + 2];
      const left = max(0, Math.ceil(min(ax, bx, cx))),
        right = min(size - 1, floor(max(ax, bx, cx)));
      const top = max(0, Math.ceil(min(az, bz, cz))),
        bottom = min(size - 1, floor(max(az, bz, cz)));
      if (left > right || top > bottom) continue;
      const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
      if (abs(area) < 0.001) continue;
      for (let z = top; z <= bottom; z++) {
        for (let x = left; x <= right; x++) {
          const u = ((x - ax) * (cz - az) - (z - az) * (cx - ax)) / area;
          const v = ((z - az) * (bx - ax) - (x - ax) * (bz - az)) / area;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const addr = 4 * (z * size + x) + channel;
          mask[addr] = max(mask[addr], min(255, ay + (by - ay) * u + (cy - ay) * v));
        }
      }
    }
  }
  // A coarse maximum over the footprint of a swimming fish prevents a
  // narrow coral tip from slipping between consecutive steering samples.
  function navigation() {
    const peaks = new Uint8Array(128 * 128);
    const nearby = new Uint8Array(peaks.length);
    for (let z = 0; z < size; z++)
      for (let x = 0; x < size; x++) {
        const k = (z >> 2) * 128 + (x >> 2);
        peaks[k] = max(peaks[k], mask[4 * (z * size + x) + 3]);
      }
    for (let z = 1; z < 127; z++)
      for (let x = 1; x < 127; x++) {
        const k = z * 128 + x;
        for (let row = k - 128; row <= k + 128; row += 128) {
          nearby[k] = max(nearby[k], peaks[row - 1], peaks[row], peaks[row + 1]);
        }
      }
    return nearby;
  }
  function surface(x, z) {
    const i = floor(x * 8) + 256,
      j = floor(-z * 8);
    if (i < 0 || i >= size) return height(x, z);
    return mask[(j * size + i) * 4 + 3] * 0.1 - 18;
  }
  function floorSampler(rocks, reefs) {
    return (x, z, biome) => {
      // Invert the lateral offset of the kelp channel before looking up the
      // highest solid surface. Heights match the deformation in optics.js.
      const px = x;
      if (biome === 1) x -= 1.43 * sin(0.27 * z) - 0.94;
      const i = floor(x * 2) + 64,
        j = floor(-z * 2);
      if (i < 0 || i >= 128 || j < 0 || j >= 128) return -18;
      const y = (biome === 1 ? rocks : reefs)[j * 128 + i] * 0.1 - 18;
      if (biome === 1) return y + 0.84 * cos(0.29 * z + 0.21 * px);
      if (biome === 2) return y - 4.86 * (1 - ramp(4, 17, abs(x))) + 1.15 * sin(0.18 * z - 0.14 * x);
      return y;
    };
  }
  return { texture, darken, cast, navigation, floorSampler, surface };
}

// Chunky eroded outcrops, scree and pebbles in one indexed mesh. Different
// rings are slightly sheared and chipped to avoid a pile of ellipsoids.
function outcrops(random, darken) {
  const points = [],
    triangles = [],
    tones = [];
  const perches = [];
  function stone(x, z, w, h, d, near) {
    const base = height(x, z) - 0.12 * h;
    const n = near ? 12 : 7;
    const profile = near
      ? [
          [-0.98, 0.68],
          [-0.31, 1],
          [0.16, 1.07],
          [0.57, 0.93],
          [0.83, 0.68],
          [0.96, 0.35],
        ]
      : [
          [-0.9, 0.72],
          [0.15, 1],
          [0.85, 0.65],
        ];
    const start = points.length / 3;
    const tilt = (random() - 0.5) * 0.66,
      skew = (random() - 0.5) * 0.51;
    const color = 0.65 + 0.55 * random(),
      offset = random() * 4;
    for (let j = 0; j < profile.length; j++) {
      const [y, r] = profile[j];
      for (let i = 0; i < n; i++) {
        const angle = (tau * i) / n + offset + 0.113 * y;
        const edge = r * (0.76 + random() * 0.36 + 0.13 * cos(3 * angle + offset));
        const dx = cos(angle) * edge,
          dz = sin(angle) * edge;
        const py = y + tilt * dx + skew * dz + 0.25 * (random() - 0.5);
        points.push(x + (dx + skew * y * 0.52) * w, base + py * h, z + dz * d);
        tones.push(color * (0.17 + 0.83 * ramp(-0.42, 0.88, py)));
        if (j > 0) {
          const a = start + j * n + i,
            b = start + j * n + ((i + 1) % n);
          triangles.push(a - n, a, b, a - n, b, b - n);
        }
      }
    }
    const top = points.length / 3;
    const tx = x + skew * 0.52 * w,
      ty = base + h;
    points.push(tx, ty, z);
    tones.push(color);
    for (let i = 0; i < n; i++) triangles.push(top - n + i, top, top - n + ((i + 1) % n));
    darken(x - w * 0.13, z + d * 0.12, w * 1.67, d * 1.57, 0.93);
    if (near) perches.push([tx, ty, z, w]);
  }
  // The inner shelves stay lower than the swimming corridor.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 92; i++) {
      const z = -4.2 - 39 * random() ** 1.6;
      const u = 0.38 + 0.66 * random();
      const x = side * (24 - z) * 0.67 * u;
      const r = (0.17 + 1.91 * random() ** 1.7) * (0.51 + 0.83 * shelf(x, z)) * (1 - 0.018 * z);
      stone(x, z, r, r * (0.52 + 0.6 * random()), r * (0.57 + 0.64 * random()), r > 0.53 && z > -23);
    }
    for (let i = 0; i < 128; i++) {
      const z = -4.4 - 18 * random();
      const x = side * (3 + random() * (12 - 0.47 * z));
      const r = 0.04 + 0.43 * random() ** 2;
      stone(x, z, r, r * (0.39 + 0.63 * random()), r * (0.51 + random() * 0.61), false);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute("tone", new THREE.Float32BufferAttribute(tones, 1));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  return { geometry, perches };
}

export function bathymetry() {
  const contact = contactMap();
  const { geometry, perches } = outcrops(createRandom(15285), contact.darken);
  const floor = bottom();
  for (const channel of [0, 1, 3]) {
    contact.cast(floor, channel);
    contact.cast(geometry, channel);
  }
  return { floor, rock: geometry, perches, contact };
}
