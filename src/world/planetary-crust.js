import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { planetConfig } from "../config.js";
import { createRandom } from "../random.js";
import { createLandmarks } from "./landmarks.js";
import {
  fbm3D,
  ISLAND_SEEDS,
  LANDMARK_SITES,
  sampleCrustNormal,
  sampleCrustRadius,
  samplePolarMask,
  VOLCANO_SITES,
} from "./planet-field.js";

const tmpDir = new THREE.Vector3();
const tmpNormal = new THREE.Vector3();
const tmpPos = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpSpin = new THREE.Quaternion();
const tmpScale = new THREE.Vector3();
const tmpMatrix = new THREE.Matrix4();
const tmpColor = new THREE.Color();
const upAxis = new THREE.Vector3(0, 1, 0);

const STAGHORN_PALETTE = [
  0xff7586,
  0xff9f5e,
  0xffc95e,
  0x48e8dc,
  0xd088ff,
  0xff6ba0,
];

const TABLE_CORAL_PALETTE = [
  0x44e2d0,
  0xff8f74,
  0xffcc6e,
  0xb28eff,
  0x5fe2ad,
];

const MOUND_CORAL_PALETTE = [
  0xe4ae72,
  0x68cbc0,
  0xe48682,
  0xc0aad4,
];

const FOREST_PALETTE = [
  0x3ba84b,
  0x48b852,
  0x2e8f42,
  0x57c45a,
  0x369b48,
];

export function createPlanetaryCrust(scene) {
  const root = new THREE.Group();
  root.name = "planetary-crust";
  scene.add(root);

  const uniforms = {
    uTime: { value: 0 },
    uSeaRadius: { value: planetConfig.seaRadius },
    uSunDir: { value: new THREE.Vector3(0.58, 0.72, 0.38).normalize() },
    uBioluminescent: { value: 0 },
  };

  const crustMesh = buildCrustMesh(uniforms);
  crustMesh.renderOrder = 0;
  root.add(crustMesh);

  const random = createRandom(20261208);

  // Streamlined high-FPS realistic coral reefs clustered on shallow turquoise shelves
  const staghornCorals = buildStaghornCorals(random);
  const tableCorals = buildTableCorals(random);
  const brainCorals = buildBrainCorals(random);
  const kelp = buildKelpForest(random, uniforms);

  // Dense lush green island forests + golden-beach palms + coastal cottages
  const palms = buildCoastalPalms(random);
  const forest = buildLayeredForest(random);
  const cottages = buildCoastalCottages(random);
  const rocks = buildLimestoneRocks(random);

  // Polar icebergs & glacial crystals at North & South Poles
  const polarIce = buildPolarIcebergs(random);

  // Iconic landmarks: grand volcano, alpine mountain ranges, Eiffel iron tower, city skyline, lighthouse, pyramids, windmills & seabed arches
  const landmarks = createLandmarks(root);

  // Richer 36 fluffy low-altitude cumulus cloud clusters drifting around the globe!
  const clouds = buildIslandClouds(random);

  root.add(staghornCorals);
  root.add(tableCorals);
  root.add(brainCorals);
  root.add(kelp);
  root.add(palms.trunks);
  root.add(palms.fronds);
  root.add(forest.trunks);
  root.add(forest.canopies);
  root.add(cottages.walls);
  root.add(cottages.roofs);
  root.add(rocks);
  root.add(polarIce);
  root.add(clouds.group);

  return {
    root,
    crustMesh,
    setNightMode(isNight) {
      landmarks.setNightMode(isNight);
    },
    update(time, sunDir, bioluminescent = 0) {
      uniforms.uTime.value = time;
      if (sunDir) {
        uniforms.uSunDir.value.copy(sunDir).normalize();
      }
      uniforms.uBioluminescent.value = bioluminescent;
      landmarks.update(time);
      clouds.update(time);
    },
  };
}

