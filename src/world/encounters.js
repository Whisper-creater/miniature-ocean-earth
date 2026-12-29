import * as THREE from "three";
import { makeShark } from "./whale-shark.js";
import { makeManta } from "./manta.js";
import { jellyfish } from "./jellyfish.js";
import { pennants } from "./pennants.js";
import { dolphins } from "./dolphins.js";

const { sin, cos } = Math;

export function encounters(scene, uniforms, camera) {
  const shadow = new THREE.Matrix4(),
    projection = new THREE.Matrix4();
  uniforms.uShadow = { value: shadow };
  const shark = makeShark(uniforms);
  const rays = [makeManta(uniforms, 0), makeManta(uniforms, 2.14)];
  const bloom = jellyfish(scene, uniforms);
  const passReef = pennants(scene, uniforms);
  const pod = dolphins(scene, uniforms);
  scene.add(shark, ...rays);
  const obstacles = [];
  const subjects = [];
  let elapsed = 0;
  let nextPod;
  const forward = new THREE.Vector3(),
    sideways = new THREE.Vector3(),
    dorsal = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const basis = new THREE.Matrix4();
  // The nose of both models is on -X. The direction of travel sets yaw and
  // pitch. Banking about that tangent never pulls the nose off its course.
  function alignWithCurrent(node, dx, dy, dz, roll) {
    forward.set(-dx, -dy, -dz).normalize();
    sideways.crossVectors(forward, up).normalize().applyAxisAngle(forward, roll);
    dorsal.crossVectors(sideways, forward);
    node.quaternion.setFromRotationMatrix(basis.makeBasis(forward, dorsal, sideways));
    node.updateMatrixWorld();
  }

  function reset() {
    elapsed = 0;
    nextPod = 20.5;
    pod.reset();
    for (const jelly of bloom.nodes) jelly.userData.pulse = 0;
  }
  reset();
  const spheres = [];
  function repel(node, x, y, z, radius) {
    const point = (spheres[obstacles.length] ??= new THREE.Vector3());
    point.set(x, y, z).applyMatrix4(node.matrixWorld);
    point.radius = radius * node.scale.x;
    obstacles.push(point);
  }

  function update(dt, school) {
    elapsed += dt;
    const t = elapsed;
    const w = school.width;
    const scale = THREE.MathUtils.clamp(w / 11, 0.435, 1.1);
    obstacles.length = subjects.length = 0;
    const biome = uniforms.uBiome.value;
    if (biome === 0 && elapsed > nextPod) {
      nextPod += 85;
      if (!school.chase.active) pod.call();
    }
    passReef(t, w, pod.update(dt, w, repel));
    // Bait affects the schooling fish only. The large visitors cruise their
    // own paths, independent of the pointer, with a slow change in depth.
    const course = 0.392 + t / 38 + 0.007 * sin(t * 0.245);
    const pass = Math.floor(course / 1.12);
    const distance = course - 1.12 * pass;
    const direction = pass % 2 ? -1 : 1;
    shark.visible = biome === 0 && distance < 1;
    if (!shark.visible) shadow.makeScale(0, 0, 0);
    if (shark.visible) {
      shark.userData.swim(t);
      const across = 1 - 2 * distance;
      const rate = -2 * (1 / 38 + 0.007 * 0.245 * cos(t * 0.245));
      const span = direction * (w * 1.41 + scale * 8.6);
      const lift = t * 0.191 + pass * 1.653;
      const bend = t * 0.221 + pass * 2.141 - 0.92;
      const sweep = 0.87 * sin(bend) - 5.6 * across * across;
      shark.scale.setScalar(scale);
      shark.position.set(span * across, 0.12 + 0.94 * sin(lift) - 0.32 * across, 2.21 + sweep);
      alignWithCurrent(
        shark,
        span * rate,
        0.94 * 0.191 * cos(lift) - 0.32 * rate,
        0.87 * 0.221 * cos(bend) - 11.2 * across * rate,
        direction * (0.16 + 0.16 * sin(t * 0.29 + pass * 0.42)),
      );
      const h = shark.position.y;
      projection.set(1, -0.42, 0, 0.42 * h, 0, 1, 0, 0, 0, 0.32, 1, -0.32 * h, 0, 0, 0, 1);
      shadow.copy(shark.matrixWorld).invert().multiply(projection);
      // Sample the same curved spine as the rendered mesh so the shoal
      // gives way to a sweeping tail, including the upper lobe.
      const spine = shark.userData.spine;
      for (let j = 3; j < 45; j += 5) repel(shark, spine[j * 4], 0, spine[j * 4 + 1], j < 28 ? 2.55 : 1.83);
      repel(shark, spine[45 * 4], 1.55, spine[45 * 4 + 1], 1.28);
      repel(shark, -1.1, -0.8, 2.1, 1.34);
      repel(shark, -1.1, -0.8, -2.1, 1.34);
      subjects.push(shark);
    }
    for (let i = 0; i < rays.length; i++) {
      const m = rays[i];
      m.visible = biome === 1;
      if (!m.visible) continue;
      // Approach in two depth layers. Bank into each turn, keeping a
      // shallower angle while the wings are presented to the viewer.
      const orbit = 0.157 * t + i * 0.39 - 1.76;
      const liftRate = i ? 0.23 : 0.34;
      const heave = liftRate * t + i * 0.49 - 0.53;
      const span = w * (i ? -0.47 : 0.432);
      const depth = i ? 4.45 : 4.89;
      m.position.set(span * sin(orbit), (i ? 2.27 : -0.98) + 1.07 * sin(heave), depth * cos(orbit) + 2.43 - 3.62 * i);
      m.scale.setScalar(scale * (i ? 0.73 : 1.06));
      const bank = (i ? 1 : -1) * (0.58 * cos(orbit) + 0.09 * sin(heave));
      alignWithCurrent(m, 0.157 * span * cos(orbit), liftRate * 1.07 * cos(heave), -0.157 * depth * sin(orbit), bank);
      for (let k = -3; k <= 3; k += 1.5) repel(m, 0, 0, k, 1.84);
      subjects.push(m);
    }
    for (let i = 0; biome === 2 && i < bloom.nodes.length; i++) {
      const j = bloom.nodes[i];
      const speed = 0.4 + 0.18 * sin(i * 71) + 0.055 * i;
      const beat = t * 2.21 + i * 1.52;
      const phase = i * 2.39996;
      const y = ((13.7 + i * 16.8 + t * speed) % 29) - 13;
      j.position.set(
        (0.83 * sin(phase + 0.058 * t) + 0.12 * sin(i + 0.38 * t)) * w,
        y - 0.086 * cos(beat),
        3.9 * cos(phase) - 0.98 * i - 1,
      );
      j.scale.setScalar((1.43 - 0.04 * i) * (1.02 + 0.26 * sin(i * 6.78)) * Math.sqrt(scale));
      j.rotation.set(0.17 + 0.24 * sin(phase + 0.29 * t), 0.23 * sin(t * 0.18 + i), -0.29 * cos(phase + 0.22 * t));
      // Match the same circular front used by the reef at every depth.
      const eye = camera.position;
      const k = eye.z / (eye.z - j.position.z);
      const screenX = eye.x + k * (j.position.x - eye.x);
      const screenY = eye.y + k * (j.position.y - eye.y);
      let light = 0;
      for (const wave of school.waves) {
        const age = school.time - wave.born;
        const range = Math.hypot(screenX - wave.x, screenY - wave.y);
        light = Math.max(light, Math.exp(-0.18 * (range - age * 8.6) ** 2));
      }
      j.userData.pulse = Math.max(light, j.userData.pulse * Math.exp(-2.6 * dt));
      j.updateMatrixWorld();
      repel(j, 0, 0, 0, 1.79);
      subjects.push(j);
    }
    bloom.sync(biome === 2);
    return obstacles;
  }

  return { update, reset, subjects, pod };
}
