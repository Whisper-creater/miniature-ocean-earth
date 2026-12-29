import * as THREE from "three";
import { createRandom } from "../random.js";

const capacity = 2100;
const lifetimes = { feed: 4.3, vortex: 3.3, pulse: 1.25, draw: 1.5 };
const modes = { feed: 0, vortex: 1, pulse: 2, draw: 0 };

export function gestures(scene, uniforms, sketch) {
  const ink = new THREE.BufferGeometry();
  const trace = new THREE.BufferAttribute(new Float32Array(2400 * 3), 3);
  ink.setAttribute("position", trace);
  const stroke = new THREE.Line(
    ink,
    new THREE.LineBasicMaterial({
      color: 0xc2fff9,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  stroke.frustumCulled = false;
  stroke.renderOrder = 9;
  scene.add(stroke);
  const random = createRandom(2718);
  const geometry = new THREE.BufferGeometry();
  const state = new THREE.BufferAttribute(new Float32Array(capacity * 4), 4);
  const pos = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
  geometry.setAttribute("position", pos);
  geometry.setAttribute("spray", state);
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec4 spray;
      uniform float uTime, uPixels, uZoom;
      uniform int uBiome;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vMode;
      void main(){
        float age = uTime-spray.x;
        float t = age/max(0.01,spray.y);
        if (t > 1. || spray.y == 0.) {
          gl_Position = vec4(2.,2.,2.,1.);
          gl_PointSize = 1.;
          return;
        }
        vec3 p = position;
        float a = spray.z;
        float r = position.z;
        p.z = 0.;
        vMode = spray.w;
        if (vMode < 0.5) {
          float d = r*(0.14+sqrt(t)*0.91);
          p.xy += vec2(cos(a+age*1.36)*d, sin(a+age*1.36)*d - age*0.23);
          vColor = mix(vec3(1.,0.45,0.09),vec3(1.,1.,0.68),r);
        } else if (vMode < 1.5) {
          a += age*(2.15+0.6*r);
          float d = (1.+2.4*r)*smoothstep(0.,0.29,t);
          p.xy += vec2(cos(a),sin(a))*d;
          vColor = vec3(0.52,0.92,1.);
        } else {
          float d = 10.75*t*(0.78+0.24*r);
          p.xy += vec2(cos(a)*d, sin(a)*d+t*t*0.7);
          vColor = vec3(0.72,0.93,1.);
        }
        if (uBiome == 2) vColor = mix(vec3(0.12,0.95,1.),vec3(0.84,0.47,1.),r);
        vAlpha = (1.-smoothstep(0.1,1.,t)) * (0.53 + 0.42*sin(age*5.+spray.z));
        float size = 0.0024 + 0.011*r*r;
        gl_PointSize = max(1.,uPixels*size*uZoom);
        gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      varying float vMode;
      void main(){
        float r = length(gl_PointCoord-0.5);
        float alpha = exp(-20.*r*r)*0.72 + (1.-smoothstep(0.08,0.18,r));
        if(vMode > 1.5) alpha = 0.26*exp(-16.*r*r) + 0.78*exp(-58.*abs(r-0.32));
        gl_FragColor = vec4(vColor,vAlpha*alpha);
      }`,
  });
  const foam = new THREE.Points(geometry, material);
  foam.frustumCulled = false;
  foam.renderOrder = 7;
  scene.add(foam);
  const waves = [];
  const waveGeometry = new THREE.PlaneGeometry(2, 2);
  const waveMaterial = new THREE.ShaderMaterial({
    uniforms: { age: { value: 0 }, type: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vLocal;
      void main(){
        vLocal = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 vLocal;
      uniform float age, type;
      void main(){
        float r = length(vLocal);
        float theta = atan(vLocal.y,vLocal.x);
        float f = type > 1.5 ? 0.92 : 0.52;
        float waves = exp(-140.*abs(r-0.82)) + 0.45*exp(-53.*abs(r-0.775));
        waves += 0.17*exp(-12.*abs(r-0.8));
        if (type > 0.5 && type < 1.5) {
          float ribbon = pow(0.5+0.5*cos(theta*3.-age*13.-7.8*r),21.);
          waves = 0.66*ribbon*(1.-smoothstep(0.14,0.99,r));
        }
        vec3 tint = type < 0.5 ? vec3(1.,0.78,0.4) : vec3(0.49,0.84,1.);
        gl_FragColor = vec4(tint,waves*f*(1.-smoothstep(0.,1.,age)));
      }`,
  });
  for (let i = 0; i < 7; i++) {
    const node = new THREE.Mesh(waveGeometry, waveMaterial.clone());
    node.visible = false;
    node.renderOrder = 5;
    waves.push(node);
    scene.add(node);
  }
  let cursor = 0,
    ring = 0;
  function emit(tool, x, y, start) {
    const now = uniforms.uTime.value;
    const n = tool === "pulse" ? 186 : start ? 86 : 12;
    for (let j = 0; j < n; j++) {
      const angle = Math.PI * 2 * random();
      pos.setXYZ(cursor, x, y, random());
      state.setXYZW(cursor, now, lifetimes[tool] * (0.76 + 0.24 * random()), angle, modes[tool]);
      cursor = (cursor + 1) % capacity;
    }
    pos.needsUpdate = state.needsUpdate = true;
    if ((start && tool !== "draw") || tool === "pulse") {
      const node = waves[ring];
      ring = (ring + 1) % waves.length;
      node.userData = { born: now, tool };
      node.visible = true;
      node.position.set(x, y, 0);
      node.material.uniforms.type.value = modes[tool];
    }
  }

  function update() {
    const points = sketch.points;
    stroke.visible = points.length > 0 && sketch.age < 2.4;
    if (stroke.visible) {
      stroke.material.opacity = 0.87 * (1 - sketch.age / 2.4);
      for (let j = 0; j < points.length; j++) trace.setXYZ(j, points[j].x, points[j].y, 0);
      trace.needsUpdate = true;
      ink.setDrawRange(0, points.length);
    }
    for (const node of waves) {
      if (!node.visible) continue;
      const { born, tool } = node.userData;
      const dt = uniforms.uTime.value - born;
      const age = dt / (tool === "pulse" ? 1.25 : tool === "feed" ? 0.87 : 3.4);
      node.visible = age < 1;
      node.material.uniforms.age.value = age;
      node.scale.setScalar(tool === "pulse" ? dt * 10.5 : tool === "feed" ? 0.32 + 2 * dt : Math.min(4.2, 6.4 * dt));
    }
  }
  function reset() {
    for (const node of waves) node.visible = false;
    state.array.fill(0);
    state.needsUpdate = true;
  }
  return { emit, update, reset };
}
