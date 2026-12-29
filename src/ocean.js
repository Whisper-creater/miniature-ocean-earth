import * as THREE from "three";
import { createSchool } from "./fish-school.js";
import { createFishMeshes } from "./fish-mesh.js";
import { createWater } from "./world/water.js";
import { encounters } from "./world/encounters.js";
import { gestures } from "./world/gestures.js";
import { hoops } from "./world/hoops.js";
import { observe } from "./expedition.js";
import { createDisplay } from "./display.js";

const halfHeight = 9;
const focal = 24;

export async function createOcean(canvas, count, quality) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera((2 * Math.atan(halfHeight / focal) * 180) / Math.PI, 1, 0.5, 95);
  camera.position.z = focal;

  const uniforms = {
    uTime: { value: 0 },
    uBiome: { value: 0 },
    uPixels: { value: 0 },
    uAspect: { value: canvas.clientWidth / canvas.clientHeight },
    uZoom: { value: 1 },
  };
  const display = createDisplay(canvas, uniforms.uPixels, quality);
  const water = createWater(scene, uniforms);
  const school = createSchool(count, uniforms.uAspect.value, focal, water.floorAt);
  const animals = encounters(scene, uniforms, camera);
  const renderFish = createFishMeshes(scene, uniforms);
  const effects = gestures(scene, uniforms, school.sketch);
  const { chase } = school;
  const raceLights = hoops(scene, uniforms, school);
  const pan = new THREE.Vector2();
  const position = new THREE.Vector2();
  let zoom = 1;
  // Compile even the visitors currently out of sight before the first
  // dive so their entrance won't stall a running animation.
  await Promise.all([water.ready, display.prepare(scene, camera)]);
  water.select(0);

  function resize() {
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    display.reset();
    camera.aspect = uniforms.uAspect.value = width / height;
    school.resize(camera.aspect);
    aim(1);
    camera.updateProjectionMatrix();
  }

  function draw() {
    display.draw(scene, camera);
  }

  function setHabitat(index) {
    water.select(index);
    school.setHabitat(index);
    animals.reset();
    effects.reset();
    aim(1);
  }

  function aim(value, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
    if (chase.active && value !== 1) return;
    const next = THREE.MathUtils.clamp(value, 1, 2.8);
    const u = x / canvas.clientWidth - 0.5,
      v = 0.5 - y / canvas.clientHeight;
    // Focus on the shelf behind the shoal when zooming into the bottom
    // third. The old focal plane would push the reef out of view.
    const shelf = THREE.MathUtils.smoothstep(-pan.y - v / zoom, 0.15, 0.45);
    const shift = (1 / zoom - 1 / next) * (1 + 0.39 * shelf);
    zoom = next;
    if (zoom === 1) pan.set(0, 0);
    else translate(u * shift, v * shift);
  }

  function translate(x, y) {
    const frame = 1 / zoom;
    const horizontal = 0.055 * frame + 0.71 * (1 - frame);
    const below = 0.111 * frame + 0.69 * (1 - frame);
    const above = 0.066 * frame + 0.5 * (1 - frame);
    pan.x = THREE.MathUtils.clamp(pan.x + x, -horizontal, horizontal);
    pan.y = THREE.MathUtils.clamp(pan.y + y, -below, above);
  }

  function interact(tool, x, y, start) {
    const p = pointer(x, y);
    if (chase.active) {
      chase.move(p.x, p.y);
      if (start) effects.emit("feed", p.x, p.y, true);
      return;
    }
    if (tool === "draw") {
      if (start) {
        school.clear();
        school.sketch.begin(p.x, p.y, camera);
      } else school.sketch.add(p.x, p.y);
    } else school.touch(tool, p.x, p.y);
    effects.emit(tool, p.x, p.y, start);
  }

  function update(dt) {
    const k = 1 - Math.exp(-12 * dt);
    position.lerp(pan, k);
    camera.position.x = 2 * position.x * halfHeight * camera.aspect;
    camera.position.y = 2 * position.y * halfHeight;
    camera.zoom = uniforms.uZoom.value = THREE.MathUtils.lerp(camera.zoom, zoom, k);
    camera.updateProjectionMatrix();
    uniforms.uTime.value += dt;
    const before = chase.stage;
    school.update(dt, animals.update(dt, school));
    water.update(school);
    if (chase.stage > before) effects.emit("pulse", chase.gate.x, chase.gate.y, true);
    raceLights();
    effects.update();
    renderFish(school, camera);
    draw();
  }

  function pointer(x, y) {
    const sx = (2 * x) / canvas.clientWidth - 1,
      sy = 1 - (2 * y) / canvas.clientHeight;
    return {
      x: camera.position.x + (sx * halfHeight * camera.aspect) / camera.zoom,
      y: camera.position.y + (sy * halfHeight) / camera.zoom,
    };
  }

  function inFrame(p, margin) {
    const h = (halfHeight * (1 - (p.z ?? 0) / focal) * margin) / camera.zoom;
    return Math.abs(p.x - camera.position.x) < camera.aspect * h && Math.abs(p.y - camera.position.y) < h;
  }

  function moments() {
    return observe(uniforms.uBiome.value, school, animals.subjects, inFrame);
  }

  resize();
  window.addEventListener("resize", resize);
  update(0);
  return {
    school,
    display,
    startChase() {
      aim(1);
      school.clear();
      effects.reset();
      chase.start(uniforms.uBiome.value);
    },
    callPod: animals.pod.call,
    dolphinsInFrame: () => animals.pod.together(inFrame),
    update,
    draw,
    photograph: () => display.photograph(scene, camera),
    moments,
    interact,
    setHabitat,
    aim,
    slide(dx, dy) {
      if (chase.active) return;
      translate(-dx / (canvas.clientWidth * zoom), dy / (canvas.clientHeight * zoom));
    },
    get shifted() {
      return pan.lengthSq() > 0;
    },
    get zoom() {
      return zoom;
    },
  };
}
