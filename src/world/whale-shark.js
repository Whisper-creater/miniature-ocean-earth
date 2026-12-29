import * as THREE from "three";
import { loft, organ, waterLight } from "./anatomy.js";

// Integrate a bending spine at equal arc-length intervals once per frame.
// The head hardly yaws. The bend travels aft and drives a relatively stiff
// caudal fin. Unlike a simple lateral displacement, this keeps length fixed.
function bendSpine(spine, time) {
  const beat = 1.73 * time + 0.21 * Math.sin(0.54 * time);
  let x = -6,
    z = 0,
    oldCos = 1,
    oldSin = 0;
  for (let i = 0; i <= 48; i++) {
    const along = i * 0.25 - 6;
    const tail = THREE.MathUtils.clamp((along + 2.95) / 7.3, 0, 1);
    const angle = 0.019 * Math.sin(beat + 0.6) + 0.67 * tail * tail * Math.sin(beat - 0.49 * Math.min(along, 4.52));
    const c = Math.cos(angle),
      s = Math.sin(angle);
    if (i) {
      x += (c + oldCos) * 0.125;
      z += (s + oldSin) * 0.125;
    }
    oldCos = c;
    oldSin = s;
    spine[i * 4] = x;
    spine[i * 4 + 1] = z;
    spine[i * 4 + 2] = c;
    spine[i * 4 + 3] = s;
  }
}

const vertexShader = `
uniform float uTime;
uniform vec4 spine[49];
uniform int part;
varying vec3 vNormal;
varying vec3 vLocal;
varying vec3 vWorld;
void main(){
  vec3 p = position;
  float s = clamp((p.x+6.)*4.,0.,47.999);
  int joint = int(s);
  vec4 frame = mix(spine[joint],spine[joint+1],fract(s));
  vec3 n = normal;
  if (part == 0) {
    float jaw = (1.-smoothstep(-5.95,-5.13,p.x)) * (1.-smoothstep(-0.2,-0.05,p.y));
    p.y -= (0.032+0.023*sin(uTime*1.07))*jaw;
  } else if (part == 1) {
    float flex = max(0.,abs(p.z)-0.9);
    float tilt = 0.071*sin(uTime*1.05+sign(p.z)*0.73);
    p.y += flex*flex*tilt;
    n.z -= sign(p.z)*2.*flex*tilt*n.y;
  }
  p.xz = frame.xy + vec2(-frame.w,frame.z)*p.z;
  n.xz = mat2(frame.z,frame.w,-frame.w,frame.z)*n.xz;
  vNormal = mat3(modelMatrix)*n;
  vLocal = position;
  vWorld = (modelMatrix*vec4(p,1.)).xyz;
  gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
}`;

