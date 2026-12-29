import * as THREE from "three";
import { MAX_FISH } from "./fish-school.js";
import { waterLight } from "./world/anatomy.js";

// X points towards the nose. Separate fin membranes share the same travelling
// wave as the spine, so neither the forked tail nor the pectorals detach.
function buildFish() {
  const verts = [],
    indices = [],
    fins = [];
  const rings = [
    [-0.32, 0.016, 0.014],
    [-0.23, 0.036, 0.026],
    [-0.13, 0.065, 0.039],
    [0.02, 0.092, 0.052],
    [0.17, 0.105, 0.064],
    [0.275, 0.096, 0.061],
    [0.375, 0.066, 0.046],
    [0.455, 0.033, 0.028],
    [0.498, 0.004, 0.004],
  ];
  function body(profile, sides) {
    const start = fins.length;
    const faces = [];
    for (let r = 0; r < profile.length; r++) {
      const [x, height, width] = rings[profile[r]];
      for (let j = 0; j < sides; j++) {
        const a = (j * Math.PI * 2) / sides;
        const h = sides === 6 ? Math.sin(a) / Math.sin(Math.PI / 3) : Math.sin(a);
        verts.push(x, h * height, Math.cos(a) * width);
        fins.push(0);
        if (r === 0) continue;
        const i = start + r * sides + j,
          k = start + r * sides + ((j + 1) % sides);
        faces.push(i - sides, i, k, k, k - sides, i - sides);
      }
    }
    return faces;
  }
  const full = body([0, 1, 2, 3, 4, 5, 6, 7, 8], 8);
  const distant = body([0, 2, 4, 5, 6, 8], 6);
  function fin(points, type) {
    const i = fins.length;
    for (const p of points) {
      verts.push(...p);
      fins.push(type);
    }
    for (let j = 1; j + 1 < points.length; j++) indices.push(i, i + j, i + j + 1);
  }
  for (const k of [-1, 1]) {
    fin(
      [
        [-0.29, 0, 0],
        [-0.344, 0.046 * k, 0],
        [-0.476, 0.122 * k, 0],
        [-0.5, 0.124 * k, 0],
        [-0.412, 0.042 * k, 0],
        [-0.39, 0, 0],
      ],
      1,
    );
    fin(
      [
        [0.24, -0.008, k * 0.059],
        [0.1, -0.065, k * 0.092],
        [0.17, -0.021, k * 0.073],
      ],
      2,
    );
  }
  fin(
    [
      [0.14, 0.081, 0],
      [0.068, 0.14, 0],
      [-0.032, 0.105, 0],
      [-0.085, 0.074, 0],
    ],
    2,
  );
  fin(
    [
      [-0.08, -0.062, 0],
      [-0.19, -0.086, 0],
      [-0.21, -0.038, 0],
    ],
    2,
  );
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geometry.setAttribute("fin", new THREE.Float32BufferAttribute(fins, 1));
  geometry.setIndex(full.concat(indices, distant));
  geometry.computeVertexNormals();
  // Only the thin fins need to be visible from both sides. The enclosed
  // body can cull its rear triangles, especially valuable for small fish.
  const endFins = indices.length;
  for (let i = 0; i < endFins; i += 3) indices.push(indices[i], indices[i + 2], indices[i + 1]);
  // Both profiles meet the same fins. Switch the index range without
  // sorting the fish, changing their poses or uploading another buffer.
  geometry.setIndex(full.concat(indices, distant));
  function focus(detail) {
    geometry.setDrawRange(detail ? 0 : full.length, indices.length + (detail ? full.length : distant.length));
  }
  focus(true);
  return { geometry, focus };
}

const vertexShader = `
attribute vec4 swim;
attribute float fin;
uniform mat4 uShadow;
varying vec3 vLocal;
varying vec3 vNormal;
varying vec3 vWorld;
varying vec4 vSkin;
void main(){
  vec3 p = position;
  float spine = 0.5 - p.x;
  float wave = swim.x - 5.7 * spine;
  float depth = 0.86 + 0.28*fract(swim.z * 7.);
  float amp = 0.009 + 0.122 * spine * spine;
  p.y *= depth;
  p.z += sin(wave)*amp - 0.086 * swim.y * spine * spine;
  p.x += (0.012 + 0.021*cos(wave)*cos(wave))*spine*spine*spine;
  vec3 n = normal;
  n.y /= depth;
  n.x -= n.z * (5.7*cos(wave)*amp - 0.244*spine*sin(wave) + 0.172*swim.y*spine);
  mat3 frame = mat3(instanceMatrix);
  vLocal = position;
  vNormal = normalize(frame*n);
  vWorld = (instanceMatrix * vec4(p, 1.)).xyz;
  // Project onto the visitor's body along the sunlight. Shadow edges
  // spread and lose contrast a few body widths below the animal.
  vec3 q = (uShadow*instanceMatrix[3]).xyz;
  float below = max(0.,-q.y);
  vec2 d = vec2((q.x+1.42)/5.26, q.z/(1.19+0.18*below));
  float shade = smoothstep(0.1,0.93,below)*(1.-smoothstep(0.8,6.3,below));
  shade *= 1.-smoothstep(0.24,1.56,dot(d,d));
  vSkin = vec4(swim.z, swim.w, fin, shade);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld,1.);
}`;

