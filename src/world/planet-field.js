import * as THREE from "three";
import { planetConfig } from "../config.js";

// Lush mid-latitude green islands + Polar caps at North (+Y) & South (-Y) poles
export const ISLAND_SEEDS = [
  {
    name: "Emerald Continent",
    dir: new THREE.Vector3(0.60, 0.24, 0.76).normalize(),
    radius: 0.74,
    height: 2.55,
    shelfRadius: 1.04,
  },
  {
    name: "Sunlit Archipelago",
    dir: new THREE.Vector3(-0.74, -0.18, 0.65).normalize(),
    radius: 0.70,
    height: 2.45,
    shelfRadius: 1.0,
  },
  {
    name: "Volcanic Highlands",
    dir: new THREE.Vector3(0.64, -0.26, -0.72).normalize(),
    radius: 0.68,
    height: 2.5,
    shelfRadius: 0.98,
  },
  {
    name: "Coral Lagoon Isle",
    dir: new THREE.Vector3(-0.58, 0.28, -0.76).normalize(),
    radius: 0.66,
    height: 2.4,
    shelfRadius: 0.96,
  },
  // Broad submerged shallow coral barrier reefs across BOTH front (+Z) and back (-Z) ocean basins!
  {
    name: "Front Barrier Reef East",
    dir: new THREE.Vector3(0.24, -0.24, 0.94).normalize(),
    radius: 0.44,
    height: 1.55,
    shelfRadius: 0.72,
    submergedOnly: true,
  },
  {
    name: "Front Barrier Reef West",
    dir: new THREE.Vector3(-0.28, 0.30, 0.91).normalize(),
    radius: 0.42,
    height: 1.5,
    shelfRadius: 0.70,
    submergedOnly: true,
  },
  {
    name: "Back Ocean Reef North",
    dir: new THREE.Vector3(0.10, 0.28, -0.95).normalize(),
    radius: 0.48,
    height: 1.65,
    shelfRadius: 0.78,
    submergedOnly: true,
  },
  {
    name: "Back Ocean Reef South",
    dir: new THREE.Vector3(-0.18, -0.34, -0.92).normalize(),
    radius: 0.46,
    height: 1.6,
    shelfRadius: 0.76,
    submergedOnly: true,
  },
];

// One monumental volcano + curated iconic landmark sites around the globe
export const VOLCANO_SITES = [
  {
    name: "Grand Caldera",
    dir: new THREE.Vector3(0.70, 0.32, 0.64).normalize(),
    scale: 2.35,
  },
];

export const LANDMARK_SITES = {
  ironTower: new THREE.Vector3(0.50, 0.16, 0.85).normalize(),
  citySkyline: new THREE.Vector3(-0.76, -0.14, 0.63).normalize(),
  lighthouse: new THREE.Vector3(-0.56, -0.34, 0.75).normalize(),
  pyramids: new THREE.Vector3(0.64, -0.26, -0.72).normalize(),
  alpineRanges: [
    { dir: new THREE.Vector3(-0.62, 0.30, -0.72).normalize(), scale: 1.25 },
    { dir: new THREE.Vector3(0.54, -0.16, -0.82).normalize(), scale: 1.1 },
    { dir: new THREE.Vector3(-0.82, -0.28, 0.50).normalize(), scale: 1.05 },
  ],
  seabedArches: [
    new THREE.Vector3(0.06, -0.08, -0.99).normalize(),
    new THREE.Vector3(-0.22, 0.14, -0.96).normalize(),
    new THREE.Vector3(0.18, -0.22, 0.96).normalize(),
    new THREE.Vector3(-0.34, 0.22, 0.91).normalize(),
  ],
};

// Curated scenic vantage points for first-person Land View & Underwater Dive View
export const SCENIC_VANTAGES = {
  // Stands slightly back on Emerald Continent's sunlit coastal hill framing Iron Tower, Grand Volcano & ocean bay together!
  landPositionDir: new THREE.Vector3(0.36, 0.20, 0.91).normalize(),
  landLookTargetDir: new THREE.Vector3(0.58, 0.25, 0.77).normalize(),
  // Hovers inside the crystal-clear front coral lagoon looking across the reef shelf toward the fish school & sunlit island!
  divePositionDir: new THREE.Vector3(0.14, -0.14, 0.98).normalize(),
  diveLookTargetDir: new THREE.Vector3(0.42, 0.14, 0.895).normalize(),
};

