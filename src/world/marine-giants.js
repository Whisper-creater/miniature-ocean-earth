import * as THREE from "three";
import { planetConfig } from "../config.js";
import { sampleCrustRadiusFast } from "./planet-field.js";

const tmpPos = new THREE.Vector3();
const tmpNextPos = new THREE.Vector3();
const tmpDir = new THREE.Vector3();
const tmpForward = new THREE.Vector3();
const tmpRight = new THREE.Vector3();
const tmpUp = new THREE.Vector3();
const tmpBasis = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();

/**
 * Adds majestic, serene large marine life gliding gracefully along 360-degree ocean currents
 * across both front and back hemispheres:
 *  - 2 Sculpted Blue Whales with animated tail flukes
 *  - 4 Giant Manta Rays with smoothly flapping diamond wings
 */
export function createMarineGiants(scene) {
  const group = new THREE.Group();
  group.name = "marine-giants";
  scene.add(group);

  const swimmers = [];

  // Two majestic whales cruising wide open-ocean channels (front + back hemispheres)
  const whalePaths = [
    {
      // Sweeps gracefully through front ocean basin and around to the back ocean
      axis: new THREE.Vector3(0.45, 0.85, -0.26).normalize(),
      startDir: new THREE.Vector3(0.08, -0.18, 0.98).normalize(),
      speed: 0.14,
      depthOffset: 1.45,
      scale: 1.05,
    },
    {
      // Patrols the opposite/back deep ocean hemisphere so the back seabed is rich and alive!
      axis: new THREE.Vector3(-0.52, 0.78, 0.34).normalize(),
      startDir: new THREE.Vector3(-0.12, 0.14, -0.98).normalize(),
      speed: 0.12,
      depthOffset: 1.6,
      scale: 0.92,
    },
  ];

  for (let i = 0; i < whalePaths.length; i += 1) {
    const whale = buildWhaleMesh(i);
    group.add(whale.root);
    swimmers.push({
      type: "whale",
      ...whale,
      ...whalePaths[i],
      phase: i * 2.1,
    });
  }

  // Four giant manta rays gliding over front & back coral lagoons
  const mantaPaths = [
    {
      axis: new THREE.Vector3(-0.35, 0.90, 0.24).normalize(),
      startDir: new THREE.Vector3(0.22, 0.12, 0.96).normalize(),
      speed: 0.19,
      depthOffset: 1.15,
      scale: 0.95,
    },
    {
      axis: new THREE.Vector3(0.38, -0.88, 0.28).normalize(),
      startDir: new THREE.Vector3(-0.26, -0.14, 0.95).normalize(),
      speed: 0.17,
      depthOffset: 1.25,
      scale: 0.82,
    },
    {
      axis: new THREE.Vector3(0.28, 0.92, -0.26).normalize(),
      startDir: new THREE.Vector3(0.16, 0.18, -0.97).normalize(),
      speed: 0.18,
      depthOffset: 1.2,
      scale: 0.9,
    },
    {
      axis: new THREE.Vector3(-0.42, -0.85, -0.32).normalize(),
      startDir: new THREE.Vector3(-0.22, -0.22, -0.95).normalize(),
      speed: 0.16,
      depthOffset: 1.3,
      scale: 0.85,
    },
  ];

  for (let i = 0; i < mantaPaths.length; i += 1) {
    const manta = buildMantaMesh();
    group.add(manta.root);
    swimmers.push({
      type: "manta",
      ...manta,
      ...mantaPaths[i],
      phase: i * 1.6,
    });
  }

  // 3 Gentle Sea Turtles cruising shallow tropical reefs
  const turtlePaths = [
    {
      axis: new THREE.Vector3(0.22, 0.92, -0.32).normalize(),
      startDir: new THREE.Vector3(0.18, -0.05, 0.98).normalize(),
      speed: 0.11,
      depthOffset: 0.95,
      scale: 0.82,
    },
    {
      axis: new THREE.Vector3(-0.34, 0.88, 0.32).normalize(),
      startDir: new THREE.Vector3(-0.22, 0.16, 0.96).normalize(),
      speed: 0.10,
      depthOffset: 1.0,
      scale: 0.78,
    },
    {
      axis: new THREE.Vector3(0.32, -0.90, -0.28).normalize(),
      startDir: new THREE.Vector3(0.12, -0.14, -0.98).normalize(),
      speed: 0.11,
      depthOffset: 1.05,
      scale: 0.84,
    },
  ];
  for (let i = 0; i < turtlePaths.length; i += 1) {
    const turtle = buildSeaTurtleMesh();
    group.add(turtle.root);
    swimmers.push({
      type: "turtle",
      ...turtle,
      ...turtlePaths[i],
      phase: i * 1.9,
    });
  }

  // 12 Crisp White Sailboats gliding serenely on the ocean surface around coastlines & open seas!
  const sailboats = [];
  for (let i = 0; i < 12; i += 1) {
    const boat = buildSailboatMesh(i);
    group.add(boat);
    const axis = new THREE.Vector3(
      Math.cos(i * 1.7) * 0.45,
      0.78 + (i % 3) * 0.12,
      Math.sin(i * 2.1) * 0.45,
    ).normalize();
    const startDir = new THREE.Vector3(
      Math.cos(i * 0.95),
      Math.sin(i * 1.3) * 0.45,
      Math.sin(i * 0.95),
    ).normalize();
    sailboats.push({
      root: boat,
      axis,
      startDir,
      speed: 0.075 + (i % 4) * 0.016,
      phase: i * 0.85,
    });
  }

  // Luminous pulsing Jellyfish hovering in deep translucent basins
  const jellyfish = buildJellyfishBloom(group);

  const rotQ = new THREE.Quaternion();
  const rotQNext = new THREE.Quaternion();

  function sampleOrbitPos(item, angle, out) {
    rotQ.setFromAxisAngle(item.axis, angle);
    tmpDir.copy(item.startDir).applyQuaternion(rotQ).normalize();
    const crustR = sampleCrustRadiusFast(tmpDir.x, tmpDir.y, tmpDir.z);
    // Stay safely submerged inside the spherical ocean shell (gliding smoothly over reefs)
    const minR = crustR + 0.55;
    const maxR = planetConfig.seaRadius - 0.55;
    const idealR = planetConfig.seaRadius - item.depthOffset;
    const r = minR < maxR ? THREE.MathUtils.clamp(idealR, minR, maxR) : maxR;
    return out.copy(tmpDir).multiplyScalar(r);
  }

  return {
    group,

    update(time) {
      for (const s of swimmers) {
        const angle = time * s.speed + s.phase;
        sampleOrbitPos(s, angle, tmpPos);
        rotQNext.setFromAxisAngle(s.axis, angle + 0.04);
        tmpDir.copy(s.startDir).applyQuaternion(rotQNext).normalize();
        const nextR = tmpPos.length();
        tmpNextPos.copy(tmpDir).multiplyScalar(nextR);

        // Align local +Z forward along swimming tangent, local +Y along radial planetary normal
        tmpForward.subVectors(tmpNextPos, tmpPos).normalize();
        tmpUp.copy(tmpPos).normalize();
        tmpUp.addScaledVector(tmpForward, -tmpUp.dot(tmpForward)).normalize();
        tmpRight.crossVectors(tmpUp, tmpForward).normalize();
        tmpUp.crossVectors(tmpForward, tmpRight).normalize();

        tmpBasis.makeBasis(tmpRight, tmpUp, tmpForward);
        tmpQuat.setFromRotationMatrix(tmpBasis);

        s.root.position.copy(tmpPos);
        s.root.quaternion.copy(tmpQuat);
        s.root.scale.setScalar(s.scale);

        // Hide gently if passing momentarily under an island landmass so whales never clip into dry grass!
        const curDir = tmpDir.copy(tmpPos).normalize();
        const depth = planetConfig.seaRadius - sampleCrustRadiusFast(curDir.x, curDir.y, curDir.z);
        s.root.visible = depth > 0.65;

        if (s.type === "whale") {
          s.tailPivot.rotation.x = Math.sin(time * 2.4 + s.phase) * 0.24;
          s.leftFin.rotation.z = 0.18 + Math.sin(time * 1.4 + s.phase) * 0.08;
          s.rightFin.rotation.z = -0.18 - Math.sin(time * 1.4 + s.phase) * 0.08;
        } else if (s.type === "turtle") {
          const stroke = Math.sin(time * 2.8 + s.phase) * 0.42;
          s.leftFlipper.rotation.z = stroke;
          s.rightFlipper.rotation.z = -stroke;
        } else {
          const flap = Math.sin(time * 3.0 + s.phase) * 0.36;
          s.leftWing.rotation.z = flap;
          s.rightWing.rotation.z = -flap;
        }
      }

      // Update surface sailboats (only visible over open ocean, gracefully bobbing on waves!)
      for (const b of sailboats) {
        const angle = time * b.speed + b.phase;
        rotQ.setFromAxisAngle(b.axis, angle);
        tmpDir.copy(b.startDir).applyQuaternion(rotQ).normalize();
        const depth = planetConfig.seaRadius - sampleCrustRadiusFast(tmpDir.x, tmpDir.y, tmpDir.z);
        b.root.visible = depth > 0.38;
        if (!b.root.visible) continue;

        const r = planetConfig.seaRadius + 0.03 + Math.sin(time * 2.6 + b.phase) * 0.02;
        tmpPos.copy(tmpDir).multiplyScalar(r);

        rotQNext.setFromAxisAngle(b.axis, angle + 0.04);
        tmpNextPos.copy(b.startDir).applyQuaternion(rotQNext).normalize().multiplyScalar(r);

        tmpForward.subVectors(tmpNextPos, tmpPos).normalize();
        tmpUp.copy(tmpDir);
        tmpUp.addScaledVector(tmpForward, -tmpUp.dot(tmpForward)).normalize();
        tmpRight.crossVectors(tmpUp, tmpForward).normalize();
        tmpUp.crossVectors(tmpForward, tmpRight).normalize();
        tmpBasis.makeBasis(tmpRight, tmpUp, tmpForward);
        b.root.position.copy(tmpPos);
        b.root.quaternion.setFromRotationMatrix(tmpBasis);
      }

      jellyfish.update(time);
    },
  };
}

