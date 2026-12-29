import * as THREE from "three";
import { createRandom } from "../random.js";
import { optics, pressure } from "./optics.js";
import { sunLight } from "./anatomy.js";
import acropora from "../media/acropora.json" with { type: "json" };

const { cos, sin, PI, min, max, abs } = Math;
const tau = PI * 2;

// The colonies are built on the crowns of the actual rock mesh. All their
// branches, folded shelves and tubes share one indexed draw.
export function colonies(bed) {
  const random = createRandom(8901);
  const range = (lo, hi) => lo + (hi - lo) * random();
  const points = [],
    hues = [],
    indices = [],
    polyps = [],
    close = [],
    wide = [];
  function ring(n, previous, shape) {
    const start = points.length / 3;
    for (let j = 0; j < n; j++) {
      shape((tau * j) / n);
      if (previous >= 0) {
        const k = (j + 1) % n;
        indices.push(previous + j, start + j, start + k, previous + j, start + k, previous + k);
      }
    }
    return start;
  }
  function emit(x, y, z, colour, shade) {
    points.push(x, y, z);
    hues.push(colour[0] * shade, colour[1] * shade, colour[2] * shade);
  }
  function antlers(x, y, z, w, tint) {
    const theta = range(0, tau),
      ax = cos(theta),
      az = sin(theta);
    const reach = range(0.8, 1.21) * w,
      lift = range(0.61, 1.14) * w;
    const [r, g, b] = tint < 0.39 ? [0.24, 0.56, 0.534] : tint < 0.66 ? [0.57, 0.394, 0.186] : [0.64, 0.294, 0.183];
    function copy(model, faces, illuminate) {
      const start = points.length / 3;
      const { vertices } = model;
      for (let i = 0; i < vertices.length; i += 4) {
        const u = vertices[i] * 0.001,
          v = vertices[i + 1] * 0.001,
          d = vertices[i + 2] * 0.001;
        const ao = vertices[i + 3] / 255;
        const px = x + reach * (u * ax - d * az),
          py = y + lift * (v - 0.173),
          pz = z + w * (u * az + d * ax);
        const light = (0.34 + 0.83 * ao) * (0.53 + 0.62 * v);
        const tip = 0.58 * Math.max(0, (ao - 0.61) * 2.55) * v;
        points.push(px, py, pz);
        hues.push((r + tip) * light, (g + 0.86 * tip) * light, (b + 0.62 * tip) * light);
        if (illuminate && ao > 0.83 && random() > 0.84) polyps.push(px, py, pz);
      }
      for (const i of model.indices) faces.push(start + i);
    }
    if (z > -6.6 && w > 1.39) {
      copy(acropora[0], close, true);
      copy(acropora[1], wide, false);
    } else copy(acropora[1], indices, true);
  }
  function fan(x, y, z, size, angle, tint, order) {
    const dx = cos(angle),
      dz = sin(angle);
    const axis = range(-0.27, 0.27);
    const colour = tint < 0.5 ? [0.94, 0.47, 0.136] : [0.89, 0.278, 0.143];
    function grow(x, y, z, a, len, radius, level) {
      const phi = a + range(-0.16, 0.16);
      const reach = sin(phi) * len;
      const tx = x + dx * reach;
      const ty = y + len * cos(phi);
      const tz = z + dz * reach + len * range(-0.33, 0.33);
      const wide = level > 3 ? 4 : 3;
      const v = level / order;
      const end = radius * (level ? 0.83 : 0.67);
      const nx = cos(phi),
        ny = -sin(phi);
      const side = (theta, px, py, pz, w, h) => {
        const u = w * cos(theta),
          v = w * sin(theta);
        emit(px + dx * nx * u - dz * v, py + ny * u, pz + dz * nx * u + dx * v, colour, h);
      };
      const base = ring(wide, -1, (t) => side(t, x, y - radius * 0.48, z, radius, 1.14 - 0.23 * v));
      ring(wide, base, (t) => side(t, tx, ty, tz, end, level ? 1.36 - 0.33 * v : 1.87));
      if (!level) {
        if (random() > 0.68) polyps.push(tx, ty, tz);
        return;
      }
      const split = range(0.23, 0.68);
      const main = phi * range(0.57, 0.96);
      for (const sign of [-1, 1]) {
        grow(tx, ty, tz, main + split * sign, len * range(0.73, 0.96), radius * range(0.7, 0.88), level - 1);
      }
      if (level >= 3 && random() < 0.76) grow(tx, ty, tz, main + 0.05, len * 0.75, radius * 0.64, level - 1);
    }
    grow(x, y - 0.17, z, axis, size * 0.212, 0.024 * size, order);
  }
  function table(x, y, z, w, tint) {
    const n = w > 1.24 ? 32 : 17;
    const col = tint < 0.37 ? [0.167, 0.57, 0.505] : tint < 0.79 ? [0.5, 0.58, 0.34] : [0.71, 0.345, 0.182];
    const a = range(0, tau),
      wave = range(0.035, 0.11),
      tilt = range(-0.16, 0.16);
    const radii = Array.from({ length: n }, () => range(0.91, 1.08));
    let previous = -1;
    for (const [r, h, shade] of [
      [0.18, -0.29, 0.14],
      [0.23, 0.06, 0.38],
      [0.67, 0.13, 0.52],
      [1, 0.2, 0.97],
      [0.97, 0.25, 1.12],
      [0.78, 0.21, 0.84],
      [0.35, 0.17, 0.86],
      [0.008, 0.18, 0.63],
    ]) {
      let j = 0;
      previous = ring(n, previous, (theta) => {
        const ripple = sin(theta * 5 + a) + 0.67 * cos(theta * 11 - a);
        const edge = r * w * (1 + wave * ripple) * radii[j++];
        const px = x + edge * cos(theta),
          pz = z + edge * sin(theta);
        const py = y + w * h + edge * (tilt * cos(theta) + 0.041 * ripple + 0.093 * sin(theta * 2 + a));
        emit(px, py, pz, col, shade * range(0.73, 1.32));
        if (r === 0.97 && random() > 0.54) polyps.push(px, py, pz);
      });
    }
  }
  function sponge(x, y, z, w) {
    const count = 4 + Math.floor(random() * 5);
    const col = random() > 0.43 ? [0.88, 0.31, 0.088] : [0.72, 0.13, 0.27];
    for (let k = 0; k < count; k++) {
      const a = k * 2.39,
        r = w * range(0.071, 0.151);
      const reach = w * range(0.15, 0.52),
        h = w * range(0.45, 1.21);
      let previous = -1;
      for (const [v, rho, l] of [
        [-0.39, 0.5, 0.24],
        [0.49, 1, 0.69],
        [0.93, 0.86, 1],
        [1, 0.94, 1.34],
        [0.97, 0.69, 0.82],
        [0.68, 0.49, 0.1],
        [0.61, 0.01, 0.04],
      ]) {
        const drift = reach * (v * v * 0.57 + 0.44);
        const px = x + drift * cos(a),
          pz = z + drift * sin(a),
          py = y + v * h;
        previous = ring(8, previous, (theta) => {
          emit(px + r * rho * cos(theta), py + 0.18 * r * sin(3 * theta + a), pz + r * rho * sin(theta), col, l);
        });
        if (v === 1) polyps.push(px, py, pz);
      }
    }
  }
  // Place larger fans on exposed rims and the plates on the lower terraces.
  const fans = new Set([24, 27, 39, 52, 64]);
  const staghorns = new Set([2, 9, 11, 19, 26, 28, 32, 34, 44, 54, 58, 62, 65, 72]);
  for (let i = 0; i < bed.perches.length; i++) {
    const [x, y, z, w] = bed.perches[i];
    if (abs(x) > (24 - z) * 0.699) continue;
    const tint = random();
    if (staghorns.has(i)) {
      antlers(x, y, z, min(1.85, w * 1.16), tint);
    } else if (fans.has(i)) {
      const size = min(3.62, w * 1.95);
      fan(x, y, z, size, range(-0.36, 0.36), tint, i === 27 || i === 52 ? 6 : 5);
    } else if (w > 1.35 || (tint < 0.36 && z < -13)) {
      table(x, y, z, min(2.36, w * 0.83), tint);
      if (w > 1.7 && z > -12) {
        table(x - Math.sign(x) * w * 0.52, y - 0.16 * w, z + 0.38 * w, 0.55 * w, tint);
      }
    } else if (z > -14 && tint < 0.59) {
      sponge(x, y, z, min(w * 0.86, 1.1));
    } else if (z < -12) table(x, y, z, w * 0.86, tint);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute("colour", new THREE.Float32BufferAttribute(hues, 3));
  // Only one version of the foreground colonies is drawn. Repointing the
  // range doesn't upload or rebuild geometry during a zoom.
  geometry.setIndex(close.concat(indices, wide));
  geometry.computeVertexNormals();
  const lights = new THREE.BufferGeometry();
  lights.setAttribute("position", new THREE.Float32BufferAttribute(polyps, 3));
  function focus(detail) {
    geometry.setDrawRange(detail ? 0 : close.length, indices.length + (detail ? close.length : wide.length));
  }
  focus(false);
  return { geometry, lights, focus };
}

const vertexShader =
  optics +
  sunLight +
  pressure +
  `
  attribute vec3 colour;
  varying vec3 vTone;
  varying vec3 vPoint;
  varying vec4 vMist;
  void main(){
    vec3 p=bank(position);
    vec4 eye=viewMatrix*vec4(p,1.);
    vPoint=p;
    float clear=exp(-.076*max(0.,-p.z-5.));
    vMist=vec4(waterColor(lens(eye.xyz)),clear);
    float incidence=dot(normal,normalize(vec3(uSun.x,1.,uSun.y)));
    float sun=sunshafts(p,uSun.x);
    float diffuse=.35+.11*normal.y+.38*max(incidence,0.)+.23*sun;
    vTone=colour*diffuse;
    if(uBiome==2){
      vec3 glow=vec3(.11*colour.r,.31*colour.g+.081*colour.r,.35*colour.b+.39*colour.r);
      vTone=glow*(diffuse+.08+disturbance(p).y*1.13);
    }
    gl_Position=projectionMatrix*eye;
  }
`;

const fragmentShader =
  optics +
  sunLight +
  `
  uniform sampler2D uStone;
  varying vec3 vTone;
  varying vec3 vPoint;
  varying vec4 vMist;
  void main(){
    vec2 uv=vec2(vPoint.x+.64*vPoint.z,vPoint.y-vPoint.z*.71);
    vec3 rough=texture2D(uStone,uv*.28).rgb;
    vec3 col=vTone*(.34+rough.b*1.24+.86*(rough.g-.5));
    if(uBiome!=2){
      float pore=texture2D(uStone,uv.yx*.83+.15*rough.gb).r;
      float flecks=sunflecks(vPoint);
      col+=vTone*(flecks*.36+(pore-.47)*.83);
      col+=vec3(.18,.26,.26)*smoothstep(.56,.84,pore)*smoothstep(.34,.71,rough.b);
    }
    col+=vec3(.003,.03,.052)*(uBiome==2?.46:1.);
    gl_FragColor=vec4(mix(vMist.rgb,col,vMist.a),1.);
  }
`;

export function createCoral(scene, uniforms, bed) {
  const { geometry, lights, focus } = colonies(bed);
  bed.contact.cast(geometry, 0);
  bed.contact.cast(geometry, 3);
  const reef = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      side: THREE.DoubleSide,
    }),
  );
  reef.name = "coral";
  reef.frustumCulled = false;
  reef.renderOrder = 1;
  reef.onBeforeRender = () => focus(uniforms.uPixels.value * uniforms.uZoom.value > 1850);
  scene.add(reef);
  const glints = new THREE.Points(
    lights,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexShader:
        optics +
        pressure +
        `
      uniform float uTime,uZoom,uPixels;
      varying vec3 vTint;
      void main(){
        vec3 p=bank(position);
        vec4 eye=viewMatrix*vec4(p,1.);
        float hue=.5+.5*sin(dot(p,vec3(.92,.35,.74)));
        float wave=disturbance(p).y;
        float phase=dot(p,vec3(3.4,5.1,4.6));
        float spark=pow(.5+.5*sin(uTime*1.21+phase),4.);
        vTint=mix(vec3(.09,.84,1.),vec3(.72,.13,1.),hue)*(.29+.83*spark+.85*wave);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=max(1.65,(.18+.19*spark+.23*wave)*uPixels*uZoom/-eye.z);
      }
    `,
      fragmentShader: `
      varying vec3 vTint;
      void main(){
        vec2 q=gl_PointCoord-.5;
        float d=dot(q,q);
        gl_FragColor=vec4(vTint,.82*exp(-291.*d)+.23*exp(-21.*d));
      }
    `,
    }),
  );
  glints.name = "polyps";
  glints.frustumCulled = false;
  glints.renderOrder = 4;
  scene.add(glints);
  return { reef, glints };
}