function hash3(ix, iy, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function noise3D(x, y, z) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);

  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;

  const u = fade(fx);
  const v = fade(fy);
  const w = fade(fz);

  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);

  const nx00 = lerp(n000, n100, u);
  const nx10 = lerp(n010, n110, u);
  const nx01 = lerp(n001, n101, u);
  const nx11 = lerp(n011, n111, u);

  const nxy0 = lerp(nx00, nx10, v);
  const nxy1 = lerp(nx01, nx11, v);

  return lerp(nxy0, nxy1, w) * 2 - 1;
}

export function fbm3D(x, y, z, octaves = 3) {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let norm = 0;

  for (let i = 0; i < octaves; i += 1) {
    value += amplitude * noise3D(x * frequency, y * frequency, z * frequency);
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.02;
  }

  return value / norm;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Polar cap mask: returns 0..1 at North Pole (+Y) and South Pole (-Y) with organic fjord edges.
 */
export function samplePolarMask(nx, ny, nz) {
  const absY = Math.abs(ny);
  if (absY < 0.72) return 0;
  const edgeNoise = fbm3D(nx * 3.4, ny * 3.4, nz * 3.4, 2) * 0.055;
  return smoothstep(0.80, 0.875, absY + edgeNoise);
}

/**
 * Exact analytic heightfield used at startup to bake the mesh & fast LUT.
 */
export function sampleCrustRadius(nx, ny, nz) {
  const warpX = fbm3D(nx * 1.5 + 2.4, ny * 1.5 - 1.1, nz * 1.5 + 0.5, 2) * 0.12;
  const warpY = fbm3D(nx * 1.5 - 1.9, ny * 1.5 + 3.2, nz * 1.5 - 1.4, 2) * 0.12;
  const warpZ = fbm3D(nx * 1.5 + 0.7, ny * 1.5 + 2.1, nz * 1.5 + 4.3, 2) * 0.12;

  const wx = nx + warpX;
  const wy = ny + warpY;
  const wz = nz + warpZ;

  // Deep ocean floor with subtle abyssal canyons
  const basinNoise = fbm3D(wx * 1.65, wy * 1.65, wz * 1.65, 3);
  const canyonWave = 1 - Math.abs(fbm3D(wx * 2.4 - 3.0, wy * 2.4 + 1.5, wz * 2.4, 2));
  const trenchFactor = smoothstep(0.62, 0.94, canyonWave);

  let radius =
    planetConfig.baseCrustRadius +
    basinNoise * 0.72 -
    trenchFactor * 0.75;

  let islandBoost = 0;
  let shelfBoost = 0;
  let isSubmergedOnly = false;

  for (let i = 0; i < ISLAND_SEEDS.length; i += 1) {
    const seed = ISLAND_SEEDS[i];
    const dot = Math.max(-1, Math.min(1, nx * seed.dir.x + ny * seed.dir.y + nz * seed.dir.z));
    const angle = Math.acos(dot);

    const coastWarp = fbm3D(nx * 2.4 + i * 5.7, ny * 2.4, nz * 2.4 - i * 3.9, 2) * 0.095;
    const warpedAngle = Math.max(0, angle + coastWarp);

    if (warpedAngle < seed.shelfRadius) {
      const shelfT = 1 - warpedAngle / seed.shelfRadius;
      const shelfLift = shelfT * shelfT * (3 - 2 * shelfT) * 1.55;
      if (shelfLift > shelfBoost) {
        shelfBoost = shelfLift;
      }
    }

    if (warpedAngle < seed.radius) {
      const coreT = 1 - warpedAngle / seed.radius;
      const coastalTerrace = smoothstep(0.0, 0.45, coreT) * 0.68;
      const rollingHill = Math.pow(coreT, 1.4) * 0.34;
      const lift = (coastalTerrace + rollingHill) * seed.height;
      if (lift > islandBoost) {
        islandBoost = lift;
        isSubmergedOnly = Boolean(seed.submergedOnly);
      }
    }
  }

  radius += shelfBoost * 0.78 + islandBoost;

  // North & South Polar Ice Caps (elevated snowy ice continents & glacial shelves)
  const polarMask = samplePolarMask(nx, ny, nz);
  if (polarMask > 0.01) {
    const iceShelfTarget =
      planetConfig.seaRadius +
      0.34 +
      polarMask * 0.42 +
      fbm3D(nx * 4.5, ny * 4.5, nz * 4.5, 2) * 0.12;
    radius = lerp(radius, Math.max(radius, iceShelfTarget), polarMask);
    isSubmergedOnly = false;
  }

  if (isSubmergedOnly) {
    radius = Math.min(radius, planetConfig.seaRadius - 0.68);
  }

  return Math.max(
    planetConfig.minSeabedRadius,
    Math.min(planetConfig.maxIslandRadius, radius),
  );
}

// --- Pre-baked Fast Equirectangular LUT (128 x 64) for 500x faster O(1) runtime queries ---
const LUT_W = 128;
const LUT_H = 64;
const CRUST_LUT = new Float32Array(LUT_W * LUT_H);

(function bakeCrustLut() {
  for (let iy = 0; iy < LUT_H; iy += 1) {
    const v = iy / (LUT_H - 1);
    const phi = v * Math.PI; // 0 = +Y North Pole, PI = -Y South Pole
    const sinPhi = Math.sin(phi);
    const ny = Math.cos(phi);

    for (let ix = 0; ix < LUT_W; ix += 1) {
      const u = ix / LUT_W;
      const theta = u * Math.PI * 2 - Math.PI; // -PI .. +PI
      const nx = sinPhi * Math.cos(theta);
      const nz = sinPhi * Math.sin(theta);
      CRUST_LUT[iy * LUT_W + ix] = sampleCrustRadius(nx, ny, nz);
    }
  }
})();

/**
 * Ultra-fast O(1) bilinear lookup into the pre-baked planetary crust heightfield.
 * Zero allocations, ~500x faster than evaluating 3D FBM noise every frame!
 */
export function sampleCrustRadiusFast(nx, ny, nz) {
  const clampedY = ny < -1 ? -1 : ny > 1 ? 1 : ny;
  const v = Math.acos(clampedY) / Math.PI; // 0..1
  let u = Math.atan2(nz, nx) / (Math.PI * 2) + 0.5; // 0..1
  if (u >= 1) u -= 1;
  if (u < 0) u += 1;

  const fx = u * LUT_W;
  const fy = v * (LUT_H - 1);

  const x0 = Math.floor(fx) % LUT_W;
  const x1 = (x0 + 1) % LUT_W;
  const y0 = Math.min(LUT_H - 1, Math.floor(fy));
  const y1 = Math.min(LUT_H - 1, y0 + 1);

  const tx = fx - Math.floor(fx);
  const ty = fy - y0;

  const row0 = y0 * LUT_W;
  const row1 = y1 * LUT_W;

  const r00 = CRUST_LUT[row0 + x0];
  const r10 = CRUST_LUT[row0 + x1];
  const r01 = CRUST_LUT[row1 + x0];
  const r11 = CRUST_LUT[row1 + x1];

  const a = r00 + (r10 - r00) * tx;
  const b = r01 + (r11 - r01) * tx;
  return a + (b - a) * ty;
}

export function sampleCrustRadiusVec(unitDir) {
  return sampleCrustRadiusFast(unitDir.x, unitDir.y, unitDir.z);
}

export function sampleWaterDepthFast(nx, ny, nz) {
  return planetConfig.seaRadius - sampleCrustRadiusFast(nx, ny, nz);
}

export function isSwimmableDirection(nx, ny, nz) {
  const depth = sampleWaterDepthFast(nx, ny, nz);
  return depth >= planetConfig.swimBottomClearance + planetConfig.swimSurfaceClearance + 0.35;
}

const gradT1 = new THREE.Vector3();
const gradT2 = new THREE.Vector3();

/**
 * Computes tangent direction pointing downhill into deeper open ocean water (zero allocations).
 * Prevents fish from EVER freezing or flickering on shorelines!
 */
export function sampleOpenWaterEscapeDir(nx, ny, nz, target) {
  const eps = 0.045;
  // Build fast local tangent basis around (nx, ny, nz)
  if (Math.abs(ny) < 0.9) {
    // cross((0,1,0), n) = (nz, 0, -nx)
    const len = Math.hypot(nz, nx) || 1;
    gradT1.set(nz / len, 0, -nx / len);
  } else {
    // cross((1,0,0), n) = (0, -nz, ny)
    const len = Math.hypot(nz, ny) || 1;
    gradT1.set(0, -nz / len, ny / len);
  }
  gradT2.set(
    ny * gradT1.z - nz * gradT1.y,
    nz * gradT1.x - nx * gradT1.z,
    nx * gradT1.y - ny * gradT1.x,
  ).normalize();

  const invL1 = 1 / Math.hypot(nx + gradT1.x * eps, ny + gradT1.y * eps, nz + gradT1.z * eps);
  const rPos1 = sampleCrustRadiusFast(
    (nx + gradT1.x * eps) * invL1,
    (ny + gradT1.y * eps) * invL1,
    (nz + gradT1.z * eps) * invL1,
  );
  const invL1n = 1 / Math.hypot(nx - gradT1.x * eps, ny - gradT1.y * eps, nz - gradT1.z * eps);
  const rNeg1 = sampleCrustRadiusFast(
    (nx - gradT1.x * eps) * invL1n,
    (ny - gradT1.y * eps) * invL1n,
    (nz - gradT1.z * eps) * invL1n,
  );

  const invL2 = 1 / Math.hypot(nx + gradT2.x * eps, ny + gradT2.y * eps, nz + gradT2.z * eps);
  const rPos2 = sampleCrustRadiusFast(
    (nx + gradT2.x * eps) * invL2,
    (ny + gradT2.y * eps) * invL2,
    (nz + gradT2.z * eps) * invL2,
  );
  const invL2n = 1 / Math.hypot(nx - gradT2.x * eps, ny - gradT2.y * eps, nz - gradT2.z * eps);
  const rNeg2 = sampleCrustRadiusFast(
    (nx - gradT2.x * eps) * invL2n,
    (ny - gradT2.y * eps) * invL2n,
    (nz - gradT2.z * eps) * invL2n,
  );

  // Move opposite the uphill crust gradient -> straight toward deeper open water!
  const d1 = rNeg1 - rPos1;
  const d2 = rNeg2 - rPos2;
  target
    .set(
      gradT1.x * d1 + gradT2.x * d2,
      gradT1.y * d1 + gradT2.y * d2,
      gradT1.z * d1 + gradT2.z * d2,
    );

  if (target.lengthSq() < 0.000001) {
    // Fallback: steer gently toward equator / +Z ocean basin
    target.set(-nx * ny, 1 - ny * ny, -nz * ny);
    if (target.lengthSq() < 0.0001) target.set(0, 0, 1);
  }
  return target.normalize();
}

export function sampleCrustNormal(unitDir, target = new THREE.Vector3()) {
  const eps = 0.018;
  const up = Math.abs(unitDir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const t1 = new THREE.Vector3().crossVectors(up, unitDir).normalize();
  const t2 = new THREE.Vector3().crossVectors(unitDir, t1).normalize();

  const p0 = unitDir.clone().multiplyScalar(sampleCrustRadiusFast(unitDir.x, unitDir.y, unitDir.z));
  const d1 = unitDir.clone().addScaledVector(t1, eps).normalize();
  const p1 = d1.multiplyScalar(sampleCrustRadiusFast(d1.x, d1.y, d1.z));
  const d2 = unitDir.clone().addScaledVector(t2, eps).normalize();
  const p2 = d2.multiplyScalar(sampleCrustRadiusFast(d2.x, d2.y, d2.z));

  const e1 = p1.sub(p0);
  const e2 = p2.sub(p0);
  target.crossVectors(e1, e2).normalize();
  if (target.dot(unitDir) < 0) {
    target.negate();
  }
  return target;
}