function buildWhaleMesh(variant = 0) {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: variant === 0 ? 0x265f8c : 0x2f6f99,
    roughness: 0.42,
    metalness: 0.08,
    emissive: new THREE.Color(0x0c2c44),
    emissiveIntensity: 0.22,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: 0xcbe8f5,
    roughness: 0.55,
  });

  // Sleek sculpted whale torso (oriented along +Z forward, +Y dorsal)
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), bodyMat);
  body.scale.set(0.92, 0.78, 3.15);
  body.renderOrder = 2;
  root.add(body);

  // Pale underside belly
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 8), bellyMat);
  belly.scale.set(0.84, 0.42, 2.45);
  belly.position.set(0, -0.14, 0.22);
  belly.renderOrder = 2;
  root.add(belly);

  // Small dorsal fin
  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.26, 4), bodyMat);
  dorsal.position.set(0, 0.34, -0.35);
  dorsal.rotation.x = -0.45;
  root.add(dorsal);

  // Pectoral flippers
  const finGeo = new THREE.BoxGeometry(0.85, 0.05, 0.32);
  const leftFin = new THREE.Mesh(finGeo, bodyMat);
  leftFin.position.set(0.55, -0.06, 0.32);
  leftFin.rotation.y = -0.35;
  root.add(leftFin);

  const rightFin = new THREE.Mesh(finGeo, bodyMat);
  rightFin.position.set(-0.55, -0.06, 0.32);
  rightFin.rotation.y = 0.35;
  root.add(rightFin);

  // Animated tail stalk + horizontal whale flukes
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0, -1.15);
  const stalk = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.85, 8), bodyMat);
  stalk.rotation.x = -Math.PI / 2;
  stalk.position.z = -0.35;
  tailPivot.add(stalk);

  const flukes = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.055, 0.36), bodyMat);
  flukes.position.z = -0.78;
  tailPivot.add(flukes);
  root.add(tailPivot);

  return { root, tailPivot, leftFin, rightFin };
}

