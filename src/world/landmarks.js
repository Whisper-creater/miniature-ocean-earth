import * as THREE from "three";
import { createRandom } from "../random.js";
import {
  LANDMARK_SITES,
  sampleCrustRadius,
  VOLCANO_SITES,
} from "./planet-field.js";

const upAxis = new THREE.Vector3(0, 1, 0);

/**
 * Populates the miniature continents & ocean floor with monumental, recognizable landmarks:
 *  - Grand Sculpted Volcano (large highland mountain with glowing magma & billowing smoke plume)
 *  - Towering Snow-Capped Alpine Mountain Ranges
 *  - Eiffel-Style Lattice Iron Tower
 *  - Modern Coastal Glass City Skyline + Rotating-Beam Harbor Lighthouse
 *  - Ancient Golden Pyramids
 *  - Submarine Stone Arches & Reef Pillars across front and back ocean floors
 */
export function createLandmarks(parent) {
  const group = new THREE.Group();
  group.name = "earth-landmarks";
  parent.add(group);

  const random = createRandom(8848);
  const windowMaterials = [];
  let lighthouseBeam = null;

  const grandVolcano = buildGrandVolcano(group, random);
  buildAlpineMountainRanges(group, random);
  buildIronTower(group, windowMaterials);
  buildCoastalSkyline(group, random, windowMaterials);
  lighthouseBeam = buildHarborLighthouse(group);
  buildPyramids(group);
  const windmills = buildWindmills(group);
  buildSubmarineArches(group, random);
  buildSunkenShipwreck(group);

  return {
    group,

    setNightMode(isNight) {
      for (const mat of windowMaterials) {
        mat.emissiveIntensity = isNight ? 1.35 : 0.22;
      }
      if (lighthouseBeam) {
        lighthouseBeam.material.opacity = isNight ? 0.34 : 0.14;
      }
    },

    update(time) {
      grandVolcano.update(time);
      if (lighthouseBeam) {
        lighthouseBeam.rotation.y = time * 1.15;
      }
      for (let i = 0; i < windmills.length; i += 1) {
        windmills[i].rotation.z = time * (2.2 + i * 0.25);
      }
    },
  };
}

function mountAtDirection(object, dir, radialOffset = -0.1) {
  const r = sampleCrustRadius(dir.x, dir.y, dir.z);
  object.position.copy(dir).multiplyScalar(r + radialOffset);
  object.quaternion.setFromUnitVectors(upAxis, dir);
}

function buildGrandVolcano(parent, random) {
  const smokePuffs = [];
  const lavaMats = [];

  const coneGeo = new THREE.CylinderGeometry(0.32, 1.38, 1.35, 16, 4, true);
  const pos = coneGeo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const ridge = 1 + 0.11 * Math.sin(ang * 6.0 + y * 2.5) + 0.05 * Math.cos(ang * 11.0);
    pos.setXYZ(i, x * ridge, y + 0.62, z * ridge);
  }
  coneGeo.computeVertexNormals();

  const coneMat = new THREE.MeshStandardMaterial({
    color: 0x4d453f,
    roughness: 0.92,
    metalness: 0.04,
    flatShading: true,
    side: THREE.DoubleSide,
  });

  const rimRockMat = new THREE.MeshStandardMaterial({
    color: 0x62584f,
    roughness: 0.9,
    flatShading: true,
  });

  const smokeGeo = new THREE.SphereGeometry(0.20, 8, 6);
  const smokeMat = new THREE.MeshStandardMaterial({
    color: 0xedf2f7,
    emissive: new THREE.Color(0x9fb5c8),
    emissiveIntensity: 0.2,
    roughness: 1,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });

  for (const site of VOLCANO_SITES) {
    const vGroup = new THREE.Group();
    mountAtDirection(vGroup, site.dir, -0.26);
    vGroup.scale.setScalar(site.scale);

    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.renderOrder = 2;
    vGroup.add(cone);

    // Secondary flank parasitic ridge for grand mountain silhouette
    const flank = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.85, 8), rimRockMat);
    flank.position.set(0.72, 0.36, 0.35);
    vGroup.add(flank);

    // Glowing molten magma pool inside crater
    const lavaMat = new THREE.MeshBasicMaterial({ color: 0xff6218 });
    lavaMats.push(lavaMat);
    const lava = new THREE.Mesh(new THREE.CircleGeometry(0.31, 14), lavaMat);
    lava.rotation.x = -Math.PI / 2;
    lava.position.y = 1.2;
    vGroup.add(lava);

    // Subtle lava stream glowing slightly over one lip
    const stream = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.42, 0.05),
      new THREE.MeshBasicMaterial({ color: 0xff7b24 }),
    );
    stream.position.set(0.36, 1.02, 0.0);
    stream.rotation.z = -0.52;
    vGroup.add(stream);

    // 6 tall rising volcanic steam puffs
    for (let s = 0; s < 6; s += 1) {
      const puff = new THREE.Mesh(smokeGeo, smokeMat);
      puff.renderOrder = 7;
      vGroup.add(puff);
      smokePuffs.push({
        mesh: puff,
        phase: s / 6 + random() * 0.15,
        driftX: (random() - 0.5) * 0.42,
        driftZ: (random() - 0.5) * 0.42,
      });
    }

    parent.add(vGroup);
  }

  return {
    update(time) {
      const pulse = 0.86 + 0.14 * Math.sin(time * 2.8);
      for (const m of lavaMats) {
        m.color.setRGB(1.0 * pulse, 0.36 * pulse, 0.07);
      }
      for (const item of smokePuffs) {
        const t = (item.phase + time * 0.16) % 1;
        item.mesh.position.set(
          item.driftX * t + Math.sin(time * 1.3 + item.phase * 6) * 0.06,
          1.28 + t * 1.35,
          item.driftZ * t + Math.cos(time * 1.1 + item.phase * 6) * 0.06,
        );
        item.mesh.scale.setScalar(0.55 + t * 1.45);
      }
    },
  };
}

