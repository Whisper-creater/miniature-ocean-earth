import * as THREE from "three";
import { createRandom } from "../random.js";
import { optics, current } from "./optics.js";
import { createSeabed } from "./seabed.js";
import stoneURL from "../media/limestone.webp";
import swellURL from "../media/swell.webp";

// Evaluate the smooth falloff on a coarse grid and sample narrow shafts
// along their angle to the sun. No ray march or full-screen blur pass.
const vertexShader =
  optics +
  `
uniform sampler2D uSwell;
uniform float uTime;
varying vec3 vLight;
varying vec2 vRay;
varying float vShaft;
#ifdef SURFACE
  varying vec2 vOcean;
  varying float vDistance;
#endif
void main() {
  float t=uTime;
  vec3 eye;
#ifdef SURFACE
  float d=23.+32.*uv.y;
  vec2 world=vec2(position.x*d*.4167*uAspect,24.-d);
  vOcean=world;
  float h=11.3+.13*sin(.86*world.y-.43*world.x-1.7*t)
              +.19*sin(.93*world.x+.38*world.y-1.2*t)
              +.078*sin(1.31*world.x+1.48*world.y+2.1*t);
  eye=vec3(world.x,h,world.y) - cameraPosition;
  vDistance=d;
  gl_Position=projectionMatrix*vec4(eye,1.);
#else
  eye=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.);
  gl_Position=vec4(position.xy,1.,1.);
#endif
  vec2 ray = lens(eye);
  vRay=ray;
  float y=max(0.,.513-ray.y);
  float x=ray.x-sunX();
  float axis=x/(.26+y);
  float slope=axis+(uBiome==1?-.41:.37);
  vec3 beams=textureLod(uSwell, vec2(.154*axis+.011*t,.52+.007*t),2.67).rgb;
  float glimmer=dot(beams.rg-.5,vec2(.46,.43))+.39*beams.b;
  float lower=1.-smoothstep(.51,.745,y);
  float falloff=exp(-y*3.9-0.56*slope*slope)*lower;
  float glow=exp(-3.8*x*x-6.6*y)*lower;
  float intensity=uBiome==2?.53:1.;
  vShaft=intensity*falloff;
  vLight=waterColor(ray)+intensity*sunColor()*(.35*glow+(1.32*glimmer+.017)*falloff);
}`;

const fragmentShader =
  optics +
  `
varying vec3 vLight;
varying vec2 vRay;
varying float vShaft;
uniform float uTime;
uniform sampler2D uSwell;
#ifdef SURFACE
  varying vec2 vOcean;
  varying float vDistance;
#endif
void main() {
  float axis=(vRay.x-sunX())/(.26+max(0.,.513-vRay.y));
  vec3 bands=textureLod(uSwell, vec2(.382*axis-.006*uTime,.13+.011*uTime),1.66).rgb;
  float glimmer=dot(bands.gr-.5,vec2(.53,.47))+.245*bands.b;
  vec3 col=vLight+vShaft*sunColor()*glimmer;
#ifdef SURFACE
  // The wave undersides reflect deep water at grazing angles. Fine slopes
  // break up the moving patches that admit direct sunlight.
  float t=uTime;
  vec2 q=vOcean*vec2(.086,.097);
  vec2 n0=texture2D(uSwell,q+vec2(.006*t,-.020*t)).rg-.5;
  vec2 n1=texture2D(uSwell,q.yx*1.82+.074*n0+vec2(.016*t,.024*t),-.72).gr-.5;
  vec2 n2=texture2D(uSwell,q*4.7+.075*n1-.038*t,-1.13).rg-.5;
  vec2 n=n0+.75*n1+.52*n2;
  vec2 d=vRay-vec2(sunX(),.514);
  float fade=1.-smoothstep(30.,48.,vDistance-7.*n.y);
  float spec=exp(-11.*dot(d+n*.87,d+n*.87)-.96*dot(d,d));
  float slit=smoothstep(.235,.33,n.y+.21*n.x+.056*spec);
  float scatter=exp(-3.65*d.x*d.x-.88*max(0.,-d.y));
  float glint=slit*(.44*scatter+.72*spec+.17);
  float edge=exp(-48.*dot(d,d));
  vec3 pearl=mix(sunColor(),vec3(1.,.99,.94),.17+.48*scatter);
  vec3 light=col*(.43+.11*scatter+.47*n.y+.28*spec);
  light += pearl*((.63*glint+.14*spec+.38*edge)*(uBiome==2?.40:1.));
  col=mix(col,light,fade);
#endif
  // Break colour banding in very dark blue water on 8-bit displays.
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  gl_FragColor=vec4(col+(grain-.5)/255.,1.);
}`;