function buildMantaMesh() {
  const root = new THREE.Group();
  const topMat = new THREE.MeshStandardMaterial({
    color: 0x1c476b,
    roughness: 0.45,
    metalness: 0.1,
    emissive: new THREE.Color(0x0c304a),
    emissiveIntensity: 0.26,
    side: THREE.DoubleSide,
  });

  const core = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), topMat);
  core.scale.set(1.2, 0.36, 2.2);
  core.renderOrder = 2;
  root.add(core);

  // Wing geometry built as sleek swept triangle
  const wingGeo = new THREE.ConeGeometry(0.42, 0.95, 3);
  wingGeo.scale(1.0, 1.0, 0.14);

  const leftWing = new THREE.Group();
  const lwMesh = new THREE.Mesh(wingGeo, topMat);
  lwMesh.rotation.z = -Math.PI / 2;
  lwMesh.position.set(0.46, 0, 0.02);
  leftWing.add(lwMesh);
  root.add(leftWing);

  const rightWing = new THREE.Group();
  const rwMesh = new THREE.Mesh(wingGeo, topMat);
  rwMesh.rotation.z = Math.PI / 2;
  rwMesh.position.set(-0.46, 0, 0.02);
  rightWing.add(rwMesh);
  root.add(rightWing);

  // Slender whip tail
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.032, 0.95, 5), topMat);
  tail.rotation.x = Math.PI / 2;
  tail.position.z = -0.78;
  root.add(tail);

  return { root, leftWing, rightWing };
}