function buildAlpineMountainRanges(parent, random) {
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x7a7670,
    roughness: 0.9,
    flatShading: true,
  });
  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xf4f8fc,
    roughness: 0.65,
    flatShading: true,
  });

  for (const range of LANDMARK_SITES.alpineRanges) {
    const rGroup = new THREE.Group();
    mountAtDirection(rGroup, range.dir, -0.18);
    rGroup.scale.setScalar(range.scale);

    // 5 clustered dramatic peaks forming a continuous ridge
    const peaks = [
      { x: 0.0, z: 0.0, r: 0.95, h: 1.95 },
      { x: 0.85, z: 0.35, r: 0.72, h: 1.48 },
      { x: -0.78, z: -0.32, r: 0.76, h: 1.56 },
      { x: 0.42, z: -0.72, r: 0.62, h: 1.18 },
      { x: -0.45, z: 0.68, r: 0.58, h: 1.1 },
    ];

    for (const p of peaks) {
      const base = new THREE.Mesh(new THREE.ConeGeometry(p.r, p.h, 7), rockMat);
      base.position.set(p.x, p.h * 0.46, p.z);
      base.rotation.y = random() * Math.PI;
      rGroup.add(base);

      // Crisp white snow cap crowning the upper 38% of each mountain
      const capH = p.h * 0.38;
      const capR = p.r * 0.40;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(capR, capH, 7), snowMat);
      cap.position.set(p.x, p.h * 0.46 + p.h * 0.5 - capH * 0.46, p.z);
      cap.rotation.y = base.rotation.y;
      rGroup.add(cap);
    }

    parent.add(rGroup);
  }
}

/**
 * Sculpted Eiffel-style Lattice Iron Tower overlooking Emerald Continent's turquoise bay!
 */
function buildIronTower(parent, windowMaterials) {
  const tower = new THREE.Group();
  mountAtDirection(tower, LANDMARK_SITES.ironTower, -0.05);
  tower.scale.setScalar(1.35);

  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x8b6b52,
    roughness: 0.48,
    metalness: 0.55,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x6f5542,
    roughness: 0.55,
    metalness: 0.45,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a0,
    emissive: new THREE.Color(0xffc966),
    emissiveIntensity: 0.4,
  });
  windowMaterials.push(beaconMat);

  // 4 sweeping tapered iron legs converging upward
  const legPositions = [
    [0.24, 0.24],
    [-0.24, 0.24],
    [-0.24, -0.24],
    [0.24, -0.24],
  ];
  for (const [lx, lz] of legPositions) {
    const lowerLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.068, 0.85, 5), ironMat);
    lowerLeg.position.set(lx * 0.78, 0.38, lz * 0.78);
    lowerLeg.rotation.z = lx > 0 ? 0.26 : -0.26;
    lowerLeg.rotation.x = lz > 0 ? -0.26 : 0.26;
    tower.add(lowerLeg);

    const midLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.038, 0.75, 5), ironMat);
    midLeg.position.set(lx * 0.36, 1.05, lz * 0.36);
    midLeg.rotation.z = lx > 0 ? 0.14 : -0.14;
    midLeg.rotation.x = lz > 0 ? -0.14 : 0.14;
    tower.add(midLeg);
  }

  // First & second observation decks
  const deck1 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.075, 0.46), deckMat);
  deck1.position.y = 0.72;
  tower.add(deck1);

  const deck2 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.065, 0.26), deckMat);
  deck2.position.y = 1.38;
  tower.add(deck2);

  // Upper spire + glowing lantern crown + antenna
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.09, 0.92, 6), ironMat);
  spire.position.y = 1.84;
  tower.add(spire);

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.09, 8), beaconMat);
  crown.position.y = 2.30;
  tower.add(crown);

  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.018, 0.38, 5), ironMat);
  antenna.position.y = 2.52;
  tower.add(antenna);

  parent.add(tower);
}

