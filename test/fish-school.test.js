import assert from "node:assert/strict";
import { test } from "node:test";
import { createSchool, MAX_FISH } from "../src/fish-school.js";
import { observe } from "../src/expedition.js";
import { PerspectiveCamera, Scene } from "three";
import { encounters } from "../src/world/encounters.js";
import { createFishMeshes } from "../src/fish-mesh.js";
import { makeShark } from "../src/world/whale-shark.js";

function swim(school, seconds, visitors) {
  for (let tick = 0; tick < seconds * 40; tick++) school.update(1 / 40, visitors);
}
const near = ({ pos }) => pos.x ** 2 + pos.y ** 2 < 3.5 ** 2;
const inFrame = (p) => Math.abs(p.x) < 14 && Math.abs(p.y) < 8;

test("feeding attracts a local school, then an expanding wave clears it", () => {
  const s = createSchool(650, 16 / 9, 24);
  const initial = s.fish.filter(near).length;
  s.touch("feed", 0, 0);
  swim(s, 2);
  const fed = s.fish.filter(near).length;
  assert.ok(fed > initial * 2 && fed < s.fish.length * 0.9);
  assert.ok(observe(0, s, [], inFrame)[1]);
  s.touch("pulse", 0, 0);
  swim(s, 0.55);
  assert.ok(s.fish.filter(near).length < fed * 0.3);
  swim(s, 5);
  assert.equal(s.waves.length + s.trail.length, 0);
});

test("the vortex builds tangential velocity, and a change of habitat clears it", () => {
  const s = createSchool(540, 1.4, 24);
  s.touch("vortex", 0, 0);
  assert.equal(observe(1, s, [], inFrame)[1], false);
  swim(s, 2.2);
  const orbiting = s.fish.filter(({ pos, vel }) => pos.x * vel.y - pos.y * vel.x > 5);
  assert.ok(orbiting.length > 0.66 * s.fish.length);
  assert.ok(observe(1, s, [], inFrame)[1]);
  s.setHabitat(2);
  assert.equal(s.eddy, null);
});

test("a freehand line is followed in screen space at different depths and then released", () => {
  const s = createSchool(510, 1.7, 24);
  const pen = s.sketch;
  pen.begin(-8, -4, { position: { x: 0, y: 0 }, zoom: 1 });
  pen.add(8, 4);
  pen.finish(s.width);
  swim(s, 4);
  const onLine = s.fish.filter(({ pos: p }) => Math.abs(p.y - p.x / 2) / (1 - p.z / 24) < 1.25);
  assert.ok(onLine.length > s.fish.length * 0.85);
  swim(s, 8);
  assert.equal(pen.points.length, 0);
});

test("a close pass displaces the shoal instead of dragging the camera", () => {
  const s = createSchool(350, 1.7, 24);
  const obstacle = s.fish[0].pos.clone();
  obstacle.x -= 0.04;
  obstacle.radius = 2.5;
  swim(s, 0.4, [obstacle]);
  assert.ok(s.fish[0].pos.distanceTo(obstacle) > 1);
});

test("a dense school remains finite while feeding and resizing", () => {
  const s = createSchool(300, 16 / 9, 24);
  s.setCount(MAX_FISH);
  s.resize(0.46);
  s.touch("feed", 0, 1);
  swim(s, 1.25);
  assert.equal(s.fish.length, MAX_FISH);
  let collisions = 0;
  for (let i = 0; i < s.fish.length; i++) {
    const f = s.fish[i];
    assert.ok(f.pos.length() < 25 && f.vel.length() <= 9.81);
    for (let j = 0; j < i; j++) if (f.pos.distanceToSquared(s.fish[j].pos) < 0.1 ** 2) collisions++;
  }
  assert.ok(collisions < 0.002 * MAX_FISH, `${collisions} nearly coincident pairs`);
  s.setCount(300);
  assert.equal(s.fish.length, 300);
});