function marineSnow(scene, uniforms) {
  const random = createRandom(650);
  const points = new Float32Array(1650 * 3);
  for (let i = 0; i < points.length; i += 3) {
    points[i] = (random() - 0.5) * 50;
    points[i + 1] = (random() - 0.5) * 30;
    points[i + 2] = random() * 31 - 16;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(points, 3));
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader:
      current +
      `
      uniform float uTime, uPixels;
      varying float glint;
      varying float near;
      void main(){
        vec3 p = position;
        float t = uTime;
        p.x += 0.32 * surge(position, t) - t * 0.16;
        p.x = mod(p.x + 25.,50.)-25.;
        p.y += t * (0.08 + 0.052*sin(p.z)) + 0.21 * sin(position.x + t*0.63);
        p.y = mod(p.y + 15.,30.)-15.;
        vec4 eye = modelViewMatrix*vec4(p,1.);
        near = smoothstep(9.,15.,p.z);
        glint = (0.11 + 0.71 * pow(0.5+0.5*sin(1.4*t+position.x*53.),4.))*(1.-near*0.85);
        gl_Position = projectionMatrix*eye;
        gl_PointSize = max(1.3, (2.2+1.7*cos(position.z*28.)+near*5.3)*uPixels / -eye.z * 0.024);
      }`,
    fragmentShader: `
      uniform int uBiome;
      varying float glint;
      varying float near;
      void main(){
        vec2 p = gl_PointCoord-0.5;
        float r = dot(p,p);
        vec3 color = uBiome == 1 ? vec3(1.,0.77,0.4) : vec3(0.47,0.89,1.);
        gl_FragColor = vec4(color, glint*mix(exp(-16.*r),exp(-28.*r),near));
      }`,
  });
  const snow = new THREE.Points(geometry, material);
  snow.frustumCulled = false;
  snow.renderOrder = 6;
  scene.add(snow);
}

export function createWater(scene, uniforms) {
  const loader = new THREE.TextureLoader();
  uniforms.uSwell = { value: null };
  uniforms.uStone = { value: null };
  uniforms.uSun = { value: new THREE.Vector2(0.42, -0.32) };
  uniforms.uRipple = { value: [new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, 5)] };
  uniforms.uEddy = { value: new THREE.Vector3() };
  const ready = [swellURL, stoneURL].map(async (url, i) => {
    const texture = await loader.loadAsync(url);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    uniforms[i === 0 ? "uSwell" : "uStone"].value = texture;
  });
  const bed = createSeabed(scene, uniforms);
  for (const surface of [true, false]) {
    const mesh = new THREE.Mesh(
      surface ? new THREE.PlaneGeometry(2, 2, 116, 28) : new THREE.PlaneGeometry(2, 2, 76, 32),
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader,
        fragmentShader,
        defines: surface ? { SURFACE: 1 } : {},
        side: THREE.DoubleSide,
        depthWrite: surface,
      }),
    );
    mesh.name = surface ? "surface" : "open water";
    mesh.frustumCulled = false;
    mesh.renderOrder = surface ? 12 : 13;
    scene.add(mesh);
  }
  marineSnow(scene, uniforms);
  return {
    ready: Promise.all(ready),
    floorAt(x, z) {
      return bed.ceiling(x / (uniforms.uAspect.value * 0.5625), z, uniforms.uBiome.value);
    },
    select(index) {
      bed.select(index);
      uniforms.uSun.value.x = index === 1 ? -0.62 : 0.42;
      uniforms.uBiome.value = index;
    },
    update(school) {
      const eddy = school.eddy;
      const time = uniforms.uTime.value;
      for (let i = 0; i < 2; i++) {
        const wave = school.waves.at(-i - 1);
        const data = uniforms.uRipple.value[i];
        if (wave) data.set(wave.x, wave.y, time - wave.born);
        else data.z = 5;
      }
      if (eddy)
        uniforms.uEddy.value.set(
          eddy.x,
          eddy.y,
          THREE.MathUtils.smoothstep(time - eddy.started, 0.0, 0.42) *
            (1 - THREE.MathUtils.smoothstep(time - eddy.born, 1.25, 4.1)),
        );
      else uniforms.uEddy.value.z = 0;
    },
  };
}
