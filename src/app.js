import * as THREE from "three";
import { lightingPresets, planetConfig } from "./config.js";
import { createFishMeshes } from "./fish-mesh.js";
import { createFishSchool } from "./fish-school.js";
import { createView } from "./view.js";
import { createMarineGiants } from "./world/marine-giants.js";
import { createOceanAndAtmosphere } from "./world/ocean-atmosphere.js";
import { createOceanCurrents } from "./world/ocean-currents.js";
import { sampleCrustRadiusVec } from "./world/planet-field.js";
import { createPlanetaryCrust } from "./world/planetary-crust.js";
import "./styles.css";

const canvas = document.querySelector("#earth");
const status = document.querySelector("#status");

try {
  start();
} catch (error) {
  status.textContent = "无法启动 3D 场景，请确认浏览器已启用 WebGL。";
  throw error;
}

function start() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070e1b);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const sun = new THREE.DirectionalLight(0xffffff, 2);
  const fill = new THREE.HemisphereLight(0xcfe9ff, 0x34537d, 1.3);
  scene.add(sun, fill);

  const terrain = createPlanetaryCrust(scene);
  const ocean = createOceanAndAtmosphere(scene);
  const currents = createOceanCurrents(scene);
  const wildlife = createMarineGiants(scene);
  const clock = new THREE.Clock();
  const countInput = document.querySelector("#fish-count");
  const countLabel = document.querySelector("#fish-count-label");
  const lightButton = document.querySelector("#light");
  const hint = document.querySelector("#controls-hint");
  const viewButtons = [...document.querySelectorAll("[data-view]")];
  const school = createFishSchool(countInput.valueAsNumber);
  const renderFish = createFishMeshes(scene);
  const view = createView(canvas, school);

  const { camera } = view;
  const raycaster = new THREE.Raycaster();
  const screen = new THREE.Vector2();
  const sea = new THREE.Sphere(new THREE.Vector3(), planetConfig.seaRadius);
  const hit = new THREE.Vector3();
  const target = new THREE.Vector3();
  const up = new THREE.Vector3();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const markerMaterial = new THREE.MeshBasicMaterial({
    color: 0xa8fff2, side: THREE.DoubleSide, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false,
  });
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.47, 48), markerMaterial);
  marker.renderOrder = 10;
  marker.visible = false;
  scene.add(marker);

  let markerAge = 0;
  let lightIndex = 0;
  let pointer = null;
  let time = 0;
  const hints = {
    space: "拖拽旋转 · 滚轮或双指缩放",
    land: "拖拽环视 · WASD 移动",
    water: "拖拽环视 · WASD 游动 · Q / E 升降",
    fish: "拖拽调整跟随角度 · 再点视角按钮换鱼",
  };

  function setLight() {
    const preset = lightingPresets[lightIndex];
    sun.position.copy(preset.isNight ? preset.moonDirection : preset.sunDirection);
    sun.color.copy(preset.sunColor);
    sun.intensity = preset.intensity;
    fill.intensity = preset.fill;
    ocean.applyLightingPreset(preset);
    terrain.setNightMode(preset.isNight);
    lightButton.textContent = preset.label;
  }

  function syncView() {
    for (const button of viewButtons) button.setAttribute("aria-pressed", String(view.mode === button.dataset.view));
    hint.textContent = hints[view.mode];
  }

  function resize() {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    view.resize(canvas.clientWidth, canvas.clientHeight);
  }

  function pointInWater(x, y) {
    const bounds = canvas.getBoundingClientRect();
    if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return false;
    screen.set((x - bounds.left) / bounds.width * 2 - 1, 1 - (y - bounds.top) / bounds.height * 2);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(screen, camera);
    const ray = raycaster.ray;
    if (camera.position.length() >= sea.radius + 0.03) {
      if (!ray.intersectSphere(sea, hit)) return false;
      const distance = hit.distanceTo(ray.origin);
      for (let length = 0.18; length < distance; length += 0.26) {
        ray.at(length, target);
        if (target.length() <= sampleCrustRadiusVec(up.copy(target).normalize())) return false;
      }
      up.copy(hit).normalize();
      if (sampleCrustRadiusVec(up) >= sea.radius - 0.05) return false;
      target.copy(hit).setLength(sea.radius - 0.77);
      return true;
    }

    let wet = false;
    for (let length = 0.32; length <= 5.8; length += 0.18) {
      ray.at(length, hit);
      const radius = hit.length();
      if (radius >= sea.radius || radius <= sampleCrustRadiusVec(up.copy(hit).normalize())) break;
      target.copy(hit);
      wet = true;
    }
    return wet;
  }

  function summonAt(x, y) {
    const fromAbove = camera.position.length() >= sea.radius + 0.03;
    const destination = pointInWater(x, y) && school.summon(target);
    if (!destination) {
      status.textContent = "点选水域，召集鱼群";
      return;
    }
    up.copy(destination).normalize();
    marker.position.copy(destination);
    if (fromAbove) marker.position.setLength(sea.radius + 0.065);
    marker.quaternion.setFromUnitVectors(zAxis, up);
    markerAge = 0;
    marker.visible = true;
    status.textContent = "已设置集合点，鱼群向标记游动";
  }

  canvas.addEventListener("pointerdown", event => {
    pointer = event.isPrimary && event.button === 0 ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
  });
  canvas.addEventListener("pointermove", event => {
    if (pointer?.id === event.pointerId && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 6) pointer = null;
  });
  canvas.addEventListener("pointercancel", () => { pointer = null; });
  canvas.addEventListener("pointerup", event => {
    if (pointer?.id === event.pointerId) summonAt(event.clientX, event.clientY);
    pointer = null;
  });

  countInput.addEventListener("input", () => {
    school.setCount(countInput.valueAsNumber);
    countLabel.value = countInput.value;
  });
  for (const button of viewButtons) {
    button.addEventListener("click", () => {
      if (view.mode === "fish" && button.dataset.view === "fish") view.nextFish();
      else view.choose(button.dataset.view);
      syncView();
    });
  }
  lightButton.addEventListener("click", () => {
    lightIndex = (lightIndex + 1) % lightingPresets.length;
    setLight();
  });
  document.querySelector("#reset").addEventListener("click", () => {
    view.reset();
    school.clearTarget();
    marker.visible = false;
    status.textContent = "点选水域，召集鱼群";
    syncView();
  });

  function animate() {
    const dt = Math.min(clock.getDelta(), 0.07);
    time += dt;
    school.update(dt);
    view.update(dt);
    renderFish(school.fish, time);
    const preset = lightingPresets[lightIndex];
    terrain.update(time, sun.position, Number(preset.isNight));
    ocean.update(time, camera.position, sun.position, preset.moonDirection);
    currents.update(dt, null, null, camera.position.length());
    wildlife.update(time);
    if (marker.visible) {
      markerAge += dt;
      const pulse = (markerAge % 1.25) / 1.25;
      marker.scale.setScalar(0.85 + pulse * 1.75);
      markerMaterial.opacity = 0.92 * (1 - pulse * 0.76);
      marker.visible = markerAge < 5;
    }
    renderer.render(scene, camera);
  }

  window.addEventListener("resize", resize);
  resize();
  setLight();
  syncView();
  status.textContent = "点选水域，召集鱼群";
  renderer.setAnimationLoop(animate);
}
