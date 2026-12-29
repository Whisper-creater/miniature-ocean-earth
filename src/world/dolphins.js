import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { loft, waterLight } from "./anatomy.js";

const { sin, cos, PI } = Math;

// The rostrum, melon, dorsal, paired flippers and horizontal flukes share
// one deforming mesh. The tail stock flexes vertically through each beat.
function dolphin() {
  const parts = [];
  function section(axis, stations, segments, sides, kind) {
    const shape = loft(axis, stations, segments, sides);
    shape.setAttribute(
      "kind",
      new THREE.BufferAttribute(new Float32Array(shape.attributes.position.count).fill(kind), 1),
    );
    parts.push(shape);
  }
  section(
    "x",
    [
      [-2.68, -0.078, 0, 0.009, 0.01],
      [-2.65, -0.079, 0, 0.049, 0.065],
      [-2.55, -0.08, 0, 0.073, 0.091],
      [-2.31, -0.074, 0, 0.1, 0.126],
      [-2.22, -0.057, 0, 0.145, 0.176],
      [-2.15, -0.008, 0, 0.214, 0.213],
      [-2.04, 0.029, 0, 0.274, 0.25],
      [-1.86, 0.041, 0, 0.319, 0.29],
      [-1.57, 0.044, 0, 0.368, 0.336],
      [-1.03, 0.032, 0, 0.458, 0.409],
      [-0.51, 0.016, 0, 0.49, 0.431],
      [0.08, 0.004, 0, 0.462, 0.383],
      [0.62, -0.018, 0, 0.364, 0.283],
      [1.16, -0.027, 0, 0.244, 0.167],
      [1.69, -0.018, 0, 0.149, 0.084],
      [2.02, 0.004, 0, 0.083, 0.064],
      [2.22, 0.006, 0, 0.008, 0.037],
    ],
    86,
    36,
    0,
  );
  section(
    "y",
    [
      [-0.045, 0.36, 0, 0.126, 0.58],
      [-0.003, 0.497, 0, 0.078, 0.35],
      [0.019, 0.632, 0, 0.052, 0.211],
      [0.104, 0.801, 0, 0.037, 0.133],
      [0.242, 0.94, 0, 0.021, 0.078],
      [0.348, 1.019, 0, 0.008, 0.034],
      [0.385, 1.028, 0, 0.002, 0.004],
    ],
    30,
    14,
    1,
  );
  for (const sign of [-1, 1]) {
    section(
      "z",
      [
        [-1.13, -0.18, 0.24 * sign, 0.29, 0.101],
        [-1.05, -0.29, 0.392 * sign, 0.254, 0.066],
        [-0.93, -0.448, 0.59 * sign, 0.213, 0.049],
        [-0.74, -0.602, 0.733 * sign, 0.144, 0.029],
        [-0.54, -0.71, 0.825 * sign, 0.066, 0.018],
        [-0.443, -0.736, 0.848 * sign, 0.006, 0.002],
      ],
      24,
      14,
      1,
    );
    section(
      "z",
      [
        [2.091, 0, 0, 0.19, 0.063],
        [2.106, 0, 0.108 * sign, 0.231, 0.063],
        [2.105, 0.01, 0.335 * sign, 0.217, 0.048],
        [2.151, 0.022, 0.548 * sign, 0.169, 0.033],
        [2.241, 0.045, 0.775 * sign, 0.128, 0.026],
        [2.368, 0.056, 0.932 * sign, 0.061, 0.014],
        [2.437, 0.058, 0.987 * sign, 0.002, 0.003],
      ],
      32,
      14,
      1,
    );
  }
  return mergeGeometries(parts);
}

const vertexShader = `
  attribute float kind;
  uniform float uTime, offset;
  varying vec3 vNormal, vLocal, vWorld;
  varying float vPart;
  void main(){
    vec3 p = position;
    float tail = max(0.,p.x+0.32);
    float a = uTime*4.48 + offset - p.x*1.13;
    float swing = 0.034+0.075*tail*tail;
    float slope = 0.15*tail*sin(a)-swing*1.13*cos(a);
    p.y += swing*sin(a);
    p.x -= slope*position.y;
    p.z += 0.044*tail*sin(a*0.53);
    vec3 n = normal;
    n.xy = mat2(1.,slope,-slope,1.)*n.xy;
    vNormal = mat3(modelMatrix)*n;
    vLocal = position;
    vWorld = (modelMatrix*vec4(p,1.)).xyz;
    vPart = kind;
    gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
  }
`;

