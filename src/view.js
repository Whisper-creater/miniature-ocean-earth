import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { lagoonDirection, planetConfig } from "./config.js";
import { sampleCrustRadiusVec, SCENIC_VANTAGES } from "./world/planet-field.js";

const sea = planetConfig.seaRadius;
const worldUp = new THREE.Vector3(0, 1, 0);

export function createView(canvas, school) {
  const camera = new THREE.PerspectiveCamera(47, 1, 0.04, 350);
  const globeCamera = camera.clone();
  const nearCamera = camera.clone();
  const orbit = new OrbitControls(globeCamera, canvas);
  orbit.enablePan = false;
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.09;
  orbit.minDistance = 22;
  orbit.rotateSpeed = 0.56;

  const startPosition = new THREE.Vector3();
  const startRotation = new THREE.Quaternion();
  const startDirection = new THREE.Vector3();
  const endDirection = new THREE.Vector3();
  const arc = new THREE.Quaternion();
  const arcBlend = new THREE.Quaternion();
  const anchor = new THREE.Vector3();
  const horizontal = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const step = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  const chase = new THREE.Vector3();
  const followPosition = new THREE.Vector3();
  const keys = new Set();
  let mode = "space";
  let transition = 1;
  let startFov = 47;
  let pitch = 0;
  let radius = 0;
  let fishIndex = 0;
  let fishYaw = 0;
  let drag = null;

  function resetOrbit() {
    const distance = planetConfig.defaultOrbitDistance * Math.max(1, 0.94 / camera.aspect);
    orbit.maxDistance = Math.max(74, distance * 1.32);
    globeCamera.position.set(0.12, 0.22, 0.968).setLength(distance);
    globeCamera.up.copy(worldUp);
    orbit.update();
  }

  function choose(next) {
    transition = 0;
    startPosition.copy(camera.position);
    startRotation.copy(camera.quaternion);
    startFov = camera.fov;
    mode = next;
    orbit.enabled = next === "space";
    fishYaw = 0;
    if (next === "land") {
      anchor.copy(SCENIC_VANTAGES.landPositionDir);
      horizontal.copy(SCENIC_VANTAGES.landLookTargetDir);
      radius = Math.max(sea + 0.5, sampleCrustRadiusVec(anchor) + 0.64);
      pitch = -0.06;
    } else if (next === "water") {
      anchor.copy(lagoonDirection).applyAxisAngle(worldUp, -0.045);
      horizontal.copy(lagoonDirection).applyAxisAngle(worldUp, 0.22);
      radius = Math.min(sea - 0.56, sampleCrustRadiusVec(anchor) + 0.96);
      pitch = 0.02;
    }
    horizontal.addScaledVector(anchor, -horizontal.dot(anchor)).normalize();
  }

  function nextFish() {
    fishIndex = (fishIndex + 1) % school.fish.length;
    choose("fish");
  }

  function reset() {
    resetOrbit();
    choose("space");
  }

  function resize(width, height) {
    const oldAspect = camera.aspect;
    camera.aspect = width / height;
    if ((camera.aspect < 0.94 || oldAspect < 0.94) && camera.aspect !== oldAspect) resetOrbit();
    camera.updateProjectionMatrix();
  }

  function updateClose(dt) {
    if (mode === "fish") {
      const fish = school.fish[fishIndex % school.fish.length];
      anchor.copy(fish.position).normalize();
      forward.copy(fish.heading).addScaledVector(anchor, -fish.heading.dot(anchor)).normalize();
      let bestClearance = 0;
      for (const turn of [0, 0.27, -0.27, 0.56, -0.56]) {
        chase.copy(forward).applyAxisAngle(anchor, fishYaw + turn);
        followPosition.copy(fish.position).addScaledVector(chase, -2.65).addScaledVector(anchor, 0.52);
        step.copy(followPosition).normalize();
        const floor = Math.min(sea - 0.45, sampleCrustRadiusVec(step) + 0.66);
        followPosition.setLength(THREE.MathUtils.clamp(followPosition.length(), floor, sea - 0.4));
        let clearance = Infinity;
        for (const swimmer of school.fish) clearance = Math.min(clearance, followPosition.distanceToSquared(swimmer.position));
        if (clearance <= bestClearance) continue;
        nearCamera.position.copy(followPosition);
        bestClearance = clearance;
        if (clearance >= 0.63 ** 2) break;
      }
      nearCamera.up.copy(anchor);
      nearCamera.lookAt(lookAt.copy(fish.position).addScaledVector(forward, 1.38));
      return;
    }

    const advance = Number(keys.has("KeyW")) - Number(keys.has("KeyS"));
    const strafe = Number(keys.has("KeyD")) - Number(keys.has("KeyA"));
    right.crossVectors(horizontal, anchor).normalize();
    const speed = keys.has("ShiftLeft") || keys.has("ShiftRight") ? 4.2 : 2.4;
    if (advance || strafe) {
      step.copy(anchor).addScaledVector(horizontal, advance * dt * speed / sea)
        .addScaledVector(right, strafe * dt * speed / sea).normalize();
      if (mode === "land" || sampleCrustRadiusVec(step) < sea - 0.83) anchor.copy(step);
      horizontal.addScaledVector(anchor, -horizontal.dot(anchor)).normalize();
    }
    const bed = sampleCrustRadiusVec(anchor);
    if (mode === "water") {
      const ascend = Number(keys.has("KeyE")) - Number(keys.has("KeyQ"));
      radius = THREE.MathUtils.clamp(radius + ascend * dt * 1.9, bed + 0.39, sea - 0.39);
    } else {
      radius = THREE.MathUtils.damp(radius, Math.max(sea + 0.5, bed + 0.62), 9, dt);
    }
    nearCamera.position.copy(anchor).multiplyScalar(radius);
    nearCamera.up.copy(anchor);
    forward.copy(horizontal).multiplyScalar(Math.cos(pitch)).addScaledVector(anchor, Math.sin(pitch));
    nearCamera.lookAt(lookAt.copy(nearCamera.position).add(forward));
  }

  function update(dt) {
    if (mode === "space") orbit.update();
    else updateClose(dt);
    const target = mode === "space" ? globeCamera : nearCamera;
    const targetFov = mode === "space" ? 47 : 65;
    transition = Math.min(1, transition + dt / 0.8);
    const mix = transition * transition * (3 - 2 * transition);
    if (transition < 1) {
      startDirection.copy(startPosition).normalize();
      endDirection.copy(target.position).normalize();
      arc.setFromUnitVectors(startDirection, endDirection);
      arcBlend.identity().slerp(arc, mix);
      camera.position.copy(startDirection).applyQuaternion(arcBlend).multiplyScalar(
        THREE.MathUtils.lerp(startPosition.length(), target.position.length(), mix),
      );
      camera.quaternion.copy(startRotation).slerp(target.quaternion, mix);
      camera.fov = THREE.MathUtils.lerp(startFov, targetFov, mix);
    } else {
      const follow = mode === "fish" ? 1 - Math.exp(-7 * dt) : 1;
      camera.position.lerp(target.position, follow);
      camera.quaternion.slerp(target.quaternion, follow);
      camera.fov = targetFov;
    }
    camera.updateProjectionMatrix();
  }

  canvas.addEventListener("pointerdown", event => {
    if (mode === "space" || !event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (mode === "fish") fishYaw = THREE.MathUtils.clamp(fishYaw - dx * 0.005, -1, 1);
    else {
      horizontal.applyAxisAngle(anchor, -dx * 0.005);
      pitch = THREE.MathUtils.clamp(pitch - dy * 0.005, -1.27, 1.27);
    }
  });
  canvas.addEventListener("lostpointercapture", () => { drag = null; });
  window.addEventListener("keydown", event => {
    if (!event.target.closest?.("input")) keys.add(event.code);
  });
  window.addEventListener("keyup", event => keys.delete(event.code));
  window.addEventListener("blur", () => { keys.clear(); drag = null; });

  resetOrbit();
  camera.position.copy(globeCamera.position);
  camera.quaternion.copy(globeCamera.quaternion);
  return { camera, choose, nextFish, reset, resize, update, get mode() { return mode; } };
}