const fragmentShader =
  waterLight +
  `
uniform int part;
float markings(vec2 st, float blur) {
  vec2 cell = floor(st);
  vec2 d = fract(st)-0.5;
  d += 0.46*(vec2(hash(cell),hash(cell.yx-17.5))-0.5);
  float r = 0.074+0.104*hash(cell+4.2);
  d *= vec2(1.+0.29*sin(cell.x*13.1+cell.y),1.09);
  float spot = 1.-smoothstep(r-blur,r+blur,length(d));
  return spot * (0.54+0.46*hash(cell+71.7));
}
void main(){
  vec3 p = vLocal;
  vec3 n = normalize(vNormal);
  vec3 V = normalize(cameraPosition-vWorld);
  if(dot(n,V)<0.) n=-n;
  float x = p.x, y = p.y, z = abs(p.z);
  float face = 1.-smoothstep(-5.74,-3.85,x);
  float height = atan(y-0.024,z+0.018);
  vec2 map = vec2(x, height * (1.-0.55*smoothstep(0.,4.35,x)));
  if(part==1) map=vec2(x,z);
  if(part==2) map=vec2(x,y);

  // Break the spot rows up at the shoulders. A wider, irregular mesh of
  // partially faded bands sits underneath the much smaller pale speckles.
  float u = map.x + 0.037*sin(4.65*map.x-3.1*map.y) + 0.063*sin(4.23*map.y+1.14*map.x);
  float v = map.y + 0.034*sin(x*4.36+2.61*map.y) + 0.013*sin(x*14.82-map.y);
  vec2 st = vec2(4.26*u, 4.83*v);
  st.x += 2.25*min(x+4.2,0.);
  st.y *= 1.+face*0.44;
  float blur = clamp(0.48*length(fwidth(st)),0.026,0.13);
  float spots = markings(st,blur);
  float tiny = markings(st*1.92-11.2,blur*1.35);
  float band = pow(0.5+0.5*cos(8.25*u-0.65*v),22.);
  float mesh = pow(0.5+0.5*sin(16.6*v-0.61*u),18.);
  float dapple = 0.56 + 0.23*sin(u*9.73+v*6.18)+0.21*sin(u*4.81-v*14.);
  float pigment = (0.145*band+0.064*mesh)*dapple + 0.78*spots + 0.225*tiny;
  float fleck = hash(floor(map * 139.)) - 0.5;
  vec3 slate = vec3(0.085,0.172,0.208);
  slate += vec3(0.039,0.054,0.052)*(0.53*sin(x*1.65+v*3.7)+0.46*sin(x*3.14-v*2.5));
  slate += 0.026*dapple + fleck*0.035;
  vec3 skin = mix(slate,vec3(0.8,0.865,0.798),pigment*(1.-0.33*face));
  float ambient=1.;
  if(part==0){
    float contour = -0.435 + 0.07*sin(x*2.14) - 0.059*sin(x*4.53+y) + 0.018*sin(x*26.7+y*10.);
    float ventral = 1.-smoothstep(contour-0.15,contour+0.065,height);
    vec3 pale = vec3(0.61,0.71,0.71) + 0.04*fleck + 0.022*dapple;
    skin = mix(skin,pale,ventral);
    float g = (x+3.895 - 0.075*y + 0.33*y*y)*3.98;
    float f = fract(g)-0.5;
    float slit = smoothstep(-0.54,-0.36,y)*(1.-smoothstep(0.212,0.52-min(5.,g)*0.026,y));
    slit *= step(0.,g)*step(g,5.);
    skin *= 1.-slit*(0.88*exp(-142.*f*f)+0.08);
    skin += 0.065*slit*exp(-91.*(f-0.19)*(f-0.19));
    // Lip, lateral nostril, orbit and contact shadow at the base of the fin.
    float lip = y+0.125-0.043*z*z-0.021*sin((x+5.92)*7.2);
    float front = 1.-smoothstep(-5.79,-5.41,x);
    skin=mix(skin,pale*0.83,front*(1.-smoothstep(0.028,0.076,lip)));
    float open = (1.-smoothstep(-5.96,-5.45,x));
    skin=mix(skin,vec3(0.014,0.043,0.057),front*(1.-smoothstep(0.017*open,0.022+0.038*open,abs(lip))));
    float naris=length(vec2((x+5.72)*0.52,y+0.016));
    skin *= 1.-0.61*(1.-smoothstep(0.012,0.029,naris));
    float eye = length(vec2((x+5.405)*0.77,y+0.022));
    skin *= 0.46+0.54*smoothstep(0.034,0.134,eye);
    skin += vec3(0.17,0.145,0.10)*exp(-120.*abs(eye-0.047));
    float shade = length(vec2((x+1.82)*0.61, (y+0.298)*2.27));
    ambient -= 0.39*exp(-2.64*shade*shade);
  }else if(part==1){
    skin=mix(skin,vec3(0.42,0.54,0.55),smoothstep(-0.12,0.21,-n.y)*0.85);
    ambient = 0.62+0.38*smoothstep(0.81,1.48,z);
  }else if(part==3){
    skin=vec3(0.005,0.021,0.034) + 0.72*pow(max(0.,dot(n,normalize(V+vec3(-0.43,0.72,0.31)))),47.);
  }
  vec3 light=normalize(vec3(-0.2,1.,0.29));
  float up=dot(light,n);
  float rim=pow(1.-clamp(dot(n,V),0.,1.),3.);
  float fresnel=pow(max(0.,reflect(-V,n).y),8.);
  float flecks = sunflecks(vWorld);
  float sun = sunshafts(vWorld,0.42);
  float diffuse = 0.61 + 0.16*sun + 0.34*up + (0.26*sun+0.26*flecks)*max(0.,up+0.1);
  vec3 col = skin*ambient*diffuse;
  col += vec3(0.28,0.64,0.75) * ((0.19+0.095*flecks)*fresnel + 0.39*rim);
  col += vec3(0.009,0.056,0.087);
  vec3 water = vec3(0.012,0.31,0.49) + vec3(0.,0.020,0.022)*vWorld.y;
  float fog=0.74*(1.-smoothstep(-14.,7.,vWorld.z));
  gl_FragColor=vec4(mix(col,water,fog),1.);
}`;