/**
 * Modern Coastal Glass City Skyline (cluster of crisp sunlit skyscrapers that glow warmly at night!).
 */
function buildCoastalSkyline(parent, random, windowMaterials) {
  const city = new THREE.Group();
  mountAtDirection(city, LANDMARK_SITES.citySkyline, -0.08);
  city.scale.setScalar(1.25);

  const glassMatA = new THREE.MeshStandardMaterial({
    color: 0xd8ecf8,
    roughness: 0.22,
    metalness: 0.45,
    emissive: new THREE.Color(0xffe099),
    emissiveIntensity: 0.2,
  });
  const glassMatB = new THREE.MeshStandardMaterial({
    color: 0xa6cbe6,
    roughness: 0.28,
    metalness: 0.5,
    emissive: new THREE.Color(0xffd280),
    emissiveIntensity: 0.2,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xe8edf2,
    roughness: 0.65,
    metalness: 0.1,
    emissive: new THREE.Color(0xffe6b0),
    emissiveIntensity: 0.18,
  });
  windowMaterials.push(glassMatA, glassMatB, concreteMat);

  const buildings = [
    { x: 0.0, z: 0.0, w: 0.28, d: 0.28, h: 1.55, mat: glassMatA, spire: true },
    { x: 0.36, z: 0.14, w: 0.24, d: 0.26, h: 1.18, mat: glassMatB },
    { x: -0.34, z: 0.18, w: 0.26, d: 0.24, h: 1.05, mat: concreteMat },
    { x: 0.18, z: -0.36, w: 0.22, d: 0.26, h: 1.28, mat: glassMatA },
    { x: -0.28, z: -0.30, w: 0.25, d: 0.25, h: 0.92, mat: glassMatB },
    { x: 0.56, z: -0.22, w: 0.20, d: 0.22, h: 0.76, mat: concreteMat },
    { x: -0.56, z: -0.05, w: 0.22, d: 0.20, h: 0.82, mat: glassMatA },
    { x: 0.04, z: 0.44, w: 0.24, d: 0.20, h: 0.70, mat: concreteMat },
    { x: -0.12, z: -0.58, w: 0.18, d: 0.22, h: 0.64, mat: glassMatB },
  ];

  for (const b of buildings) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), b.mat);
    mesh.position.set(b.x, b.h * 0.5, b.z);
    mesh.rotation.y = (random() - 0.5) * 0.22;
    city.add(mesh);

    if (b.spire) {
      const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.01, 0.03, 0.45, 5),
        concreteMat,
      );
      spire.position.set(b.x, b.h + 0.22, b.z);
      city.add(spire);
    }
  }

  parent.add(city);
}

/**
 * Iconic Red-and-White Striped Harbor Lighthouse with rotating warm beam.
 */
function buildHarborLighthouse(parent) {
  const lh = new THREE.Group();
  mountAtDirection(lh, LANDMARK_SITES.lighthouse, -0.04);
  lh.scale.setScalar(1.25);

  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf7f9fc, roughness: 0.6 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xd9423a, roughness: 0.62 });

  const segs = [
    { y: 0.16, rBot: 0.16, rTop: 0.14, h: 0.32, mat: whiteMat },
    { y: 0.48, rBot: 0.14, rTop: 0.12, h: 0.32, mat: redMat },
    { y: 0.78, rBot: 0.12, rTop: 0.10, h: 0.28, mat: whiteMat },
  ];
  for (const s of segs) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(s.rTop, s.rBot, s.h, 10), s.mat);
    m.position.y = s.y;
    lh.add(m);
  }

  const lantern = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.095, 0.14, 10),
    new THREE.MeshBasicMaterial({ color: 0xfff0b0 }),
  );
  lantern.position.y = 0.98;
  lh.add(lantern);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.14, 10), redMat);
  roof.position.y = 1.12;
  lh.add(roof);

  // Rotating volumetric light beam cone
  const beamGeo = new THREE.ConeGeometry(0.42, 2.6, 12, 1, true);
  beamGeo.rotateZ(Math.PI / 2);
  beamGeo.translate(1.3, 0, 0);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff0b5,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.y = 0.98;
  lh.add(beam);

  parent.add(lh);
  return beam;
}

