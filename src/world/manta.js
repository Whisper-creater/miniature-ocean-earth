import * as THREE from "three";
import { loft, organ, waterLight } from "./anatomy.js";

const vertexShader = `
uniform float uTime, uPhase;
varying vec3 vNormal;
varying vec3 vLocal;
varying vec3 vWorld;
varying float vTop;
void main(){
  vec3 p = position;
  float z = abs(p.z);
  float beat = uTime*1.49 - z*0.43 - p.x*0.38 + uPhase;
  float amp = 0.125 * pow(z,1.73);
  float slope = sign(p.z)*(0.216*pow(z,0.73)*sin(beat) - 0.43*amp*cos(beat));
  p.y += amp*sin(beat);
  p.z *= 1. - 0.119 * smoothstep(1.,5.6,z) * sin(beat)*sin(beat);
  p.z += 0.035 * pow(max(0.,p.x-1.4),1.7) * sin(1.35*uTime-1.2*p.x);
  vec3 n = normal;
  // Blend the matching sides of the shoulder and the wing root before
  // applying the slope. Their separate lofts share the same surface light.
  float join = smoothstep(0.39,0.85,z)*(1.-smoothstep(1.05,1.62,z));
  join *= smoothstep(-1.65,-1.19,p.x)*(1.-smoothstep(0.05,0.78,p.x));
  n.xz *= 1.-0.82*join;
  n.z -= n.y*slope;
  n.x += n.y * 0.38*amp*cos(beat);
  vNormal = mat3(modelMatrix)*normalize(n);
  vLocal = position;
  vTop = normal.y * sign(position.z);
  vWorld = (modelMatrix*vec4(p,1.)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld,1.);
}`;

const fragmentShader =
  waterLight +
  `
uniform int part;
varying float vTop;
void main(){
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  if(dot(n,v)<0.) n = -n;
  vec3 p = vLocal;
  float z = abs(p.z);
  float mark = 0.96 + 0.23*p.x + 0.048*cos(p.x*6.) + 0.014*sin(36.*p.x+z*12.);
  float shoulder = smoothstep(mark-0.07,mark+0.09,z)*(1.-smoothstep(1.04,1.8,z+0.54*p.x));
  shoulder *= smoothstep(-1.63,-1.36,p.x)*(1.-smoothstep(-0.21,0.66,p.x));
  float fleck = hash(floor(p.xz*88.));
  vec3 skin = mix(vec3(0.032,0.084,0.112),vec3(0.55,0.69,0.66),shoulder);
  float undersideMask = part == 2 ? 1.-smoothstep(-0.54,0.08,vTop) : 1.-smoothstep(-0.15,0.,p.y);
  float white = undersideMask * (1. - smoothstep(2.3,5.1,z));
  white *= 1.-smoothstep(1.,1.84,p.x);
  float gills = (1.-smoothstep(0.06,0.21,abs(fract(5.2*(p.x+1.39+z*z*0.29))-0.5)));
  gills *= step(-1.39,p.x+z*z*0.29)*step(p.x+z*z*0.29,-0.43)*smoothstep(0.06,0.21,z)*(1.-smoothstep(0.62,0.78,z));
  vec2 freckle = vec2(6.1*p.x,5.7*p.z);
  vec2 site = floor(freckle);
  vec2 centre = vec2(hash(site),hash(site-24.1))*0.65+0.18;
  float r = length(fract(freckle)-centre);
  float spots = (1.-smoothstep(0.08,0.18,r))*smoothstep(0.57,0.94,hash(site+12.4));
  spots *= (1.-smoothstep(0.26,1.35,z)) * smoothstep(-1.37,-0.47,p.x);
  vec3 underside = vec3(0.79,0.88,0.82)*(1.-0.65*gills-0.75*spots);
  if(part != 1) skin = mix(skin,underside,white);
  if(part == 1) skin = vec3(0.008,0.022,0.031);
  float ribs = pow(0.5+0.5*sin(z*22.-p.x*5.6),5.)*smoothstep(0.8,2.5,z);
  skin += 0.032*(fleck-0.5) + 0.014*ribs;
  vec3 light = normalize(vec3(-0.64,1.,-0.2));
  float sun = sunflecks(vWorld);
  float illum = 0.56 + 0.18*sunshafts(vWorld,-0.62) + 0.31*dot(light,n) + 0.26*sun*max(0.,n.y);
  float shine = pow(max(0.,reflect(-v,n).y),6.);
  float rim = pow(1.-clamp(dot(v,n),0.,1.),4.);
  vec3 gold = vec3(0.99,0.79,0.4);
  vec3 col = skin * illum + (0.105*shine + 0.31*rim)*gold + vec3(0.012,0.034,0.047);
  col += (0.033+0.069*sun) * max(0.,n.y) * gold;
  col = mix(col,vec3(0.005,0.265,0.27),0.8*(1.-smoothstep(-14.,6.,vWorld.z)));
  gl_FragColor = vec4(col,1.);
}`;