test("only live interactions and subjects in the viewfinder qualify for photos", () => {
  const s = createSchool(320, 1.7, 24);
  const shark = { position: { x: 0, y: 0, z: 2 } };
  const far = { position: { x: 21, y: 0, z: 1 } };
  s.touch("pulse", 0, 0);
  assert.deepEqual(observe(0, s, [shark], inFrame), [true, false, true]);
  assert.deepEqual(observe(0, s, [far], inFrame), [false, false, false]);
  assert.equal(observe(1, s, [shark, far], inFrame)[0], false);
  assert.equal(observe(2, s, [shark, shark, far], inFrame)[0], false);
  swim(s, 1.3);
  assert.deepEqual(observe(0, s, [shark], inFrame), [true, false, false]);
});

test("chasing light counts distinct swimmers inside moving hoops, not the pointer", () => {
  const s = createSchool(300, 16 / 9, 24);
  const { chase } = s;
  chase.start(0);
  swim(s, 2.5);
  assert.equal(chase.elapsed, 0);
  const { gate } = chase;
  chase.move(gate.x, gate.y);
  swim(s, 0.2);
  assert.equal(chase.stage, 0);
  for (let n = 0; n < 220 && !chase.finished; n++) {
    if (gate.age >= 0) chase.move(gate.x, gate.y);
    swim(s, 0.1);
  }
  assert.equal(chase.stage, 5);
  assert.ok(chase.finished);
  const time = chase.elapsed;
  swim(s, 0.5);
  assert.equal(chase.elapsed, time);
  chase.cancel();
  chase.start(2);
  assert.equal(chase.stage, 0);
  assert.equal(chase.elapsed, 0);
});

test("feeding across the screen cannot steer or rescale a large visitor", () => {
  const biome = { value: 0 };
  const visitors = encounters(new Scene(), { uBiome: biome, uTime: { value: 0 } }, new PerspectiveCamera());
  const s = createSchool(300, 1.6, 24);
  function pass(feed) {
    visitors.reset();
    s.clear();
    const path = [];
    for (let i = 0; i < 44 * 20; i++) {
      if (feed) s.touch("feed", 12 * Math.sin(i), i % 2 ? -7 : 7);
      visitors.update(0.05, s);
      if (i % 4 === 0) path.push(visitors.subjects.map((animal) => animal.matrixWorld.toArray()));
    }
    return path;
  }
  for (const index of [0, 1]) {
    biome.value = index;
    const cruise = pass(false);
    assert.ok(cruise[0].length);
    assert.deepEqual(pass(true), cruise);
  }
});

test("the night bloom lights up at the projected ripple, even with an off-centre camera", () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(41, 1.6);
  camera.position.set(6, -3, 24);
  const biome = { value: 2 };
  const creatures = encounters(scene, { uBiome: biome, uTime: { value: 0 } }, camera);
  const school = createSchool(300, 1.6, 24);
  school.setHabitat(2);
  creatures.update(0, school);
  const group = scene.getObjectByName("jellyfish");
  assert.equal(group.children.length, 6);
  assert.equal(creatures.subjects.length, 15);
  const bell = creatures.subjects[12];
  const hit = bell.position.clone().sub(camera.position);
  hit.multiplyScalar(-camera.position.z / hit.z).add(camera.position);
  school.touch("pulse", hit.x, hit.y);
  creatures.update(0, school);
  assert.ok(bell.userData.pulse > 0.9999);
  for (const piece of group.children.slice(3)) {
    assert.equal(piece.geometry.attributes.pulse.getX(6), 1);
  }
  biome.value = 0;
  creatures.reset();
  creatures.update(0, school);
  assert.equal(group.visible, false);
  assert.equal(bell.userData.pulse, 0);
});