const fragmentShader =
  waterLight +
  `
uniform int uBiome;
varying vec4 vSkin;
void main(){
  vec3 n = normalize(vNormal);
  vec3 view = normalize(cameraPosition - vWorld);
  if (dot(n, view) < 0.) n = -n;
  vec3 light = normalize(vec3(-0.35,0.88,0.34));
  vec3 reflected = reflect(-view,n);
  bool guide = vSkin.x > 1.5;
  float seed = guide ? vSkin.x-2. : vSkin.x;
  float x = vLocal.x, y = vLocal.y;
  float lateral = y - 0.016 + 0.11*(x-0.08)*(x-0.08);
  float stripe = smoothstep(-0.032,0.057,lateral);
  float crest = smoothstep(0.017,0.065,lateral + abs(x-0.17)*0.038);
  float shine = pow(max(0.,reflected.y), 5.);
  float flare = vSkin.y;
  float ripple = 0.5 + 0.5*sin(dot(vWorld,vec3(1.7,-1.3,0.6)) + uTime * 1.6);
  vec3 hue = mix(vec3(0.72,0.86,0.94),vec3(0.93,0.97,0.94),seed);
  vec3 back = vec3(0.031,0.14,0.22);
  vec3 mid = mix(vec3(0.095,0.49,0.52),vec3(0.18,0.34,0.54),seed);
  bool golden = seed > 0.93 || uBiome == 1;
  if (golden) {
    hue = mix(vec3(1.,0.9,0.65),vec3(1.,0.83,0.50),seed);
    mid = mix(vec3(0.76,0.61,0.22),vec3(0.94,0.49,0.075),seed);
    back = vec3(0.25,0.19,0.048);
  }
  vec3 base = mix(mix(hue,mid,stripe),back,crest);
  float line = 1. - smoothstep(0.001,0.014,abs(lateral));
  base = mix(base, golden ? vec3(1.,0.94,0.55) : vec3(0.73,0.94,1.),line*0.59);
  // Catch light along the edge of the gill cover. Fade small details
  // before a single pixel starts covering several rows of scales.
  float detail = 1.-smoothstep(0.007,0.035,fwidth(x)+fwidth(y));
  if (vSkin.z > 0.5) {
    float web = smoothstep(0.,0.10,abs(y));
    base = mix(mix(mid, hue, 0.38),back,0.52*web);
    base *= 1. + 0.14*detail*cos((x + 1.46*abs(y))*240.);
    shine *= 0.28;
  } else {
    float cover = x - 0.258 - 4.6*y*y + 0.18*y;
    float cheek = 1. - smoothstep(0.04,0.081,abs(y));
    base += (0.16*exp(-940.*cover*cover) - 0.25*exp(-10400.*(cover+0.012)*(cover+0.012)))*cheek;
    base += 0.034*detail*sin(270.*x + 2.*cos(290.*y))*cos(300.*y);
    base *= 1.-0.59*smoothstep(0.398,0.49,x)*(1.-smoothstep(0.,0.006,abs(y+0.009)));
  }
  float exposure = 0.64 + 0.25 * dot(n,light) + 0.09*ripple + 0.07*seed;
  vec3 col = base * exposure + (0.36+0.47*ripple)*shine * vec3(0.82,0.95,1.);
  col += pow(1. - clamp(dot(n,view),0.,1.), 4.) * vec3(0.14,0.24,0.32);
  float sun = sunshafts(vWorld, uBiome == 1 ? -0.62 : 0.42);
  col *= 0.78 + 0.4*sun;
  col *= 1.-vSkin.w*vec3(0.58,0.48,0.35);
  col += flare*vec3(0.29,0.51,0.48);
  float eye = length(vec2(x-0.374,y-0.019));
  col = mix(col,vec3(0.74,0.79,0.59),1.-smoothstep(0.016,0.024,eye));
  col = mix(col,vec3(0.009,0.023,0.032),1.-smoothstep(0.01,0.016,eye));
  col += 0.67*(1. - smoothstep(0.001,0.005,length(vec2(x-0.38,y-0.025))));
  vec3 water = uBiome == 1 ? vec3(0.02,0.25,0.26) : vec3(0.005,0.255,0.454);
  if (uBiome == 2) {
    float spark = pow(0.5+0.5*cos(uTime * 1.71 + vWorld.x*0.64 + vWorld.y*0.91), 5.);
    col = col * vec3(0.29,0.64,0.93) + (0.1 + line*0.86 + spark*0.42 + flare*0.74) * mix(vec3(0.,1.,1.),vec3(0.54,0.27,1.),seed);
    water = vec3(0.,0.051,0.15);
  }
  if (guide) {
    vec3 fin = vec3(1., 0.36 + 0.25 * seed, 0.075);
    col = mix(vec3(1.,0.94,0.59),fin,crest*0.95) * (0.82 + 0.24 * dot(n, light));
    if (vSkin.z > 0.5) col = fin;
    col += vec3(1.,0.87,0.37) * (line * 0.55 + shine * 0.49 + 0.08*ripple);
    col = mix(col,vec3(0.11,0.066,0.014),1.-smoothstep(0.014,0.024,eye));
  }
  water *= 1. + vWorld.y * 0.055;
  float depth = 1. - smoothstep(-12.,8.,vWorld.z);
  float transmission = vSkin.z > 0.5 && !guide ? 0.24 : 0.;
  gl_FragColor = vec4(mix(col,water,mix(transmission,0.86,depth)),1.);
}`;