function buildSeaTurtleMesh() {
  const root = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({
    color: 0x3b7a4f,
    roughness: 0.6,
    emissive: new THREE.Color(0x0f2d1c),
    emissiveIntensity: 0.2,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x6ba66d, roughness: 0.68 });

  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), shellMat);
  shell.scale.set(1.05, 0.55, 1.32);
  shell.renderOrder = 2;
  root.add(shell);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.10, 8, 6), skinMat);
  head.position.set(0, 0.02, 0.42);
  root.add(head);

  const flipGeo = new THREE.BoxGeometry(0.42, 0.04, 0.16);
  const leftFlipper = new THREE.Mesh(flipGeo, skinMat);
  leftFlipper.position.set(0.32, 0, 0.16);
  root.add(leftFlipper);

  const rightFlipper = new THREE.Mesh(flipGeo, skinMat);
  rightFlipper.position.set(-0.32, 0, 0.16);
  root.add(rightFlipper);

  return { root, leftFlipper, rightFlipper };
}

function buildSailboatMesh(index) {
  const root = new THREE.Group();
  const hullColors = [0xd94b3d, 0x2c6db5, 0xf2f6fa, 0xe89b38];
  const hullMat = new THREE.MeshStandardMaterial({
    color: hullColors[index % hullColors.length],
    roughness: 0.55,
  });
  const sailMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xdceeff),
    emissiveIntensity: 0.18,
    roughness: 0.7,
    side: THREE.DoubleSide,
  });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.42), hullMat);
  hull.position.y = 0.04;
  root.add(hull);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.48, 5), sailMat);
  mast.position.set(0, 0.28, 0.02);
  root.add(mast);

  const sailGeo = new THREE.ConeGeometry(0.16, 0.42, 3);
  sailGeo.scale(0.12, 1.0, 1.0);
  const sail = new THREE.Mesh(sailGeo, sailMat);
  sail.position.set(0.02, 0.28, -0.04);
  root.add(sail);

  root.renderOrder = 6;
  return root;
}

function buildJellyfishBloom(parent) {
  const items = [];
  const sites = [
    new THREE.Vector3(-0.08, 0.06, 0.99).normalize(),
    new THREE.Vector3(0.02, -0.32, 0.95).normalize(),
    new THREE.Vector3(0.08, -0.14, -0.98).normalize(),
    new THREE.Vector3(-0.18, 0.22, -0.96).normalize(),
    new THREE.Vector3(0.24, 0.26, -0.93).normalize(),
    new THREE.Vector3(-0.28, -0.18, 0.94).normalize(),
  ];

  const bellGeo = new THREE.SphereGeometry(0.18, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6);
  const bellMat = new THREE.MeshBasicMaterial({
    color: 0x9cf4ff,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const tentacleGeo = new THREE.CylinderGeometry(0.015, 0.06, 0.36, 5, 1, true);
  tentacleGeo.translate(0, -0.18, 0);

  const upAxis = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < sites.length; i += 1) {
    const dir = sites[i];
    const crustR = sampleCrustRadiusFast(dir.x, dir.y, dir.z);
    const baseR = THREE.MathUtils.lerp(crustR + 0.85, planetConfig.seaRadius - 0.85, 0.52);

    const jf = new THREE.Group();
    const bell = new THREE.Mesh(bellGeo, bellMat);
    const tentacle = new THREE.Mesh(tentacleGeo, bellMat);
    jf.add(bell, tentacle);
    jf.quaternion.setFromUnitVectors(upAxis, dir);
    jf.renderOrder = 4;
    parent.add(jf);

    items.push({ mesh: jf, dir, baseR, phase: i * 1.15 });
  }

  return {
    update(time) {
      for (const item of items) {
        const pulse = Math.sin(time * 2.2 + item.phase);
        const r = item.baseR + pulse * 0.22;
        item.mesh.position.copy(item.dir).multiplyScalar(r);
        item.mesh.scale.set(1 + pulse * 0.14, 1 - pulse * 0.1, 1 + pulse * 0.14);
      }
    },
  };
}