test("the whale shark's tail sweeps without stretching its spine", () => {
  const shark = makeShark({ uTime: { value: 0 } });
  const joints = shark.children[0].material.uniforms.spine.value;
  const sweep = [];
  for (let frame = 0; frame < 240; frame++) {
    shark.userData.swim(frame / 60);
    let length = 0;
    for (let i = 4; i < joints.length; i += 4) {
      length += Math.hypot(joints[i] - joints[i - 4], joints[i + 1] - joints[i - 3]);
    }
    assert.ok(Math.abs(length - 12) < 0.01);
    sweep.push(joints.at(-3));
  }
  assert.ok(Math.max(...sweep) - Math.min(...sweep) > 2);
});

test("a display frame between steering steps interpolates the swimmer and its tail together", () => {
  const s = createSchool(1, 1.6, 24);
  const camera = new PerspectiveCamera(60, 1.6);
  camera.position.z = 24;
  const scene = new Scene();
  const sync = createFishMeshes(scene, {});
  const [mesh] = scene.children;
  const [fish] = s.fish;
  s.update(1 / 40);
  const start = fish.previous.clone(),
    end = fish.pos.clone();
  const phase = (fish.previousPhase + fish.phase) / 2;
  s.update(1 / 80);
  sync(s, camera);
  const midpoint = start.clone().lerp(end, 0.5);
  const actual = start.clone().fromArray(mesh.instanceMatrix.array, 12);
  assert.ok(actual.distanceTo(midpoint) < 0.00001 && actual.distanceTo(start) > 0.001);
  assert.ok(Math.abs(mesh.geometry.getAttribute("swim").getX(0) - phase) < 0.00001);
  s.update(1 / 80);
  sync(s, camera);
  assert.ok(actual.fromArray(mesh.instanceMatrix.array, 12).distanceTo(end) < 0.00001);
});

test("zoom hides offscreen geometry without removing swimmers or changing the lead group", () => {
  const s = createSchool(300, 1.6, 24);
  const camera = new PerspectiveCamera(41, 1.6);
  camera.position.z = 24;
  const scene = new Scene();
  const sync = createFishMeshes(scene, {});
  const [mesh] = scene.children;
  s.chase.start(0);
  sync(s, camera);
  const wide = mesh.count;
  camera.zoom = 2.8;
  camera.position.x = s.fish[4].pos.x;
  camera.position.y = s.fish[4].pos.y;
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  sync(s, camera);
  assert.ok(mesh.count < wide);
  const inLens = s.fish.filter(({ pos }) => {
    const projected = pos.clone().project(camera);
    return Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1;
  });
  assert.equal(s.fish.length, 300);
  assert.ok(inLens.includes(s.fish[4]));
  const drawn = mesh.geometry.getAttribute("swim");
  const tags = new Set(Array.from({ length: mesh.count }, (_, i) => drawn.getZ(i)));
  for (const f of inLens) {
    const tag = f.seed + (s.fish.indexOf(f) < s.chase.size ? 2 : 0);
    assert.ok(tags.has(Math.fround(tag)));
  }
});

test("the wide preview shares its fins with the detailed zoom and photo model", () => {
  const scene = new Scene();
  const uniforms = { uZoom: { value: 1 }, uPixels: { value: 1118 } };
  createFishMeshes(scene, uniforms);
  const [mesh] = scene.children;
  const { geometry: g } = mesh;
  function indices(samples) {
    mesh.onBeforeRender({ getRenderTarget: () => (samples ? { samples } : null) });
    const { start, count } = g.drawRange;
    return g.index.array.slice(start, start + count);
  }
  const wide = indices(0);
  const photo = indices(4);
  assert.ok(wide.length < photo.length * 0.65);
  const fins = (indices) => indices.filter((i) => g.attributes.fin.getX(i) > 0);
  assert.ok(fins(photo).length > 0);
  assert.deepEqual(fins(wide), fins(photo));
  uniforms.uZoom.value = 2;
  assert.deepEqual(indices(0), photo);
  uniforms.uZoom.value = 1;
  assert.deepEqual(indices(0), wide);
});
