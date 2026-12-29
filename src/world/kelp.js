import * as THREE from "three";
import { createRandom } from "../random.js";
import { height } from "./bathymetry.js";
import { optics, current, pressure } from "./optics.js";
import { sunLight } from "./anatomy.js";

const { PI, sin, cos, max, min, sqrt } = Math;
const tau = 2 * PI;

// One strip mesh for the meadow, one for the kelp forest. Each vertex
// stores the compliance of the stalk and of its own blade separately.
export function fronds(forest, bed) {
  const random = createRandom(forest ? 31879 : 8779);
  const points = [],
    attrs = [],
    uv = [],
    triangles = [],
    stations = [];
  const between = (a, b) => a + (b - a) * random();
  let station = 0;
  function vertex(x, y, z, u, v, stem, leaf, tint, phase) {
    points.push(x, y, z);
    uv.push(u, v);
    attrs.push(stem, leaf, tint, phase);
    if (forest) stations.push(station);
  }

  function blade(x, y, z, angle, L, w, reach, stem, tint, segments) {
    const dirX = cos(angle),
      dirZ = sin(angle);
    const twist = between(-1.67, 1.67),
      angle0 = between(-1.49, 1.49);
    const phase = random() * tau;
    const sag = forest ? between(0.16, 0.68) : between(0.14, 0.4);
    const wave = between(4.2, 9.7);
    const roll = between(0.07, 0.26);
    const taper = between(0.64, 1.37);
    for (let j = 0; j <= segments; j++) {
      const v = j / segments;
      const spread = L * reach * (forest ? v : v * v);
      const sway = L * roll * v * (sin(phase + v * wave) * 0.35 + 0.45);
      const px = x + dirX * spread + dirZ * sway;
      const pz = z + dirZ * spread - dirX * sway;
      const py = y + L * v * (forest ? 0.87 - v * sag + 0.063 * sin(wave * v + phase) : 1 - sag * v);
      const curl = angle0 + v * twist + 0.56 * sin(phase + wave * v);
      const edge = forest ? 0.86 + 0.087 * sin(j * 2.8 + phase) + 0.091 * cos(j * 1.23) : 1;
      const wide =
        w *
        (forest
          ? Math.pow(max(0, sin(v * PI)), 0.64) + 0.018
          : 0.31 + 0.71 * min(1, v * 5) - Math.pow(v, 2.31 * taper)) *
        edge;
      const bend = L * v * v * (forest ? 0.173 : 0.31);
      const up = (forest ? 0.87 : 1) - 2 * sag * v;
      const along = forest ? reach : 2 * reach * v;
      const norm = 1 / sqrt(up * up + along * along);
      for (const side of [-1, 1]) {
        const r = side * wide;
        // Transport the blade's width across the tangent. Corrugated
        // margins curl as the blade turns, without flipping through it.
        const cross = r * cos(curl),
          rise = r * sin(curl) * norm;
        const margin = forest ? 0.144 * w * sin(35 * v + phase + side * 1.23) : 0;
        vertex(
          px + cross * dirZ - rise * up * dirX,
          py + rise * along + margin,
          pz - cross * dirX - rise * up * dirZ,
          side,
          v,
          stem,
          bend,
          tint,
          phase,
        );
      }
      if (j > 0) {
        const i = points.length / 3 - 2;
        triangles.push(i - 2, i - 1, i, i, i - 1, i + 1);
      }
    }
  }

  function tuft(x, z, length, count) {
    const tint = random();
    let planted = 0;
    for (let i = 0; i < count; i++) {
      const angle = random() * tau;
      const r = 0.21 * length * random();
      const px = x + r * cos(angle),
        pz = z + r * sin(angle);
      const y = bed.contact.surface(px, pz);
      // Leave exposed rock crowns for the colonies. Each grass blade
      // attaches to its own sample instead of sharing one flat base.
      if (y - height(px, pz) > 0.34) continue;
      planted++;
      blade(
        px,
        y - 0.21,
        pz,
        angle,
        length * between(0.66, 1.32),
        length * between(0.027, 0.069),
        between(0.12, 0.75),
        0,
        tint + 0.21 * random(),
        length > 1.35 ? 9 : 5,
      );
    }
    if (planted) bed.contact.darken(x, z, length * 0.69, length * 0.54, 0.76 * min(1, planted / 6));
  }

  function kelp(x, z, H, near) {
    const root = bed.contact.surface(x, z) - 0.23,
      span = H - root;
    const phase = tau * random(),
      kinks = between(6, 10);
    const lean = between(-1.76, 1.16),
      thickness = between(0.039, 0.069);
    const n = near ? 31 : 15,
      sides = near ? 5 : 3;
    const color = between(0.07, 0.87);
    let previous;
    let angle = phase;
    for (let j = 0; j <= n; j++) {
      const f = j / n;
      const py = root + f * span;
      const px = x + f * lean + 0.89 * f * sin(kinks * f + phase);
      const pz = z + 0.52 * f * cos(f * 7 + phase * 0.76);
      const r = thickness * (1 - 0.71 * f);
      const stem = span * 0.1 * f * (0.6 + 0.4 * f);
      station = 0.24 * x + 0.26 * z - 0.24 * py;
      const start = points.length / 3;
      for (let i = 0; i < sides; i++) {
        const a = (i * tau) / sides;
        vertex(px + r * cos(a), py, pz + r * sin(a), 0, f, stem, 0, color, phase);
        if (j !== 0) {
          const b = (i + 1) % sides;
          triangles.push(previous + i, start + i, start + b, previous + i, start + b, previous + b);
        }
      }
      previous = start;
      if (f < 0.068 || random() < 0.12) continue;
      angle += between(1.9, 3.25);
      const length = between(1.84, 3.69) * (0.71 + 0.51 * sin(f * 2.68));
      const wide = length * between(0.044, 0.091);
      // Swollen floats at the base of mature blades.
      if (near) {
        const first = points.length / 3;
        for (let k = 0; k < 3; k++) {
          const r = wide * (k === 1 ? 0.42 : 0.136);
          for (let l = 0; l < 5; l++) {
            const a = (l * tau) / 5;
            vertex(
              px + r * cos(a) + k * wide * 0.34 * cos(angle),
              py + k * wide * 0.38,
              pz + r * sin(a) + k * wide * 0.34 * sin(angle),
              0,
              0.7,
              stem,
              0,
              color + 0.22,
              phase,
            );
            if (k) {
              const m = first + k * 5 + l,
                b = first + k * 5 + ((l + 1) % 5);
              triangles.push(m - 5, m, b, m - 5, b, b - 5);
            }
          }
        }
      }
      blade(px, py, pz, angle, length, wide, between(0.58, 1.03), stem, color + random() * 0.31, near ? 21 : 9);
    }
    bed.contact.darken(x, z, 0.92, 0.87, 0.79);
  }

  for (const s of [-1, 1]) {
    if (forest) {
      for (let i = 0; i < 19; i++) {
        const z = between(-41, -14);
        kelp(s * between(0.31, 0.691) * (24 - z), z, between(0.89, 11.14), false);
      }
      for (let i = 0; i < 8; i++) {
        const z = between(-13.9, -6.9);
        kelp(s * between(0.467, 0.69) * (24 - z), z, between(1.83, 11.26), false);
      }
      continue;
    }
    // Irregular tufts along the margins of the channel, with a few small
    // grazing patches on the sand. Roots sit below the sampled surface.
    for (let i = 0; i < 77; i++) {
      const z = -4.44 - 18 * random() ** 1.9;
      const x = s * between(0.166, 0.645) * (24 - z);
      const length = between(0.87, 2.65) * min(1, Math.abs(x) * 0.094);
      tuft(x, z, length, z > -12 ? 14 : 6);
    }
    for (let i = 0; i < 11; i++) {
      const z = between(-12, -6.3),
        x = s * between(1.71, 9);
      tuft(x, z, between(0.5, 1.31), 9);
    }
    for (let i = 0; i < 12; i++) {
      tuft(s * between(8.2, 16.3), between(-6.8, -4.7), between(1.51, 2.68), 13);
    }
  }
  if (forest) {
    for (const [x, z, h] of [
      [-19.3, -6.9, 10.8],
      [-18.4, -8.4, 6.78],
      [-17.1, -7.9, 3.14],
      [17.4, -7.6, 10.98],
      [19.9, -7.4, 8.87],
      [16.4, -8.6, 5.1],
      [20.2, -9.8, 10.6],
      [18.1, -8, 8.54],
    ])
      kelp(x, z, h, true);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("flex", new THREE.Float32BufferAttribute(attrs, 4));
  if (forest) g.setAttribute("station", new THREE.Float32BufferAttribute(stations, 1));
  g.setIndex(triangles);
  g.computeVertexNormals();
  return g;
}

const vertexShader =
  optics +
  sunLight +
  current +
  pressure +
  `
  attribute vec4 flex;
#ifdef FOREST
  attribute float station;
#endif
  centroid varying vec4 vLeaf;
  centroid varying vec3 vLit;
  varying vec3 vMist;
  varying float vTrans;
  void main(){
    vec3 p=bank(position);
    float fit=uAspect*.5625;
    float t=uTime;
    float water=surge(position,t);
    float flutter=sin(2.37*t+flex.w-4.47*uv.y+water);
    float swing=water+.23*flutter;
#ifdef FOREST
    water=-.24+.69*sin(.91*t+station)+.26*sin(1.48*t+station*1.62);
#endif
    vec2 wake=disturbance(p);
    water+=.47*wake.x;
    swing+=1.42*wake.x;
    swing=1.56*sin(clamp(swing*.68,-1.55,1.55));
    // The same stem displacement is applied at a frond's attachment
    // point. Its independent, faster curl vanishes exactly at that joint.
    float push=flex.x*water+flex.y*swing;
    p.x+=push*min(fit,1.18);
    p.y+=flex.y*(.22*flutter-.26*swing*swing);
    p.z+=.23*push+.27*flex.y*flutter;
    vec3 n=normalize(normal+vec3(0.,-.45*flex.y*swing*normal.x,.06*push));
    vec4 eye=viewMatrix*vec4(p,1.);
    vec2 ray=lens(eye.xyz);
    float depth=max(0.,-p.z-6.);
    vTrans=exp(-depth*.06);
    vMist=waterColor(ray);
    float key=abs(dot(n,normalize(vec3(uSun.x,1.,uSun.y))));
    float shaft=sunshafts(p,uSun.x);
    float m=flex.z;
    vec3 lit;
    if(uBiome==1){
      lit=mix(vec3(.064,.184,.107),vec3(.51,.329,.077),m);
    }else if(uBiome==2){
      lit=mix(vec3(.0,.18,.23),vec3(.115,.116,.295),m);
      lit+=vec3(.05,.74,1.02)*wake.y;
    }else{
      lit=mix(vec3(.015,.405,.343),vec3(.4,.563,.124),m);
    }
    float rim=1.-abs(dot(normalize(eye.xyz),n));
    float exposure=(.31+.69*key)*(.54+.75*shaft);
    float irradiance=exp(-.04*(10.8-p.y));
#ifdef FOREST
    float back=exp(-3.1*pow(abs(ray.x-sunX()),2.))*smoothstep(-4.,12.,p.y);
    lit+=vec3(.36,.187,.015)*back;
    exposure*=.42+.43*uv.y;
#else
    exposure*=.14+1.05*uv.y;
#endif
    vLit=lit*exposure*(.52+irradiance)+lit*.17*rim*rim;
    vLeaf=vec4(uv,flex.w,water);
    gl_Position=projectionMatrix*eye;
  }
`;
const fragmentShader = `
  uniform sampler2D uStone;
  centroid varying vec4 vLeaf;
  centroid varying vec3 vLit;
  varying vec3 vMist;
  varying float vTrans;
  void main(){
    float mid=min(abs(vLeaf.x),1.);
    float rib=.88+.27*mid+.26*(1.-smoothstep(.0,.081,mid));
    float grain=cos(23.4*vLeaf.x+.56*sin(vLeaf.y*18.+vLeaf.z));
    vec3 pores=texture2D(uStone,vLeaf.xy*vec2(.053,.48)+vLeaf.z).rgb;
    vec3 color=vLit*(rib+.037*grain+.52*(pores.b-.46)+.47*(pores.r-.5));
    color+=vLit*vec3(.26,.18,.053)*smoothstep(.91,1.,mid);
    gl_FragColor=vec4(mix(vMist,color+vec3(.003,.014,.027),vTrans),1.);
  }
`;

export function createGarden(scene, uniforms, bed) {
  function plant(forest) {
    const plants = new THREE.Mesh(
      fronds(forest, bed),
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader,
        fragmentShader,
        side: THREE.DoubleSide,
        defines: forest ? { FOREST: 1 } : {},
      }),
    );
    plants.frustumCulled = false;
    plants.name = forest ? "kelp" : "eelgrass";
    plants.renderOrder = 2;
    scene.add(plants);
    return plants;
  }
  plant(false);
  return plant(true);
}
