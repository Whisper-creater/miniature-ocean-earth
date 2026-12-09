import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MAX_FISH, MIN_FISH_DISTANCE } from "./fish-school.js";

const COLORS = [0xffb45f, 0x5ce0da, 0xa8dbff, 0xff8f83, 0xe9d668, 0x7daeff];
const TAIL_JOINT = new THREE.Vector3(-0.2, 0, 0);

function fins(points) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points.flat(), 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function createFishMeshes(scene) {
  const bodyShape = [
    [0, -0.23], [0.04, -0.19], [0.076, -0.09], [0.114, 0.035],
    [0.108, 0.14], [0.079, 0.232], [0.045, 0.275], [0, 0.29],
  ].map(([radius, length]) => new THREE.Vector2(radius, length));
  const body = new THREE.LatheGeometry(bodyShape, 10).rotateZ(-Math.PI / 2).scale(1, 1, 0.68);
  const sideFins = fins([
    [0.11, 0.072, 0], [-0.058, 0.19, 0], [-0.136, 0.048, 0],
    [0.068, -0.02, 0.056], [-0.122, -0.095, 0.129], [-0.052, -0.062, 0.034],
    [0.068, -0.02, -0.056], [-0.052, -0.062, -0.034], [-0.122, -0.095, -0.129],
  ]);
  const tail = fins([
    [0.015, 0.017, 0], [-0.169, 0.126, 0], [-0.125, 0, 0],
    [0.015, 0.017, 0], [-0.125, 0, 0], [0.015, -0.018, 0],
    [0.015, -0.018, 0], [-0.125, 0, 0], [-0.158, -0.106, 0],
  ]);
  const eye = new THREE.SphereGeometry(0.019, 7, 5);
  const eyes = mergeGeometries([
    eye.clone().translate(0.187, 0.035, 0.057), eye.translate(0.187, 0.035, -0.057),
  ]);

  const bodyMaterial = new THREE.MeshStandardMaterial({ roughness: 0.44, metalness: 0.16 });
  const finMaterial = new THREE.MeshStandardMaterial({ roughness: 0.58, side: THREE.DoubleSide });
  const eyeMaterial = new THREE.MeshStandardMaterial({ color: 0x07243a, roughness: 0.25 });
  const bodyMesh = new THREE.InstancedMesh(body, bodyMaterial, MAX_FISH);
  const finMesh = new THREE.InstancedMesh(sideFins, finMaterial, MAX_FISH);
  const tailMesh = new THREE.InstancedMesh(tail, finMaterial, MAX_FISH);
  const eyeMesh = new THREE.InstancedMesh(eyes, eyeMaterial, MAX_FISH);
  const meshes = [bodyMesh, finMesh, tailMesh, eyeMesh];

  const color = new THREE.Color();
  for (let i = 0; i < MAX_FISH; i += 1) {
    color.setHex(COLORS[Math.floor(i / 6) % COLORS.length]);
    bodyMesh.setColorAt(i, color);
    color.multiplyScalar(0.72);
    finMesh.setColorAt(i, color);
    tailMesh.setColorAt(i, color);
  }
  for (const mesh of meshes) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  const forward = new THREE.Vector3();
  const up = new THREE.Vector3();
  const right = new THREE.Vector3();
  const hinge = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const orientation = new THREE.Quaternion();
  const tailTurn = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);
  // The swept radius of the body and animated tail is below 0.42 model units.
  const scale = MIN_FISH_DISTANCE / (2 * 0.42);
  const fishScale = new THREE.Vector3().setScalar(scale);

  return function renderFish(fish, time) {
    for (let i = 0; i < fish.length; i += 1) {
      const { position, heading, phase, velocity } = fish[i];
      up.copy(position).normalize();
      forward.copy(heading).addScaledVector(up, -0.8 * heading.dot(up)).normalize();
      right.crossVectors(forward, up).normalize();
      up.crossVectors(right, forward).normalize();
      orientation.setFromRotationMatrix(matrix.makeBasis(forward, up, right));
      matrix.compose(position, orientation, fishScale);
      bodyMesh.setMatrixAt(i, matrix);
      finMesh.setMatrixAt(i, matrix);
      eyeMesh.setMatrixAt(i, matrix);
      hinge.copy(TAIL_JOINT).multiplyScalar(scale).applyQuaternion(orientation).add(position);
      const wag = Math.sin(time * (9 + Math.min(velocity.length(), 5)) + phase) * 0.38;
      orientation.multiply(tailTurn.setFromAxisAngle(yAxis, wag));
      tailMesh.setMatrixAt(i, matrix.compose(hinge, orientation, fishScale));
    }
    for (const mesh of meshes) {
      mesh.count = fish.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}
