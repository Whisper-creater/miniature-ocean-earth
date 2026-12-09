import * as THREE from "three";
import { planetConfig } from "../config.js";
import { sampleCrustRadiusVec } from "./planet-field.js";

// The front basin, back basin and eastern strait overlap the fish spawn areas.
const ROUTES = [
  { center: [0.12, 0, 1], latitudeOffset: 0, heading: 3 * Math.PI / 4 },
  { center: [-0.08, 0.06, -0.99], latitudeOffset: -0.18, heading: Math.PI / 2 },
  { center: [0.95, 0.18, -0.24], latitudeOffset: 0, heading: Math.PI / 2 },
];
const SEGMENTS = 24;
const SURFACE_RADIUS = planetConfig.seaRadius - 0.12;
const MIN_WATER_DEPTH = 0.52;
const PICK_RADIUS = 0.34;
const MAX_BEND = 0.20;
const PARTICLES = 24;
const UP = new THREE.Vector3(0, 1, 0);

function createLane(scene, { center, latitudeOffset, heading }) {
  const normal = new THREE.Vector3(...center).normalize();
  const east = new THREE.Vector3().crossVectors(UP, normal).normalize();
  const north = new THREE.Vector3().crossVectors(normal, east);
  const forward = east.multiplyScalar(Math.cos(heading)).addScaledVector(north, Math.sin(heading));
  const side = new THREE.Vector3().crossVectors(normal, forward);
  const samples = Array.from({ length: SEGMENTS + 1 }, (_, i) => {
    const t = i / SEGMENTS;
    return {
      middle: Math.sin(Math.PI * t) ** 2,
      rest: normal.clone().addScaledVector(forward, (2 * t - 1) * 0.27)
        .addScaledVector(north, latitudeOffset + 0.05 * Math.sin(Math.PI * t)),
      direction: new THREE.Vector3(),
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
    };
  });

  // Parallel, offset ribbons use the same centerline as the fish.
  const positions = new Float32Array(samples.length * 4 * 3);
  const uv = [];
  const indices = [];
  for (let strand = 0; strand < 2; strand += 1) {
    const offset = strand * samples.length * 2;
    for (let i = 0; i <= SEGMENTS; i += 1) {
      uv.push(i / SEGMENTS + strand * 0.09, 0, i / SEGMENTS + strand * 0.09, 1);
      if (i < SEGMENTS) {
        const a = offset + i * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  const uniforms = {
    uTime: { value: 0 },
    uGuide: { value: 0 },
    uSubmerged: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uGuide;
      uniform float uSubmerged;
      varying vec2 vUv;
      void main() {
        float trail = fract(vUv.x * 4.0 - uTime);
        float tail = smoothstep(0.0, 0.36, trail) * (1.0 - smoothstep(0.36, 0.57, trail));
        float across = 1.0 - smoothstep(0.20, 0.5, abs(vUv.y - 0.5));
        float edge = smoothstep(0.0, 0.12, vUv.x) * (1.0 - smoothstep(0.9, 1.0, vUv.x));
        vec3 tint = mix(vec3(0.25, 0.75, 0.83), vec3(0.84, 0.98, 1.0), tail);
        float opacity = tail * across * edge * mix(0.72, 1.0, uGuide) * mix(1.0, 0.62, uSubmerged);
        gl_FragColor = vec4(tint, opacity);
      }
    `,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "ocean-current-ribbons";
  mesh.renderOrder = 6;
  scene.add(mesh);
  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(PARTICLES * 3), 3)
    .setUsage(THREE.DynamicDrawUsage));
  const particles = new THREE.Points(particleGeometry, new THREE.PointsMaterial({
    color: 0xbfeaf5,
    size: 0.035,
    sizeAttenuation: true,
    transparent: true,
    depthWrite: false,
  }));
  particles.name = "ocean-current-underwater";
  particles.visible = false;
  particles.frustumCulled = false;
  particles.renderOrder = 5;
  scene.add(particles);
  return {
    side, forward, samples, geometry, uniforms, particles,
    bend: new THREE.Vector3(),
    strength: 0,
  };
}

export function createOceanCurrents(scene) {
  const lanes = ROUTES.map((route) => createLane(scene, route));
  const candidate = new THREE.Vector3();
  const scratch = new THREE.Vector3();
  const across = new THREE.Vector3();
  const grabPoint = new THREE.Vector3();
  const bendTarget = new THREE.Vector3();
  let guideSource = null;
  let selected = null;

  function pathClearsShore(lane) {
    return lane.samples.every(({ rest, middle }) => {
      candidate.copy(rest).addScaledVector(lane.bend, middle).normalize();
      return planetConfig.seaRadius - sampleCrustRadiusVec(candidate) >= MIN_WATER_DEPTH;
    });
  }

  function updatePath(lane) {
    // The base routes are in water. Retreat toward that path before drawing.
    while (lane.bend.lengthSq() > 1e-8 && !pathClearsShore(lane)) {
      lane.bend.multiplyScalar(0.5);
    }
    for (const sample of lane.samples) {
      sample.direction.copy(sample.rest).addScaledVector(lane.bend, sample.middle).normalize();
      const radius = Math.max(planetConfig.seaRadius - 0.92, sampleCrustRadiusVec(sample.direction) + 0.28);
      sample.position.copy(sample.direction).multiplyScalar(radius);
    }

    const buffer = lane.geometry.getAttribute("position");
    for (let i = 0; i <= SEGMENTS; i += 1) {
      const sample = lane.samples[i];
      const before = lane.samples[Math.max(0, i - 1)].direction;
      const after = lane.samples[Math.min(SEGMENTS, i + 1)].direction;
      sample.tangent.subVectors(after, before);
      sample.tangent.addScaledVector(sample.direction, -sample.tangent.dot(sample.direction)).normalize();
      across.crossVectors(sample.direction, sample.tangent).normalize();
      for (let strand = 0; strand < 2; strand += 1) {
        const center = strand === 0 ? -0.14 : 0.14;
        const width = strand === 0 ? 0.075 : 0.048;
        const index = (strand * (SEGMENTS + 1) + i) * 2;
        for (let edge = 0; edge < 2; edge += 1) {
          scratch.copy(sample.direction).multiplyScalar(SURFACE_RADIUS)
            .addScaledVector(across, center + (edge === 0 ? -width : width))
            .setLength(SURFACE_RADIUS);
          buffer.setXYZ(index + edge, scratch.x, scratch.y, scratch.z);
        }
      }
    }
    buffer.needsUpdate = true;
    lane.geometry.computeBoundingSphere();
  }

  lanes.forEach(updatePath);

  function updateParticles(lane, submerged) {
    lane.particles.visible = submerged > 0.02;
    if (!lane.particles.visible) return;
    lane.particles.material.opacity = submerged * (0.6 + lane.strength * 0.3);
    const position = lane.particles.geometry.getAttribute("position");
    for (let i = 0; i < PARTICLES; i += 1) {
      const trail = (i / PARTICLES + lane.uniforms.uTime.value * (0.22 + (i % 3) * 0.015)) % 1;
      const along = trail * SEGMENTS;
      const segment = Math.floor(along);
      const sample = lane.samples[segment];
      scratch.copy(sample.position).lerp(lane.samples[segment + 1].position, along - segment);
      across.crossVectors(sample.direction, sample.tangent);
      scratch.addScaledVector(across, ((i * 17) % 11 - 5) * 0.025)
        .addScaledVector(sample.direction, (i % 5) * 0.025);
      position.setXYZ(i, scratch.x, scratch.y, scratch.z);
    }
    position.needsUpdate = true;
  }

  return {
    lanes,

    update(dt, source, target, cameraRadius) {
      if (guideSource !== source) {
        guideSource = source;
        selected = null;
      }
      if (target && !selected) {
        let closest = Math.cos(PICK_RADIUS);
        for (const lane of lanes) {
          for (const sample of lane.samples) {
            const alignment = sample.direction.dot(target);
            if (alignment <= closest) continue;
            closest = alignment;
            selected = lane;
          }
        }
        if (selected) grabPoint.copy(target);
      }

      for (const lane of lanes) {
        const guided = Boolean(target && lane === selected);
        const alpha = 1 - Math.exp(-(guided ? 14 : 4) * dt);
        bendTarget.set(0, 0, 0);
        if (guided) {
          scratch.subVectors(target, grabPoint);
          bendTarget.addScaledVector(lane.side, scratch.dot(lane.side) * 0.85)
            .addScaledVector(lane.forward, THREE.MathUtils.clamp(scratch.dot(lane.forward) * 0.65, -0.09, 0.09))
            .clampLength(0, MAX_BEND);
        }
        if (lane.bend.distanceToSquared(bendTarget) > 1e-8) {
          lane.bend.lerp(bendTarget, alpha);
          updatePath(lane);
        }
        lane.strength = THREE.MathUtils.lerp(lane.strength, Number(guided), alpha);
        lane.uniforms.uGuide.value = lane.strength;
        lane.uniforms.uTime.value += dt * (1.08 + lane.strength * 0.42);
        const submerged = THREE.MathUtils.smoothstep(planetConfig.seaRadius - cameraRadius, 0, 0.7);
        lane.uniforms.uSubmerged.value = submerged;
        updateParticles(lane, submerged);
      }
      return Boolean(target && selected);
    },
  };
}