/**
 * Ancient Sunlit Golden Pyramids on the southern/back continent.
 */
function buildPyramids(parent) {
  const pyrGroup = new THREE.Group();
  mountAtDirection(pyrGroup, LANDMARK_SITES.pyramids, -0.08);
  pyrGroup.scale.setScalar(1.3);

  const sandStoneMat = new THREE.MeshStandardMaterial({
    color: 0xe6c785,
    roughness: 0.82,
    flatShading: true,
  });

  const defs = [
    { x: 0, z: 0, r: 0.62, h: 0.78 },
    { x: 0.82, z: 0.45, r: 0.44, h: 0.56 },
    { x: -0.62, z: 0.58, r: 0.30, h: 0.40 },
  ];
  for (const d of defs) {
    const pyr = new THREE.Mesh(new THREE.ConeGeometry(d.r, d.h, 4), sandStoneMat);
    pyr.position.set(d.x, d.h * 0.45, d.z);
    pyr.rotation.y = Math.PI * 0.25;
    pyrGroup.add(pyr);
  }

  parent.add(pyrGroup);
}

/**
 * Animated white coastal wind turbines / hill windmills adding gentle motion to green hills!
 */
function buildWindmills(parent) {
  const rotors = [];
  const sites = [
    new THREE.Vector3(0.55, 0.36, 0.75).normalize(),
    new THREE.Vector3(0.49, 0.34, 0.80).normalize(),
    new THREE.Vector3(-0.66, -0.08, 0.74).normalize(),
    new THREE.Vector3(-0.56, 0.42, -0.71).normalize(),
  ];

  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.55 });
  const bladeGeo = new THREE.BoxGeometry(0.04, 0.42, 0.015);
  bladeGeo.translate(0, 0.21, 0);

  for (const dir of sites) {
    const mill = new THREE.Group();
    mountAtDirection(mill, dir, -0.04);
    mill.scale.setScalar(1.1);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.045, 0.78, 6), whiteMat);
    mast.position.y = 0.39;
    mill.add(mast);

    const rotor = new THREE.Group();
    rotor.position.set(0, 0.76, 0.04);
    for (let b = 0; b < 3; b += 1) {
      const blade = new THREE.Mesh(bladeGeo, whiteMat);
      blade.rotation.z = (b / 3) * Math.PI * 2;
      rotor.add(blade);
    }
    mill.add(rotor);
    rotors.push(rotor);
    parent.add(mill);
  }
  return rotors;
}

/**
 * Sunken wooden galleon shipwreck resting on the clear coral seabed!
 */
function buildSunkenShipwreck(parent) {
  const dir = new THREE.Vector3(-0.08, -0.26, 0.96).normalize();
  const ship = new THREE.Group();
  mountAtDirection(ship, dir, 0.02);
  ship.scale.setScalar(1.05);

  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x6f513b,
    roughness: 0.9,
    emissive: new THREE.Color(0x1e2c32),
    emissiveIntensity: 0.2,
  });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.26, 1.25), woodMat);
  hull.position.y = 0.14;
  hull.rotation.z = 0.22; // Gently tilted on the sand
  ship.add(hull);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.85, 6), woodMat);
  mast.position.set(0.05, 0.56, 0.1);
  mast.rotation.z = 0.3;
  ship.add(mast);

  parent.add(ship);
}

/**
 * Sculpted submarine stone arches & reef pillars filling both the front AND back (-Z) ocean floors!
 */
function buildSubmarineArches(parent, random) {
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x4b8799,
    roughness: 0.82,
    flatShading: true,
    emissive: new THREE.Color(0x163d52),
    emissiveIntensity: 0.28,
  });

  const archGeo = new THREE.TorusGeometry(0.95, 0.22, 6, 12, Math.PI);

  for (const dir of LANDMARK_SITES.seabedArches) {
    const archGroup = new THREE.Group();
    mountAtDirection(archGroup, dir, -0.05);
    archGroup.rotateY(random() * Math.PI * 2);
    archGroup.scale.setScalar(0.85 + random() * 0.45);

    const arch = new THREE.Mesh(archGeo, stoneMat);
    arch.renderOrder = 1;
    archGroup.add(arch);

    // Flanking submerged stone columns
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.20, 0.85, 6), stoneMat);
    pillar.position.set(1.25, 0.4, 0.35);
    pillar.rotation.z = 0.14;
    archGroup.add(pillar);

    parent.add(archGroup);
  }
}