export function makeManta(uniforms, phase) {
  const node = new THREE.Group();
  const [skin, dark, fin] = [0, 1, 2].map(
    (part) =>
      new THREE.ShaderMaterial({
        uniforms: { ...uniforms, uPhase: { value: phase }, part: { value: part } },
        vertexShader,
        fragmentShader,
        side: THREE.DoubleSide,
      }),
  );
  organ(
    node,
    loft(
      "x",
      [
        [-2.01, 0.02, 0, 0.027, 0.47],
        [-1.91, 0.012, 0, 0.221, 0.82],
        [-1.55, 0, 0, 0.398, 1.09],
        [-0.8, 0.016, 0, 0.486, 1.19],
        [0, 0.09, 0, 0.363, 0.936],
        [0.91, 0.09, 0, 0.169, 0.562],
        [1.75, 0.027, 0, 0.076, 0.16],
        [2.01, 0, 0, 0.03, 0.04],
        [6.12, -0.208, 0, 0.009, 0.008],
      ],
      96,
      36,
    ),
    skin,
  );
  for (const k of [-1, 1]) {
    const wing = [
      [-0.335, 0, 0.35, 1.434, 0.285],
      [-0.413, 0, 0.97, 1.258, 0.25],
      [-0.299, 0, 1.62, 1.242, 0.191],
      [0.0, -0.056, 2.47, 1.038, 0.142],
      [0.336, -0.08, 3.41, 0.82, 0.089],
      [0.851, -0.121, 4.35, 0.539, 0.063],
      [1.295, -0.085, 5.03, 0.287, 0.041],
      [1.794, 0.032, 5.63, 0.009, 0.006],
    ].map(([x, y, z, a, b]) => [x, y, z * k, a, b]);
    organ(node, loft("z", wing, 64, 32), fin);
    organ(
      node,
      loft(
        "x",
        [
          [-2.72, -0.23, k * 0.554, 0.012, 0.028],
          [-2.56, -0.152, k * 0.72, 0.091, 0.166],
          [-2.25, 0.025, k * 0.817, 0.163, 0.097],
          [-1.91, 0.095, k * 0.832, 0.234, 0.14],
          [-1.66, 0.08, k * 0.738, 0.067, 0.139],
        ],
        28,
        20,
      ),
      skin,
    );
    organ(node, new THREE.SphereGeometry(0.093, 18, 12).translate(-1.724, 0.06, k * 0.989), dark);
  }
  organ(
    node,
    loft(
      "y",
      [
        [1.02, 0, 0, 0.128, 0.56],
        [1.13, 0.26, 0, 0.083, 0.32],
        [1.28, 0.5, 0, 0.043, 0.146],
        [1.43, 0.596, 0, 0.002, 0.004],
      ],
      24,
      20,
    ),
    skin,
  );
  organ(node, new THREE.SphereGeometry(1, 32, 16).scale(0.083, 0.082, 0.648).translate(-1.997, -0.042, 0), dark);
  return node;
}