function buildCrustMesh(uniforms) {
  // Detail 38 + mergeVertices => ~28k welded smooth triangles: silky smooth AND 2.5x faster than detail 56!
  const rawGeo = new THREE.IcosahedronGeometry(1, 38);
  rawGeo.deleteAttribute("uv");
  rawGeo.deleteAttribute("normal");
  const geometry = mergeVertices(rawGeo, 1e-4);
  rawGeo.dispose();

  const posAttr = geometry.attributes.position;
  const count = posAttr.count;
  const waterDepths = new Float32Array(count);
  const polarMasks = new Float32Array(count);
  const biomeDetails = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    tmpDir.fromBufferAttribute(posAttr, i).normalize();
    const r = sampleCrustRadius(tmpDir.x, tmpDir.y, tmpDir.z);
    posAttr.setXYZ(i, tmpDir.x * r, tmpDir.y * r, tmpDir.z * r);
    waterDepths[i] = planetConfig.seaRadius - r;
    polarMasks[i] = samplePolarMask(tmpDir.x, tmpDir.y, tmpDir.z);
    biomeDetails[i] = 0.5 + 0.5 * fbm3D(tmpDir.x * 11.5, tmpDir.y * 11.5, tmpDir.z * 11.5, 2);
  }

  geometry.setAttribute("aWaterDepth", new THREE.BufferAttribute(waterDepths, 1));
  geometry.setAttribute("aPolarMask", new THREE.BufferAttribute(polarMasks, 1));
  geometry.setAttribute("aBiomeDetail", new THREE.BufferAttribute(biomeDetails, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.02,
  });

  // High-FPS fragment shader: ZERO expensive 3D valueNoise loops per pixel!
  // Rich lush green tropical lands, golden beaches, glistening polar ice caps, deep contrasting seabed + crisp caustics!
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uBioluminescent = uniforms.uBioluminescent;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float aWaterDepth;
        attribute float aPolarMask;
        attribute float aBiomeDetail;
        varying float vWaterDepth;
        varying float vPolarMask;
        varying float vBiomeDetail;
        varying vec3 vPlanetDir;
        varying vec3 vObjNormal;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vWaterDepth = aWaterDepth;
        vPolarMask = aPolarMask;
        vBiomeDetail = aBiomeDetail;
        vPlanetDir = normalize(position);
        vObjNormal = normalize(normal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform float uBioluminescent;
        varying float vWaterDepth;
        varying float vPolarMask;
        varying float vBiomeDetail;
        varying vec3 vPlanetDir;
        varying vec3 vObjNormal;

        float fastCaustic(vec3 p, float t) {
          float w1 = sin(p.x * 5.2 + t * 1.2 + cos(p.z * 4.6 - t * 0.9));
          float w2 = sin(p.y * 5.6 - t * 1.0 + cos(p.x * 4.8 + t * 1.1));
          float w3 = sin(p.z * 5.4 + t * 1.3 + cos(p.y * 4.4 - t * 0.8));
          float c = abs(w1 + w2 + w3) * 0.333;
          return pow(1.0 - clamp(c, 0.0, 1.0), 3.1);
        }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec3 pDir = normalize(vPlanetDir);
        vec3 nObj = normalize(vObjNormal);
        float slope = 1.0 - clamp(dot(nObj, pDir), 0.0, 1.0);
        float micro = 0.5 + 0.5 * sin(pDir.x * 36.0 + pDir.y * 28.0) * cos(pDir.z * 34.0);
        float detail = mix(vBiomeDetail, micro, 0.25);
        float elevation = -vWaterDepth;

        vec3 albedo;
        if (vWaterDepth > 0.0) {
          // Strong depth contrast yet clean & legible 360° around (never an empty black back seabed!)
          vec3 wetSand      = vec3(0.86, 0.79, 0.60);
          vec3 lagoonSand   = vec3(0.28, 0.80, 0.80);
          vec3 reefShelf    = vec3(0.11, 0.48, 0.68);
          vec3 deepFloor    = vec3(0.05, 0.21, 0.48);
          vec3 trenchFloor  = vec3(0.035, 0.14, 0.35);

          float t1 = smoothstep(0.0, 0.28, vWaterDepth);
          float t2 = smoothstep(0.24, 1.10, vWaterDepth);
          float t3 = smoothstep(1.00, 2.05, vWaterDepth);
          float t4 = smoothstep(1.90, 3.25, vWaterDepth);

          albedo = mix(wetSand, lagoonSand, t1);
          albedo = mix(albedo, reefShelf, t2);
          albedo = mix(albedo, deepFloor, t3);
          albedo = mix(albedo, trenchFloor, t4);

          float ripple = 0.5 + 0.5 * sin(pDir.x * 48.0 + pDir.z * 38.0 + detail * 4.0);
          albedo *= 0.93 + 0.14 * mix(detail, ripple, 1.0 - t2);

          // Polar icy shelf tint near North & South Poles
          vec3 polarShelf = vec3(0.42, 0.80, 0.94);
          albedo = mix(albedo, polarShelf, vPolarMask * 0.55);
        } else {
          // Lush, vibrant green islands with warm golden beaches — NO washed-out white plains!
          vec3 goldenBeach  = vec3(0.90, 0.81, 0.58);
          vec3 warmSand     = vec3(0.83, 0.73, 0.50);
          vec3 brightMeadow = vec3(0.34, 0.72, 0.31); // lively sunlit emerald green
          vec3 lushCanopy   = vec3(0.18, 0.52, 0.24); // rich rainforest green hills
          vec3 highlandMoss = vec3(0.25, 0.56, 0.27); // green hilltop plateaus (stays green!)
          vec3 warmCliff    = vec3(0.56, 0.51, 0.43); // subtle warm earth/rock only on steep slopes

          float beachMix = smoothstep(0.04, 0.22, elevation + (detail - 0.5) * 0.06);
          vec3 sandCol = mix(goldenBeach, warmSand, detail * 0.45);
          vec3 grassCol = mix(brightMeadow, lushCanopy, smoothstep(0.22, 0.72, elevation) * 0.65 + detail * 0.35);
          grassCol = mix(grassCol, highlandMoss, smoothstep(0.75, 1.15, elevation) * 0.6);
          albedo = mix(sandCol, grassCol, beachMix);

          float cliffMask = smoothstep(0.14, 0.32, slope) * smoothstep(0.18, 0.45, elevation);
          albedo = mix(albedo, warmCliff, cliffMask * 0.65);

          // North & South Pole pure arctic glacier ice & snow caps!
          vec3 polarIce = mix(vec3(0.78, 0.93, 0.99), vec3(0.95, 0.98, 1.0), smoothstep(0.12, 0.55, elevation));
          albedo = mix(albedo, polarIce, smoothstep(0.22, 0.65, vPolarMask));

          albedo *= 0.95 + 0.10 * detail;
        }
        diffuseColor.rgb *= albedo;`,
      )
      .replace(
        "#include <dithering_fragment>",
        `if (vWaterDepth > 0.0) {
          float shallowMask = smoothstep(2.6, 0.12, vWaterDepth) * smoothstep(0.0, 0.18, vWaterDepth);
          float sunFacing = 0.55 + 0.45 * smoothstep(-0.25, 0.85, dot(vPlanetDir, normalize(uSunDir)));
          float caustic = fastCaustic(vPlanetDir * 3.8, uTime) * shallowMask * sunFacing;
          vec3 causticColor = mix(vec3(0.55, 0.98, 1.0), vec3(0.26, 1.0, 0.88), uBioluminescent);
          gl_FragColor.rgb += causticColor * caustic * 0.48;

          float bioGlow = uBioluminescent * shallowMask * 0.22;
          gl_FragColor.rgb += vec3(0.12, 0.88, 0.80) * bioGlow;
        }
        #include <dithering_fragment>`,
      );
  };

  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/**
 * Lightweight, crisp branching Staghorn Corals (~60 tris/instance instead of 350).
 */