const fragmentShader =
  waterLight +
  `
  uniform int uBiome;
  varying float vPart;
  void main(){
    vec3 n = normalize(vNormal);
    vec3 V = normalize(cameraPosition-vWorld);
    if (dot(n,V)<0.) n=-n;
    float x = vLocal.x;
    float y = vLocal.y;
    float z = abs(vLocal.z);
    float up = dot(n,normalize(vec3(-0.22,1.,0.24)));
    float rim = pow(1.0-clamp(dot(n,V),0.,1.),3.);
    vec3 side = vec3(0.37,0.53,0.62);
    vec3 back = vec3(0.066,0.158,0.22);
    vec3 cream = vec3(0.81,0.84,0.80);
    float mantle = y - 0.204 + 0.086*cos(x*2.+0.58)+0.11*smoothstep(0.25,1.88,x);
    float edge = -0.17 + 0.044 * sin(x*2.9) + 0.064 * smoothstep(0.1,1.81,x);
    vec3 skin = mix(side,back,smoothstep(-0.085,0.14,mantle));
    skin = mix(cream,skin,smoothstep(edge-0.085,edge+0.038,y));
    if (vPart>0.5) {
      skin = mix(back,side,0.39-0.21*n.y);
    } else {
      float stripe = abs(y+0.098+0.32*(x+1.7));
      skin = mix(skin,back,0.74*(1.-smoothstep(0.004,0.045,stripe))*smoothstep(-1.95,-1.76,x));
      float mouth = y + 0.09 - 0.07*smoothstep(-2.44,-2.13,x) + 0.008*sin(16.*x);
      float muzzle = 1.-smoothstep(-2.19,-1.95,x);
      skin = mix(skin,cream,muzzle*(1.-smoothstep(-0.04,0.,mouth)));
      skin = mix(skin,vec3(0.022,0.047,0.062),muzzle*(1.-smoothstep(0.004,0.016,abs(mouth))));
      vec2 eye = vec2(x+1.867,y+0.047);
      skin *= 0.31 + 0.69*smoothstep(0.042,0.126,length(eye*vec2(0.7,1.)));
      skin = mix(skin,vec3(0.004,0.012,0.018),1.-smoothstep(0.024,0.034,length(eye)));
      skin += 0.92*(1.-smoothstep(0.003,0.011,length(eye+vec2(0.012,-0.01))));
      float hole = length(vec2((x+1.76)*0.78,z));
      skin *= 1.-0.78*(1.-smoothstep(0.03,0.06,hole))*step(0.24,y);
    }
    float flecks = sunflecks(vWorld);
    float sheen = pow(max(0.,reflect(-V,n).y),9.);
    vec3 col = skin*(0.74+0.35*up + 0.22*flecks);
    col += vec3(0.52,0.84,0.94)*(rim*0.65+sheen*(0.13+0.14*flecks));
    if (uBiome==1) col *= vec3(1.,0.85,0.62);
    if (uBiome==2) col = col*vec3(0.49,0.68,0.91)+rim*vec3(0.,0.36,0.76);
    vec3 haze = uBiome==2?vec3(0.,0.064,0.16):uBiome==1?vec3(0.04,0.23,0.24):vec3(0.013,0.34,0.57);
    gl_FragColor = vec4(mix(col,haze,0.62*(1.-smoothstep(-11.,9.,vWorld.z))),1.);
  }
`;

export function dolphins(scene, uniforms) {
  const geometry = dolphin();
  const pod = [0, 1].map((i) => {
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        side: THREE.DoubleSide,
        uniforms: { ...uniforms, offset: { value: i * 2.4 } },
      }),
    );
    scene.add(mesh);
    return mesh;
  });
  let age = 100,
    direction = -1,
    returning = false;

  function call() {
    if (age < 15) {
      returning = age > 3;
      return;
    }
    direction *= -1;
    age = 0;
    returning = false;
  }

  function update(dt, width, repel) {
    age += dt;
    if (age >= 15 && returning) call();
    const scale = THREE.MathUtils.clamp(width / 10.5, 0.5, 1.24);
    const span = width + scale * 3.85;
    for (let i = 0; i < pod.length; i++) {
      const dolphin = pod[i];
      const progress = (age - i * 1.1) / 13.7;
      dolphin.visible = progress >= 0 && progress <= 1;
      if (!dolphin.visible) continue;
      const arch = PI * progress;
      const wave = 3.4 * arch + 0.39 * i;
      const dy = 1.64 * 3.4 * PI * cos(wave);
      const dz = 3.7 * PI * cos(arch);
      dolphin.position.set(
        direction * span * (1 - 2 * progress),
        1.64 * sin(wave) + (i ? -1.24 : 1.22),
        3.24 + 3.7 * sin(arch) - i * 1.75,
      );
      const roll = i ? 2 * PI * THREE.MathUtils.smoothstep(progress, 0.35, 0.63) : 0;
      dolphin.rotation.set(
        -0.24 + 0.26 * sin(wave + i * 1.2) + roll,
        (direction > 0 ? 0 : PI) + Math.atan2(dz, 2 * span),
        -Math.atan2(dy, Math.hypot(2 * span, dz)),
        "YXZ",
      );
      dolphin.scale.setScalar(scale * (i ? 0.79 : 1.08));
      dolphin.updateMatrixWorld();
      for (let j = -1.8; j <= 1.8; j += 0.9) repel(dolphin, j, 0, 0, j < 1 ? 1.55 : 1);
    }
    return THREE.MathUtils.smoothstep(age, 0.3, 3.2) * (1 - THREE.MathUtils.smoothstep(age, 10.2, 14.6));
  }

  return {
    call,
    update,
    together: (inFrame) => pod.every((d) => d.visible && inFrame(d.position, 0.79)),
    reset() {
      age = 100;
      returning = false;
    },
  };
}