export function makeShark(uniforms) {
  const node = new THREE.Group();
  const spine = new Float32Array(49 * 4);
  node.userData.spine = spine;
  node.userData.swim = (t) => bendSpine(spine, t);
  node.userData.swim(0);
  const skins = [0, 1, 2, 3].map(
    (part) =>
      new THREE.ShaderMaterial({
        uniforms: { ...uniforms, spine: { value: spine }, part: { value: part } },
        vertexShader,
        fragmentShader,
        side: part === 0 || part === 3 ? THREE.FrontSide : THREE.DoubleSide,
      }),
  );
  const body = [
    [-5.985, -0.118, 0, 0.005, 0.008],
    [-5.974, -0.12, 0, 0.104, 0.53],
    [-5.867, -0.119, 0, 0.218, 0.865],
    [-5.61, -0.08, 0, 0.357, 1.038],
    [-5.19, -0.023, 0, 0.474, 1.15],
    [-4.43, -0.009, 0, 0.663, 1.144],
    [-3.89, -0.005, 0, 0.785, 1.117],
    [-3.55, -0.002, 0, 0.842, 1.108],
    [-3.22, 0.003, 0, 0.895, 1.078],
    [-2.94, 0.01, 0, 0.916, 1.045],
    [-2.66, 0.013, 0, 0.931, 1.02],
    [-2.19, 0.02, 0, 0.94, 0.98],
    [-1, 0.055, 0, 0.884, 0.82],
    [0.4, 0.07, 0, 0.768, 0.62],
    [1.4, 0.06, 0, 0.592, 0.45],
    [2.64, 0.05, 0, 0.416, 0.29],
    [3.57, 0.056, 0, 0.276, 0.172],
    [4.28, 0.111, 0, 0.163, 0.12],
    [4.59, 0.16, 0, 0.035, 0.037],
  ];
  const hull = loft("x", body, 191, 68, 0.86);
  const { position } = hull.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    const lateral = Math.cos(((i % 68) / 68) * 2 * Math.PI);
    const mask = THREE.MathUtils.smoothstep(x, -2.38, -0.75) * (1 - THREE.MathUtils.smoothstep(x, 1.35, 3.89));
    const crest =
      Math.exp(-145 * (lateral - 0.6) ** 2) +
      Math.exp(-188 * (lateral - 0.323) ** 2) +
      0.75 * Math.exp(-207 * (lateral - 0.065) ** 2);
    let relief = 0.042 * mask * crest;
    if (x < -2.3 && x > -4.12) {
      const g = (x + 3.895 - 0.075 * y + 0.33 * y * y) * 3.98;
      if (g > 0 && g < 5) {
        const height =
          THREE.MathUtils.smoothstep(y, -0.54, -0.36) * (1 - THREE.MathUtils.smoothstep(y, 0.212, 0.52 - g * 0.026));
        const fold = (g % 1) - 0.5;
        relief += height * (0.017 * Math.exp(-47 * (fold - 0.22) ** 2) - 0.04 * Math.exp(-118 * fold * fold));
      }
    }
    position.setZ(i, z + Math.sign(z) * relief);
  }
  hull.computeVertexNormals();
  organ(node, hull, skins[0]);

  function vertical(stations) {
    organ(
      node,
      loft(
        "y",
        stations.map(([x, y, w, h]) => [x, y, 0, h, w]),
        32,
        22,
      ),
      skins[2],
    );
  }
  vertical([
    [-0.11, 0.56, 1.14, 0.3],
    [-0.05, 0.85, 0.86, 0.23],
    [0.08, 1.17, 0.53, 0.135],
    [0.34, 1.69, 0.291, 0.082],
    [0.6, 2.04, 0.12, 0.038],
    [0.754, 2.121, 0.005, 0.002],
  ]);
  vertical([
    [2.42, 0.35, 0.55, 0.13],
    [2.53, 0.57, 0.27, 0.078],
    [2.78, 0.85, 0.04, 0.013],
    [2.81, 0.86, 0, 0],
  ]);
  vertical([
    [2.72, -0.2, 0.49, 0.12],
    [2.86, -0.42, 0.19, 0.055],
    [3.08, -0.6, 0.02, 0.019],
  ]);
  vertical([
    [5.63, -1.43, 0.001, 0.001],
    [5.46, -1.3, 0.168, 0.038],
    [4.88, -0.78, 0.34, 0.067],
    [4.48, -0.31, 0.385, 0.126],
    [4.41, 0.04, 0.349, 0.153],
    [4.56, 0.63, 0.46, 0.11],
    [4.91, 1.36, 0.408, 0.093],
    [5.42, 2.11, 0.22, 0.055],
    [5.81, 2.53, 0.076, 0.025],
    [5.92, 2.576, 0, 0],
  ]);
  for (const k of [-1, 1]) {
    const lateral = (stations) =>
      organ(
        node,
        loft(
          "z",
          stations.map(([x, y, z, a, b]) => [x, y, k * z, a, b]),
          38,
          20,
        ),
        skins[1],
      );
    lateral([
      [-1.71, -0.278, 0.56, 1.165, 0.236],
      [-1.69, -0.338, 1.05, 0.829, 0.152],
      [-1.43, -0.51, 1.66, 0.64, 0.106],
      [-0.96, -0.79, 2.27, 0.424, 0.069],
      [-0.41, -1.021, 2.74, 0.22, 0.045],
      [-0.12, -1.105, 2.854, 0.004, 0.007],
    ]);
    lateral([
      [1.24, -0.33, 0.19, 0.64, 0.096],
      [1.42, -0.42, 0.49, 0.427, 0.082],
      [1.93, -0.61, 0.9, 0.021, 0.019],
    ]);
    organ(node, new THREE.SphereGeometry(0.051, 24, 16).translate(-5.405, -0.022, k * 1.099), skins[3]);
  }
  return node;
}