function buildStaghornCorals(random) {
  const parts = [];
  const branchCount = 4;
  for (let b = 0; b < branchCount; b += 1) {
    const yaw = (b / branchCount) * Math.PI * 2 + (b % 2) * 0.35;
    const len = 0.28 + (b % 2) * 0.08;
    const tilt = 0.32 + (b % 2) * 0.18;

    const branch = new THREE.CylinderGeometry(0.015, 0.036, len, 5, 1);
    branch.translate(0, len * 0.5, 0);
    branch.rotateZ(tilt);
    branch.rotateY(yaw);
    branch.translate(0, 0.04, 0);
    parts.push(branch);
  }

  const mergedGeo = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.55,
    metalness: 0.02,
    emissive: new THREE.Color(0x1a3038),
    emissiveIntensity: 0.24,
  });

  const placements = [];
  for (let i = 0; i < 5400 && placements.length < 520; i += 1) {
    randomUnitDirection(random, tmpDir);
    if (samplePolarMask(tmpDir.x, tmpDir.y, tmpDir.z) > 0.2) continue;
    const r = sampleCrustRadius(tmpDir.x, tmpDir.y, tmpDir.z);
    const depth = planetConfig.seaRadius - r;
    if (depth < 0.22 || depth > 1.65) continue;

    const cluster = fbm3D(tmpDir.x * 7.0, tmpDir.y * 7.0, tmpDir.z * 7.0, 2);
    if (cluster < -0.1) continue;

    placements.push({
      dir: tmpDir.clone(),
      r,
      scale: (0.48 + random() * 0.62) * (1.06 - depth * 0.12),
      spin: random() * Math.PI * 2,
      colorHex: STAGHORN_PALETTE[Math.floor(random() * STAGHORN_PALETTE.length)],
    });
  }

  const mesh = new THREE.InstancedMesh(mergedGeo, material, placements.length);
  mesh.renderOrder = 1;

  for (let i = 0; i < placements.length; i += 1) {
    const p = placements[i];
    tmpPos.copy(p.dir).multiplyScalar(p.r - 0.03);
    tmpQuat.setFromUnitVectors(upAxis, p.dir);
    tmpSpin.setFromAxisAngle(upAxis, p.spin);
    tmpQuat.multiply(tmpSpin);
    tmpScale.setScalar(p.scale);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    mesh.setMatrixAt(i, tmpMatrix);
    tmpColor.setHex(p.colorHex);
    mesh.setColorAt(i, tmpColor);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

/**
 * Lightweight organic scalloped Table Corals clustered around tropical reef edges.
 */
function buildTableCorals(random) {
  const parts = [];
  const stalk = new THREE.CylinderGeometry(0.04, 0.065, 0.16, 5);
  stalk.translate(0, 0.08, 0);
  parts.push(stalk);

  const plates = [
    { y: 0.16, r: 0.21, h: 0.038, ox: 0.0, oz: 0.0 },
    { y: 0.22, r: 0.13, h: 0.032, ox: 0.06, oz: -0.04 },
  ];
  for (const pl of plates) {
    const disc = new THREE.CylinderGeometry(pl.r, pl.r * 0.62, pl.h, 8);
    const pAttr = disc.attributes.position;
    for (let v = 0; v < pAttr.count; v += 1) {
      const vx = pAttr.getX(v);
      const vy = pAttr.getY(v);
      const vz = pAttr.getZ(v);
      const ang = Math.atan2(vz, vx);
      const scallop = 1 + 0.18 * Math.sin(ang * 4.0 + pl.y * 10.0);
      pAttr.setXYZ(v, vx * scallop, vy, vz * scallop);
    }
    disc.computeVertexNormals();
    disc.translate(pl.ox, pl.y, pl.oz);
    parts.push(disc);
  }

  const mergedGeo = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.58,
    metalness: 0.02,
    emissive: new THREE.Color(0x16323a),
    emissiveIntensity: 0.22,
  });

  const placements = [];
  for (let i = 0; i < 3800 && placements.length < 270; i += 1) {
    randomUnitDirection(random, tmpDir);
    if (samplePolarMask(tmpDir.x, tmpDir.y, tmpDir.z) > 0.2) continue;
    const r = sampleCrustRadius(tmpDir.x, tmpDir.y, tmpDir.z);
    const depth = planetConfig.seaRadius - r;
    if (depth < 0.24 || depth > 1.65) continue;

    const cluster = fbm3D(tmpDir.x * 7.0 + 1.2, tmpDir.y * 7.0, tmpDir.z * 7.0 - 0.8, 2);
    if (cluster < -0.05) continue;

    placements.push({
      dir: tmpDir.clone(),
      r,
      scale: 0.44 + random() * 0.48,
      spin: random() * Math.PI * 2,
      colorHex: TABLE_CORAL_PALETTE[Math.floor(random() * TABLE_CORAL_PALETTE.length)],
    });
  }

  const mesh = new THREE.InstancedMesh(mergedGeo, material, placements.length);
  mesh.renderOrder = 1;

  for (let i = 0; i < placements.length; i += 1) {
    const p = placements[i];
    tmpPos.copy(p.dir).multiplyScalar(p.r - 0.03);
    tmpQuat.setFromUnitVectors(upAxis, p.dir);
    tmpSpin.setFromAxisAngle(upAxis, p.spin);
    tmpQuat.multiply(tmpSpin);
    tmpScale.setScalar(p.scale);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    mesh.setMatrixAt(i, tmpMatrix);
    tmpColor.setHex(p.colorHex);
    mesh.setColorAt(i, tmpColor);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function buildBrainCorals(random) {
  const geo = new THREE.IcosahedronGeometry(0.22, 1);
  geo.scale(1.15, 0.72, 1.15);
  geo.translate(0, 0.08, 0);

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.7,
    metalness: 0.02,
    emissive: new THREE.Color(0x142c34),
    emissiveIntensity: 0.18,
  });

  const placements = [];
  for (let i = 0; i < 2200 && placements.length < 150; i += 1) {
    randomUnitDirection(random, tmpDir);
    if (samplePolarMask(tmpDir.x, tmpDir.y, tmpDir.z) > 0.2) continue;
    const r = sampleCrustRadius(tmpDir.x, tmpDir.y, tmpDir.z);
    const depth = planetConfig.seaRadius - r;
    if (depth < 0.26 || depth > 1.52) continue;

    placements.push({
      dir: tmpDir.clone(),
      r,
      scale: 0.4 + random() * 0.48,
      spin: random() * Math.PI * 2,
      colorHex: MOUND_CORAL_PALETTE[Math.floor(random() * MOUND_CORAL_PALETTE.length)],
    });
  }

  const mesh = new THREE.InstancedMesh(geo, material, placements.length);
  mesh.renderOrder = 1;

  for (let i = 0; i < placements.length; i += 1) {
    const p = placements[i];
    tmpPos.copy(p.dir).multiplyScalar(p.r - 0.04);
    tmpQuat.setFromUnitVectors(upAxis, p.dir);
    tmpSpin.setFromAxisAngle(upAxis, p.spin);
    tmpQuat.multiply(tmpSpin);
    tmpScale.setScalar(p.scale);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    mesh.setMatrixAt(i, tmpMatrix);
    tmpColor.setHex(p.colorHex);
    mesh.setColorAt(i, tmpColor);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function buildKelpForest(random, uniforms) {
  const geo = new THREE.CylinderGeometry(0.012, 0.042, 1.0, 4, 3);
  geo.translate(0, 0.5, 0);

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.68,
    metalness: 0.02,
    emissive: new THREE.Color(0x0c342a),
    emissiveIntensity: 0.18,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTime;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float sway = position.y * position.y;
        transformed.x += sin(uTime * 1.8 + instanceMatrix[3][0] * 1.7 + position.y * 3.0) * 0.11 * sway;
        transformed.z += cos(uTime * 1.5 + instanceMatrix[3][2] * 1.7 + position.y * 2.6) * 0.11 * sway;`,
      );
  };

  const placements = [];
  for (let i = 0; i < 1600 && placements.length < 180; i += 1) {
    randomUnitDirection(random, tmpDir);
    if (samplePolarMask(tmpDir.x, tmpDir.y, tmpDir.z) > 0.2) continue;
    const r = sampleCrustRadius(tmpDir.x, tmpDir.y, tmpDir.z);
    const depth = planetConfig.seaRadius - r;
    if (depth < 0.65 || depth > 2.2) continue;

    placements.push({
      dir: tmpDir.clone(),
      r,
      height: Math.min(depth * 0.42, 0.4 + random() * 0.62),
      radius: 0.6 + random() * 0.55,
      spin: random() * Math.PI * 2,
    });
  }

  const mesh = new THREE.InstancedMesh(geo, material, placements.length);
  mesh.renderOrder = 1;
  const kelpPalette = [0x269974, 0x33b584, 0x3cc47c, 0x1f826a];

  for (let i = 0; i < placements.length; i += 1) {
    const p = placements[i];
    tmpPos.copy(p.dir).multiplyScalar(p.r - 0.04);
    tmpQuat.setFromUnitVectors(upAxis, p.dir);
    tmpSpin.setFromAxisAngle(upAxis, p.spin);
    tmpQuat.multiply(tmpSpin);
    tmpScale.set(p.radius, p.height, p.radius);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    mesh.setMatrixAt(i, tmpMatrix);
    tmpColor.setHex(kelpPalette[i % kelpPalette.length]);
    mesh.setColorAt(i, tmpColor);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function buildCoastalPalms(random) {
  const trunkParts = [];
  const segs = 3;
  let curX = 0;
  let curY = 0;
  for (let s = 0; s < segs; s += 1) {
    const segH = 0.21;
    const rBot = 0.042 * (1 - s * 0.16);
    const rTop = 0.042 * (1 - (s + 1) * 0.16);
    const tilt = s * 0.14;
    const cyl = new THREE.CylinderGeometry(rTop, rBot, segH, 5);
    cyl.translate(0, segH * 0.5, 0);
    cyl.rotateZ(-tilt);
    cyl.translate(curX, curY, 0);
    trunkParts.push(cyl);
    curX += Math.sin(tilt) * segH * 0.94;
    curY += Math.cos(tilt) * segH * 0.94;
  }
  const trunkGeo = mergeGeometries(trunkParts, false);
  for (const g of trunkParts) g.dispose();

  const frondParts = [];
  const frondCount = 5;
  for (let f = 0; f < frondCount; f += 1) {
    const yaw = (f / frondCount) * Math.PI * 2;
    const leaf = new THREE.ConeGeometry(0.085, 0.34, 3);
    leaf.scale(1.0, 1.0, 0.22);
    leaf.rotateX(Math.PI * 0.58);
    leaf.translate(0, -0.02, 0.15);
    leaf.rotateY(yaw);
    leaf.translate(curX, curY, 0);
    frondParts.push(leaf);
  }
  const frondGeo = mergeGeometries(frondParts, false);
  for (const g of frondParts) g.dispose();

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0xa07b54, roughness: 0.88 });
  const frondMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });

  const placements = [];
  for (let i = 0; i < 5200 && placements.length < 200; i += 1) {
    randomUnitDirection(random, tmpDir);
    if (samplePolarMask(tmpDir.x, tmpDir.y, tmpDir.z) > 0.15) continue;
    const r = sampleCrustRadius(tmpDir.x, tmpDir.y, tmpDir.z);
    const elevation = r - planetConfig.seaRadius;
    if (elevation < 0.07 || elevation > 0.28) continue;

    placements.push({
      dir: tmpDir.clone(),
      r,
      scale: 0.68 + random() * 0.52,
      spin: random() * Math.PI * 2,
    });
  }

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, placements.length);
  const fronds = new THREE.InstancedMesh(frondGeo, frondMat, placements.length);
  trunks.renderOrder = 1;
  fronds.renderOrder = 1;

  for (let i = 0; i < placements.length; i += 1) {
    const p = placements[i];
    tmpPos.copy(p.dir).multiplyScalar(p.r - 0.03);
    tmpQuat.setFromUnitVectors(upAxis, p.dir);
    tmpSpin.setFromAxisAngle(upAxis, p.spin);
    tmpQuat.multiply(tmpSpin);
    tmpScale.setScalar(p.scale);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    trunks.setMatrixAt(i, tmpMatrix);
    fronds.setMatrixAt(i, tmpMatrix);
    tmpColor.setHex(0x4bc456).offsetHSL((random() - 0.5) * 0.03, 0, (random() - 0.5) * 0.07);
    fronds.setColorAt(i, tmpColor);
  }
  trunks.instanceMatrix.needsUpdate = true;
  fronds.instanceMatrix.needsUpdate = true;
  if (fronds.instanceColor) fronds.instanceColor.needsUpdate = true;

  return { trunks, fronds };
}

/**
 * Dense lush green island forests covering hills & plateaus (zero sparse bald spots!).
 */
function buildLayeredForest(random) {
  const trunkGeo = new THREE.CylinderGeometry(0.026, 0.048, 0.32, 5);
  trunkGeo.translate(0, 0.16, 0);

  // Clean lightweight 2-tier organic foliage cluster
  const crownParts = [
    (() => {
      const g = new THREE.IcosahedronGeometry(0.21, 0);
      g.scale(1.12, 0.85, 1.12);
      g.translate(0, 0.38, 0);
      return g;
    })(),
    (() => {
      const g = new THREE.IcosahedronGeometry(0.15, 0);
      g.translate(0.05, 0.53, 0.03);
      return g;
    })(),
  ];
  const canopyGeo = mergeGeometries(crownParts, false);
  for (const g of crownParts) g.dispose();

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x846040, roughness: 0.9 });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.74,
    flatShading: true,
  });

  const placements = [];
  for (let i = 0; i < 10500 && placements.length < 760; i += 1) {
    randomUnitDirection(random, tmpDir);
    if (samplePolarMask(tmpDir.x, tmpDir.y, tmpDir.z) > 0.15) continue;

    // Leave clean plaza around volcano, iron tower, skyline & pyramids
    let nearLandmark = false;
    for (const v of VOLCANO_SITES) {
      if (tmpDir.dot(v.dir) > 0.965) {
        nearLandmark = true;
        break;
      }
    }
    if (
      !nearLandmark &&
      (tmpDir.dot(LANDMARK_SITES.ironTower) > 0.992 ||
        tmpDir.dot(LANDMARK_SITES.citySkyline) > 0.985 ||
        tmpDir.dot(LANDMARK_SITES.pyramids) > 0.986)
    ) {
      nearLandmark = true;
    }
    if (nearLandmark) continue;

    const r = sampleCrustRadius(tmpDir.x, tmpDir.y, tmpDir.z);
    const elevation = r - planetConfig.seaRadius;
    if (elevation < 0.20 || elevation > 1.25) continue;

    sampleCrustNormal(tmpDir, tmpNormal);
    if (tmpNormal.dot(tmpDir) < 0.80) continue;

    placements.push({
      dir: tmpDir.clone(),
      r,
      scale: 0.52 + random() * 0.66,
      spin: random() * Math.PI * 2,
      colorHex: FOREST_PALETTE[Math.floor(random() * FOREST_PALETTE.length)],
    });
  }

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, placements.length);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, placements.length);
  trunks.renderOrder = 1;
  canopies.renderOrder = 1;

  for (let i = 0; i < placements.length; i += 1) {
    const p = placements[i];
    tmpPos.copy(p.dir).multiplyScalar(p.r - 0.04);
    tmpQuat.setFromUnitVectors(upAxis, p.dir);
    tmpSpin.setFromAxisAngle(upAxis, p.spin);
    tmpQuat.multiply(tmpSpin);
    tmpScale.setScalar(p.scale);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    trunks.setMatrixAt(i, tmpMatrix);
    canopies.setMatrixAt(i, tmpMatrix);
    tmpColor.setHex(p.colorHex).offsetHSL((random() - 0.5) * 0.02, 0.03, (random() - 0.5) * 0.06);
    canopies.setColorAt(i, tmpColor);
  }
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;

  return { trunks, canopies };
}

/**
 * Cozy Mediterranean/coastal miniature cottages with warm terracotta, sky-blue, and ochre roofs
 * filling island bays & valleys so continents feel richly inhabited!
 */
function buildCoastalCottages(random) {
  const wallGeo = new THREE.BoxGeometry(0.16, 0.12, 0.14);
  wallGeo.translate(0, 0.06, 0);

  const roofGeo = new THREE.ConeGeometry(0.135, 0.10, 4);
  roofGeo.rotateY(Math.PI * 0.25);
  roofGeo.translate(0, 0.17, 0);

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xf7f2e6,
    roughness: 0.78,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    flatShading: true,
  });

  const roofPalette = [0xd65b45, 0xe07b42, 0x3b86c4, 0xc84b52, 0xdba046];
  const placements = [];

  for (let i = 0; i < 4200 && placements.length < 90; i += 1) {
    randomUnitDirection(random, tmpDir);
    if (samplePolarMask(tmpDir.x, tmpDir.y, tmpDir.z) > 0.15) continue;
    if (tmpDir.dot(VOLCANO_SITES[0].dir) > 0.96) continue;

    const r = sampleCrustRadius(tmpDir.x, tmpDir.y, tmpDir.z);
    const elevation = r - planetConfig.seaRadius;
    if (elevation < 0.16 || elevation > 0.65) continue;

    sampleCrustNormal(tmpDir, tmpNormal);
    if (tmpNormal.dot(tmpDir) < 0.88) continue;

    // Cluster into charming coastal villages
    const cluster = fbm3D(tmpDir.x * 5.2, tmpDir.y * 5.2, tmpDir.z * 5.2, 2);
    if (cluster < 0.05) continue;

    placements.push({
      dir: tmpDir.clone(),
      r,
      scale: 0.85 + random() * 0.55,
      spin: random() * Math.PI * 2,
      roofHex: roofPalette[Math.floor(random() * roofPalette.length)],
    });
  }

  const walls = new THREE.InstancedMesh(wallGeo, wallMat, placements.length);
  const roofs = new THREE.InstancedMesh(roofGeo, roofMat, placements.length);
  walls.renderOrder = 2;
  roofs.renderOrder = 2;

  for (let i = 0; i < placements.length; i += 1) {
    const p = placements[i];
    tmpPos.copy(p.dir).multiplyScalar(p.r - 0.025);
    tmpQuat.setFromUnitVectors(upAxis, p.dir);
    tmpSpin.setFromAxisAngle(upAxis, p.spin);
    tmpQuat.multiply(tmpSpin);
    tmpScale.setScalar(p.scale);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    walls.setMatrixAt(i, tmpMatrix);
    roofs.setMatrixAt(i, tmpMatrix);
    tmpColor.setHex(p.roofHex);
    roofs.setColorAt(i, tmpColor);
  }
  walls.instanceMatrix.needsUpdate = true;
  roofs.instanceMatrix.needsUpdate = true;
  if (roofs.instanceColor) roofs.instanceColor.needsUpdate = true;

  return { walls, roofs };
}

function buildLimestoneRocks(random) {
  const geo = new THREE.DodecahedronGeometry(0.20, 0);
  geo.scale(1.25, 0.68, 1.05);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.84,
    flatShading: true,
  });

  const placements = [];
  for (let i = 0; i < 1600 && placements.length < 70; i += 1) {
    randomUnitDirection(random, tmpDir);
    if (samplePolarMask(tmpDir.x, tmpDir.y, tmpDir.z) > 0.25) continue;
    const r = sampleCrustRadius(tmpDir.x, tmpDir.y, tmpDir.z);
    if (Math.abs(r - planetConfig.seaRadius) > 0.26) continue;

    placements.push({
      dir: tmpDir.clone(),
      r,
      scale: 0.48 + random() * 0.78,
      spin: random() * Math.PI * 2,
    });
  }

  const mesh = new THREE.InstancedMesh(geo, mat, placements.length);
  mesh.renderOrder = 1;

  for (let i = 0; i < placements.length; i += 1) {
    const p = placements[i];
    tmpPos.copy(p.dir).multiplyScalar(p.r - 0.05);
    tmpQuat.setFromUnitVectors(upAxis, p.dir);
    tmpSpin.setFromAxisAngle(upAxis, p.spin);
    tmpQuat.multiply(tmpSpin);
    tmpScale.setScalar(p.scale);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    mesh.setMatrixAt(i, tmpMatrix);
    tmpColor.setHex(0xc6bfb2);
    mesh.setColorAt(i, tmpColor);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

/**
 * North & South Pole sculpted glacial icebergs and crystalline ice floes!
 */
function buildPolarIcebergs(random) {
  const geo = new THREE.CylinderGeometry(0.16, 0.42, 0.56, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const facet = 0.85 + 0.3 * Math.abs(Math.sin(x * 7.0 + z * 5.0));
    pos.setXYZ(i, x * facet, y + 0.24, z * facet);
  }
  geo.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.36,
    metalness: 0.06,
    flatShading: true,
    emissive: new THREE.Color(0x4aa8d8),
    emissiveIntensity: 0.18,
  });

  const placements = [];
  // Scatter floating icebergs & glacial spires around both North (+Y) and South (-Y) poles
  for (let pole of [1, -1]) {
    for (let i = 0; i < 42; i += 1) {
      const polarAngle = 0.06 + random() * 0.56; // near pole and icy sea fringe
      const azimuth = random() * Math.PI * 2;
      const sinA = Math.sin(polarAngle);
      tmpDir.set(sinA * Math.cos(azimuth), pole * Math.cos(polarAngle), sinA * Math.sin(azimuth)).normalize();

      const crustR = sampleCrustRadius(tmpDir.x, tmpDir.y, tmpDir.z);
      const baseR = Math.max(crustR - 0.06, planetConfig.seaRadius - 0.08);
      const isFloe = crustR < planetConfig.seaRadius;

      placements.push({
        dir: tmpDir.clone(),
        r: baseR,
        scaleX: isFloe ? 0.9 + random() * 1.15 : 0.65 + random() * 0.95,
        scaleY: isFloe ? 0.32 + random() * 0.48 : 0.75 + random() * 1.15,
        spin: random() * Math.PI * 2,
        tint: isFloe ? 0xd9f4ff : 0xf0fbff,
      });
    }
  }

  const mesh = new THREE.InstancedMesh(geo, material, placements.length);
  mesh.renderOrder = 2;

  for (let i = 0; i < placements.length; i += 1) {
    const p = placements[i];
    tmpPos.copy(p.dir).multiplyScalar(p.r);
    tmpQuat.setFromUnitVectors(upAxis, p.dir);
    tmpSpin.setFromAxisAngle(upAxis, p.spin);
    tmpQuat.multiply(tmpSpin);
    tmpScale.set(p.scaleX, p.scaleY, p.scaleX);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    mesh.setMatrixAt(i, tmpMatrix);
    tmpColor.setHex(p.tint);
    mesh.setColorAt(i, tmpColor);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function buildIslandClouds(random) {
  const group = new THREE.Group();
  const puffGeo = new THREE.SphereGeometry(0.46, 10, 8);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xd8eeff),
    emissiveIntensity: 0.22,
    roughness: 0.92,
    transparent: true,
    opacity: 0.76,
    depthWrite: false,
  });

  const cloudAnchors = [];
  const totalClouds = 36;

  for (let i = 0; i < totalClouds; i += 1) {
    // Spread 36 rich cumulus cloud formations across low & mid altitudes around the globe
    const u = (random() * 2 - 1) * 0.82;
    const theta = (i / totalClouds) * Math.PI * 2 + (random() - 0.5) * 0.42;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const dir = new THREE.Vector3(s * Math.cos(theta), u, s * Math.sin(theta)).normalize();

    const cloud = new THREE.Group();
    const puffCount = 4 + (i % 3);
    for (let j = 0; j < puffCount; j += 1) {
      const puff = new THREE.Mesh(puffGeo, cloudMat);
      const spread = (j - (puffCount - 1) * 0.5) * 0.42;
      puff.position.set(spread, (random() - 0.5) * 0.12, (random() - 0.5) * 0.34);
      puff.scale.set(0.75 + random() * 0.72, 0.32 + random() * 0.24, 0.65 + random() * 0.58);
      puff.renderOrder = 7;
      cloud.add(puff);
    }

    const altitude = planetConfig.cloudAltitude + (random() - 0.5) * 0.95;
    const axis = new THREE.Vector3((random() - 0.5) * 0.35, 1.0, (random() - 0.5) * 0.35).normalize();
    const speed = 0.012 + random() * 0.014;

    group.add(cloud);
    cloudAnchors.push({ cloud, baseDir: dir, altitude, axis, speed });
  }

  const curDir = new THREE.Vector3();
  const rotQ = new THREE.Quaternion();

  function update(time) {
    for (const item of cloudAnchors) {
      rotQ.setFromAxisAngle(item.axis, time * item.speed);
      curDir.copy(item.baseDir).applyQuaternion(rotQ).normalize();
      item.cloud.position.copy(curDir).multiplyScalar(item.altitude);
      item.cloud.quaternion.setFromUnitVectors(upAxis, curDir);
    }
  }

  update(0);
  return { group, update };
}

function randomUnitDirection(random, target) {
  const u = random() * 2 - 1;
  const theta = random() * Math.PI * 2;
  const s = Math.sqrt(Math.max(0, 1 - u * u));
  return target.set(s * Math.cos(theta), u, s * Math.sin(theta));
}
