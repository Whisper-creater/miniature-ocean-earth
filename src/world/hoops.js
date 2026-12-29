import * as THREE from "three";

// A refractive-looking wall of individual bubbles. Its inner rim lights up
// clockwise as more of the leading school swims through.
const fragmentShader = `
  varying vec2 v;
  uniform float uTime, fill, fade;
  const float tau = 6.2831853;
  vec3 bubble(float a, float r, float count, float size) {
    float id = floor(count * a);
    float noise = fract(sin(id * 6.728 + count) * 873.1453);
    float scale = (0.38 + noise * 0.87) * size;
    vec2 cell = vec2((fract(count * a)-0.5) * tau / count, r + (noise-0.5)*0.18) / scale;
    float d = length(cell);
    float glass = exp(-11.*abs(d-0.91)) + 0.3*exp(-5.*abs(d-0.83));
    float shine = exp(-21.*dot(cell-vec2(-0.32,0.48),cell-vec2(-0.32,0.48)));
    return vec3(0.54,0.88,1.)*glass + vec3(1.)*shine;
  }
  void main(){
    float r = length(v);
    float a = fract(atan(v.x,v.y)/tau+1.);
    float phase = a*tau;
    float t = uTime;
    float q = r - 1. + 0.022*sin(phase*5.+t*2.)+0.013*sin(phase*11.-t*2.4);
    float light = pow(0.5+0.5*sin(phase*3.-t*2.5),4.);
    float caught = 1.-smoothstep(fill-0.013,fill+0.013,a);
    vec3 water = mix(vec3(0.22,0.94,1.),vec3(1.,0.75,0.16),caught);
    vec3 col = water * (exp(-6.*abs(q))*0.23+exp(-28.*abs(q))*0.31);
    col += vec3(0.65,0.93,1.)*(0.26+0.6*light)*exp(-110.*abs(q));
    col += water * (0.55 + 0.8*caught) * exp(-85.*abs(r-0.84));
    col += bubble(fract(a+t*0.045),q,41.,0.062)*0.91;
    col += bubble(fract(a-t*0.025),q+0.04*sin(phase*7.+2.*t),89.,0.03);
    col += bubble(fract(a-t*0.04),q+0.2*cos(phase*4.+t),73.,0.021)*0.57;
    col += water*exp(-11.*r)*0.45;
    gl_FragColor = vec4(col,fade);
  }
`;

export function hoops(scene, uniforms, school) {
  const chase = school.chase;
  const material = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, fade: { value: 1 }, fill: { value: 0 } },
    vertexShader: `
      varying vec2 v;
      void main(){
        v = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), material);
  ring.renderOrder = 8;
  scene.add(ring);
  const pos = new THREE.BufferAttribute(new Float32Array(chase.size * 3), 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", pos);
  const light = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
      uniform float uPixels;
      void main(){
        gl_Position = projectionMatrix*viewMatrix*vec4(position,1.);
        gl_PointSize = uPixels * 0.079;
      }
    `,
      fragmentShader: `
      void main(){
        vec2 d = gl_PointCoord - 0.5;
        gl_FragColor = vec4(1.,0.52,0.16,0.12*exp(-21.*dot(d,d)));
      }
    `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  light.frustumCulled = false;
  light.renderOrder = 7;
  scene.add(light);
  return function update() {
    const gate = chase.gate;
    light.visible = chase.active;
    ring.visible = chase.active && gate.age >= 0 && chase.stage < chase.count;
    if (!chase.active) return;
    if (ring.visible) {
      const fade = THREE.MathUtils.smoothstep(gate.age, 0, 0.32);
      ring.position.set(gate.x, gate.y, 0);
      ring.scale.setScalar(gate.radius * (0.77 + 0.23 * fade));
      material.uniforms.fade.value = fade;
      material.uniforms.fill.value = gate.fill;
    }
    for (let i = 0; i < chase.size; i++) {
      const p = school.fish[i].pos;
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    pos.needsUpdate = true;
  };
}
