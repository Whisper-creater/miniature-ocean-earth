import * as THREE from "three";
import { createRandom } from "../random.js";

const vertexShader = `
uniform float uTime;
attribute vec4 tintBeat;
attribute float pulse;
varying vec4 vLight;
varying float vPhase;
varying vec3 vPoint;
varying vec2 vUv;
varying float vFresnel;
uniform int piece;
void main() {
  vec3 p = position;
  float t = uTime*2.21 + tintBeat.a;
  vPhase = t;
  vLight = vec4(tintBeat.rgb,pulse);
  float d = max(0.,-p.y);
  float contraction = 0.5+0.5*sin(t+d*0.83);
  p.xz *= 1.0-0.225*contraction*smoothstep(0.,0.96,1.-p.y);
  p.y += 0.125*contraction*max(0.,p.y);
  if (piece == 1) {
    float curl = uv.x * 38.19;
    p.x += (0.18*sin(t*0.6-d*2.+curl)+0.23*sin(d*0.84+t*0.54))*d*0.64;
    p.z += (0.14*cos(t*0.53-d*2.+curl)+0.11*cos(d*1.1+t*0.42))*d;
    p.y += 0.15*contraction*d;
  }
  vPoint = p;
  vec3 n = normalize(normalMatrix*mat3(instanceMatrix)*normal);
  vUv = uv;
  vec4 eye = modelViewMatrix*instanceMatrix*vec4(p,1.);
  vFresnel = 1. - abs(dot(normalize(eye.xyz),n));
  gl_Position = projectionMatrix*eye;
}`;

const fragmentShader = `
varying vec3 vPoint;
varying vec4 vLight;
varying float vPhase;
varying vec2 vUv;
varying float vFresnel;
uniform int piece;
void main(){
  float phase = vPhase;
  float a = atan(vPoint.z,vPoint.x);
  float glow = pow(max(0.,vFresnel),2.);
  float flicker = 0.5 + 0.5 * sin(phase);
  float alpha;
  vec3 color;
  if (piece == 0) {
    float chord = pow(0.5+0.5*cos(24.*a+2.2*sin(vUv.y*7.)),18.);
    float ribs = pow(0.5+0.5*cos(a*96.),18.) * smoothstep(0.24,0.86,vUv.y);
    float hem = smoothstep(0.92,0.99,vUv.y);
    float petal = abs(vUv.y-0.29-0.16*sin(4.*a));
    float crown = exp(-48.*petal);
    float spark = pow(0.5+0.5*cos(56.*a),6.)*hem;
    alpha = 0.075+0.37*glow + 0.18*chord + 0.094*ribs + 0.28*hem+0.34*spark+0.49*crown;
    color = mix(vLight.rgb,vec3(0.91,0.97,1.),0.42*chord+spark+0.42*hem+0.31*glow);
    alpha *= 0.73+flicker*0.45;
  } else {
    alpha = (0.13+0.31*glow)*(1.-smoothstep(0.12,1.,vUv.y));
    color = mix(vLight.rgb,vec3(0.93,0.79,1.),0.44+0.33*sin(vUv.y*25.-phase));
  }
  gl_FragColor = vec4(color,alpha*(1.+0.81*vLight.a));
}`;

function canopy(near) {
  // The bell has 24 scallops. Keep four samples per fold close to the
  // viewer and three farther back. The radial ribs are drawn in the shader.
  const geo = new THREE.SphereGeometry(1, near ? 96 : 72, near ? 20 : 14, 0, Math.PI * 2, 0, 1.88);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const angle = Math.atan2(pos.getZ(i), pos.getX(i));
    const height = pos.getY(i);
    const wave = 0.024 * (1 - height) ** 2;
    pos.setY(i, 0.77 * height + wave * Math.sin(24 * angle));
    geo.attributes.uv.setY(i, 1 - geo.attributes.uv.getY(i));
  }
  geo.computeVertexNormals();
  return geo;
}