export function createFishMeshes(scene, uniforms) {
  const { geometry, focus } = buildFish();
  const data = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FISH * 4), 4);
  data.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("swim", data);
  const mesh = new THREE.InstancedMesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      side: THREE.FrontSide,
    }),
    MAX_FISH,
  );
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // Native previews and full-resolution photos use the multisample target.
  mesh.onBeforeRender = (renderer) => {
    focus(uniforms.uZoom.value > 1.16 || uniforms.uPixels.value >= 1800 || renderer.getRenderTarget()?.samples > 0);
  };
  mesh.frustumCulled = false;
  scene.add(mesh);
  const forward = new THREE.Vector3(),
    z = new THREE.Vector3(),
    y = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3(),
    scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();

  return function sync(school, camera) {
    const { fish, blend, chase } = school;
    // This lens translates and zooms without rotating. Reject centres
    // outside its side planes, leaving space for the tail at either depth.
    const eye = camera.position;
    const slopeX = 1 / camera.projectionMatrix.elements[0];
    const slopeY = 1 / camera.projectionMatrix.elements[5];
    let visible = 0;
    for (let i = 0; i < fish.length; i++) {
      const f = fish[i];
      pos.lerpVectors(f.previous, f.pos, blend);
      const depth = eye.z - pos.z + 0.6;
      if (Math.abs(pos.x - eye.x) > depth * slopeX + 0.6 || Math.abs(pos.y - eye.y) > depth * slopeY + 0.6) continue;
      // Render the complete pose between 40 Hz steering samples. In
      // particular, the tail and the roll no longer freeze between steps.
      forward.lerpVectors(f.heading, f.facing, blend).normalize();
      const bank = f.previousBank + (f.bank - f.previousBank) * blend;
      z.crossVectors(forward, up).normalize();
      z.applyAxisAngle(forward, bank);
      y.crossVectors(z, forward);
      const guide = chase.active && i < chase.size;
      matrix
        .makeBasis(forward, y, z)
        .scale(scale.setScalar(f.size * (guide ? 1.08 : 1)))
        .setPosition(pos);
      mesh.setMatrixAt(visible, matrix);
      const phase = f.previousPhase + (f.phase - f.previousPhase) * blend;
      const flare = f.previousFlare + (f.flare - f.previousFlare) * blend;
      data.setXYZW(visible, phase, bank, f.seed + (guide ? 2 : 0), flare);
      visible++;
    }
    mesh.count = visible;
    if (!visible) return;
    mesh.instanceMatrix.addUpdateRange(0, visible * 16);
    data.addUpdateRange(0, visible * 4);
    mesh.instanceMatrix.needsUpdate = true;
    data.needsUpdate = true;
  };
}
