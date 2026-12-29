import * as THREE from "three";
import { bathymetry } from "./bathymetry.js";
import { optics } from "./optics.js";
import { sunLight } from "./anatomy.js";
import { createGarden } from "./kelp.js";
import { createCoral } from "./coral.js";

const groundVertex =
  optics +
  sunLight +
  `
  varying vec3 vPoint;
  varying vec3 vNormal;
  varying vec3 vWorld;
  varying vec4 vMist;
  varying vec2 vInfo;
#ifdef ROCK
  attribute float tone;
#else
  attribute float shelf;
#endif
  void main(){
    vec3 world=bank(position);
    vec4 eye=viewMatrix*vec4(world,1.);
    vWorld=world;
    vPoint=position;
    vNormal=normal;
    vec2 ray=lens(eye.xyz);
    float depth=max(0.,-position.z-5.);
    float clear=exp(-.065*depth)*(1.-smoothstep(26.,48.,depth));
    vMist=vec4(waterColor(ray),clear);
    float sun=sunshafts(world,uSun.x);
#ifdef ROCK
    vInfo=vec2(tone,sun);
#else
    vInfo=vec2(shelf,sun);
#endif
    gl_Position=projectionMatrix*eye;
  }
`;

const groundFragment =
  optics +
  sunLight +
  `
  uniform sampler2D uStone;
  uniform sampler2D uContact;
  varying vec3 vPoint;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec4 vMist;
  varying vec2 vInfo;
  void main(){
    vec3 p=vPoint;
    vec3 n=normalize(vNormal);
    // Two projections keep fine crevices sharp on steep ledges.
    vec3 top=texture2D(uStone,p.xz*.19).rgb;
    vec3 face=texture2D(uStone,p.xy*.23).rgb;
    vec3 side=texture2D(uStone,p.zy*.237).rgb;
    vec3 sampleRock=mix(face,side,smoothstep(.33,.87,abs(n.x)));
    sampleRock=mix(sampleRock,top,smoothstep(.26,.92,abs(n.y)));
    vec2 bump=sampleRock.rg-.5;
    float reflectance=sampleRock.b;
    vec3 roughNormal=normalize(n+vec3(bump.x,bump.y*.84,-bump.y)*1.74);
#ifdef ROCK
    float shade=vInfo.x;
    float rocky=1.;
    n=roughNormal;
#else
    float shade=texture2D(uContact,vec2(.5+p.x/64.,-p.z/64.)).b;
    float rocky=smoothstep(.036,.32,vInfo.x+.28*(reflectance-.43));
    float ripple=p.z*6.6+p.x*1.41+2.2*sin(p.x*1.03+.81*p.z)+1.7*sin(p.x*.91-p.z*.4);
    float sandwave=(cos(ripple)+.37*cos(ripple*2.+.3))*.14;
    vec3 sandNormal=normalize(n+vec3(sandwave*.25,.0,sandwave)+.21*(top.rgb-.5));
    n=mix(sandNormal,roughNormal,rocky);
#endif
    vec2 uv=(p.xz-uSun*p.y)*vec2(1.,-1.)/64.+vec2(.5,0.);
    vec2 caster=textureLod(uContact,uv,.53).rg;
    float obscured=(uBiome==1?caster.g:caster.r)*25.5-18.-p.y;
    float shadow=smoothstep(.055,.69,obscured);
    vec3 light=normalize(vec3(uSun.x,1.,uSun.y));
    float sun=max(0.,dot(n,light));
    float flecks=uBiome==2?0.:sunflecks(vWorld);
    float patches=.47+.83*vInfo.y;
    float noon=.34+.66*smoothstep(-.5,.88,n.y);
    float warmth=smoothstep(.38,.78,face.b)*smoothstep(.28,.7,top.g);
    float mottling=.84+.5*(top.r-.4)+.46*(face.g-.4);
    vec3 reef=mix(vec3(.153,.36,.383),vec3(.52,.28,.132),warmth);
    vec3 sand=vec3(.46,.74,.81);
    if(uBiome==1){
      reef=mix(vec3(.074,.212,.166),vec3(.41,.25,.052),warmth);
      sand=vec3(.51,.59,.36);
      float canopy=smoothstep(4.,18.,abs(p.x));
      patches*=1.-canopy*(.49+.45*sin(.97*p.x-.41*p.z+uTime*.87+flecks));
    }else if (uBiome==2){
      reef=mix(vec3(.04,.159,.235),vec3(.14,.063,.242),warmth);
      sand=vec3(.062,.139,.296);
    }
    vec3 base=mix(sand*(.86+.21*top.b),reef*(.18+reflectance*1.28)*mottling,rocky);
    float diffuse=.218*noon+.205*rocky+sun*patches*(.63+.35*flecks)*(1.-.86*shadow);
    diffuse*=1.-.22*shadow;
    vec3 result=base*diffuse*shade;
    result+=vec3(.003,.034,.068)*(uBiome==2?.41:1.);
    gl_FragColor=vec4(mix(vMist.rgb,result,vMist.a),1.);
  }
`;

export function createSeabed(scene, uniforms) {
  const bed = bathymetry();
  uniforms.uContact = { value: bed.contact.texture };
  for (const rock of [true, false]) {
    const mesh = new THREE.Mesh(
      rock ? bed.rock : bed.floor,
      new THREE.ShaderMaterial({
        uniforms,
        defines: rock ? { ROCK: 1 } : {},
        vertexShader: groundVertex,
        fragmentShader: groundFragment,
      }),
    );
    mesh.frustumCulled = false;
    mesh.name = rock ? "outcrops" : "floor";
    mesh.renderOrder = rock ? 3 : 4;
    scene.add(mesh);
  }
  const forest = createGarden(scene, uniforms, bed);
  const channel = bed.contact.navigation();
  const { reef, glints } = createCoral(scene, uniforms, bed);
  function select(index) {
    forest.visible = index === 1;
    reef.visible = index !== 1;
    glints.visible = index === 2;
  }
  return { select, ceiling: bed.contact.floorSampler(channel, bed.contact.navigation()) };
}
