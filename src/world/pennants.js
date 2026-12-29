import * as THREE from "three";
import { loft } from "./anatomy.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
const { sin, cos } = Math;

// A foreground shoal passes closer to the lens in the whale shark's wake.
function pennantBody() {
  const body = loft(
    "x",
    [
      [-0.47, -0.069, 0, 0.018, 0.015],
      [-0.36, -0.038, 0, 0.061, 0.049],
      [-0.23, 0.006, 0, 0.185, 0.073],
      [-0.08, 0.02, 0, 0.29, 0.087],
      [0.074, -0.025, 0, 0.281, 0.072],
      [0.233, -0.04, 0, 0.15, 0.044],
      [0.32, -0.017, 0, 0.047, 0.026],
      [0.344, -0.012, 0, 0.011, 0.01],
    ],
    38,
    20,
  );
  const dorsal = loft(
    "y",
    [
      [-0.036, 0.137, 0, 0.03, 0.201],
      [-0.08, 0.304, 0, 0.024, 0.113],
      [-0.054, 0.435, 0, 0.014, 0.056],
      [0.005, 0.555, 0, 0.009, 0.032],
      [0.084, 0.64, 0, 0.006, 0.023],
      [0.279, 0.726, 0, 0.004, 0.017],
      [0.58, 0.735, 0, 0.003, 0.007],
      [0.79, 0.683, 0, 0.001, 0.002],
    ],
    46,
    10,
  );
  const tail = loft(
    "x",
    [
      [0.27, -0.016, 0, 0.025, 0.012],
      [0.376, -0.023, 0, 0.088, 0.013],
      [0.481, -0.03, 0, 0.169, 0.007],
      [0.494, -0.03, 0, 0.14, 0.004],
    ],
    12,
    8,
  );
  const lower = loft(
    "y",
    [
      [0.018, -0.097, 0, 0.029, 0.203],
      [0.035, -0.247, 0, 0.018, 0.116],
      [0.129, -0.395, 0, 0.004, 0.033],
      [0.172, -0.452, 0, 0.002, 0.003],
    ],
    13,
    8,
  );
  return mergeGeometries([body, dorsal, tail, lower]);
}

export function pennants(scene, uniforms) {
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: `
      uniform float uTime;
      varying vec3 vP;
      varying vec3 vN;
      void main() {
        vec3 p = position;
        float beat = 11.*uTime + instanceMatrix[3].z*7.;
        float s = max(0.,p.x+0.08);
        p.z += 0.33*s*s*sin(beat-6.5*p.x);
        if (p.y > 0.4) {
          p.z += 0.19*s*sin(beat*0.44-6.*p.x);
          p.y += 0.11*s*cos(beat*0.37-4.*p.x);
        }
        vP = position;
        vN = mat3(instanceMatrix)*normal;
        gl_Position = projectionMatrix*viewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 vP;
      varying vec3 vN;
      void main(){
        float x=vP.x, y=vP.y;
        vec3 n = normalize(vN);
        float band = x - y*y*0.7 + y*0.34;
        vec3 cream = vec3(0.9,0.98,1.);
        vec3 black = vec3(0.018,0.061,0.098);
        vec3 lemon = vec3(1.,0.68,0.015);
        vec3 col = mix(cream,lemon,smoothstep(0.026,0.064,band));
        col = mix(col,black,1.-smoothstep(0.078,0.102,abs(band+0.25)));
        col = mix(col,black,1.-smoothstep(0.051,0.067,abs(band-0.047)));
        if (x>0.31) col = mix(cream,black,smoothstep(0.33,0.35,x)) + 0.6*smoothstep(0.469,0.498,x);
        if (y>0.35) col = cream;
        if (x< -0.36) col = mix(lemon,black,smoothstep(0.42,0.443,-x));
        float eye = length(vec2(x+0.279,y-0.043));
        col = mix(col,lemon,1.-smoothstep(0.023,0.032,eye));
        col = mix(col,black,1.-smoothstep(0.016,0.023,eye));
        float fin = smoothstep(0.29,0.56,y);
        col *= 0.78+0.26*n.y + 0.09*n.x;
        col += 0.026*sin(y*105.+x*14.)*smoothstep(0.1,0.32,x);
        col += 0.08*pow(1.-abs(n.z),2.);
        col = mix(col,vec3(0.02,0.31,0.49),0.16+0.13*fin);
        gl_FragColor = vec4(col,1.);
      }`,
  });
  const mesh = new THREE.InstancedMesh(pennantBody(), material, 9);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const pose = new THREE.Object3D();

  return (t, width, giveWay) => {
    const trip = Math.floor(t / 36);
    const progress = ((t % 36) - 9) / 21;
    mesh.visible = uniforms.uBiome.value === 0 && progress >= 0 && progress <= 1;
    if (!mesh.visible) return;
    const sign = trip % 2 ? -1 : 1;
    const group = (1 - progress * 2) * (width * 0.78 + 6);
    for (let i = 0; i < mesh.count; i++) {
      const phase = i * 21.7;
      const x = sign * (group + 1.46 * Math.floor(i / 3) + 0.54 * sin(phase + t));
      const glide = -2.04 + 1.96 * sin(progress * 6.28 + trip);
      const dip = Math.min(0, -3.67 - glide);
      const y = glide + giveWay * dip + 0.86 * ((i % 3) - 1) + 0.33 * sin(phase + t * 1.23);
      const z = 9.2 + 1.8 * sin(phase * 2.7 + t * 0.34);
      pose.scale.setScalar(0.79 + 0.19 * cos(i));
      pose.position.set(x, y, z);
      pose.rotation.set(
        0.13 * sin(t + phase),
        (sign > 0 ? 0 : Math.PI) + 0.26 * sin(t * 1.2 + phase),
        0.24 * cos(t * 0.75 + phase),
        "YXZ",
      );
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}