function filaments(near) {
  const points = [],
    uv = [],
    indices = [];
  const random = createRandom(81);
  for (let i = 0; i < 54; i++) {
    const oral = i < 6;
    const a = Math.PI * 2 * (oral ? i / 6 : i / 48);
    const radius = oral ? 0.25 : 0.81;
    const length = oral ? 1.36 + 0.84 * random() : 1.49 + random() * 2.36;
    const divisions = near ? (oral ? 40 : 18) : oral ? 25 : 12;
    for (let j = 0; j <= divisions; j++) {
      const u = j / divisions;
      const angle = a + u * (oral ? 2.65 : 0.32);
      const r = radius * (1 - u * 0.5);
      const w = oral ? (0.082 + 0.04 * Math.sin(39 * u + i)) * (1 - u ** 3) : 0.009 * (1 - u * 0.45);
      const index = points.length / 3;
      for (const k of [-1, 1]) {
        points.push(
          r * Math.cos(angle) + w * k,
          (oral ? 0.05 : -0.135) - u * length,
          r * Math.sin(angle) + w * k * 0.56,
        );
        uv.push(i / 54, u);
      }
      if (j) indices.push(index - 2, index - 1, index, index - 1, index + 1, index);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}


const halo = `
  varying vec2 vUv;
  varying vec4 vLight;
  void main(){
    vec2 v = vUv - 0.5;
    float d = dot(v,v);
    gl_FragColor = vec4(vLight.rgb, (0.186+0.19*vLight.a)*exp(-24.*d));
  }`;

// Additive light is order independent. Keep each animal's pose and
// heartbeat, but upload only two sets of transforms for the whole bloom.
export function jellyfish(scene, uniforms) {
  const random = createRandom(921);
  const colors = [0x44cbff, 0x275eff, 0xa369ff, 0x1dc6f6, 0xff62bc].map((c) => new THREE.Color(c).convertLinearToSRGB());
  const nodes = Array.from({ length: 15 }, () => new THREE.Object3D());
  const group = new THREE.Group();
  group.name = "jellyfish";
  scene.add(group);
  const materials = [0, 1, 2].map((piece) => {
    const material = new THREE.ShaderMaterial({
      uniforms: { uTime: uniforms.uTime, piece: { value: piece } },
      vertexShader,
      fragmentShader: piece === 2 ? halo : fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: piece === 2 ? THREE.FrontSide : THREE.DoubleSide,
    });
    material.forceSinglePass = true;
    return material;
  });

  function batch(first, last, near) {
    const count = last - first;
    const tint = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    const pulse = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
    pulse.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < count; i++) {
      const c = colors[(first + i) % colors.length];
      tint.setXYZW(i, c.r, c.g, c.b, random() * 10);
    }
    const pieces = [canopy(near), filaments(near), new THREE.PlaneGeometry(5, 5)];
    const bell = new THREE.InstancedMesh(pieces[0], materials[0], count);
    bell.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    pieces.forEach((geometry, piece) => {
      geometry.setAttribute("tintBeat", tint);
      geometry.setAttribute("pulse", pulse);
      const mesh = piece === 0 ? bell : new THREE.InstancedMesh(geometry, materials[piece], count);
      mesh.instanceMatrix = bell.instanceMatrix;
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      group.add(mesh);
    });
    return () => {
      for (let i = 0; i < count; i++) {
        const j = nodes[first + i];
        bell.setMatrixAt(i, j.matrixWorld);
        pulse.setX(i, j.userData.pulse);
      }
      bell.instanceMatrix.needsUpdate = pulse.needsUpdate = true;
    };
  }
  const near = batch(0, 6, true);
  const far = batch(6, nodes.length, false);
  function sync(visible) {
    group.visible = visible;
    if (!visible) return;
    near();
    far();
  }
  return { nodes, sync };
}
