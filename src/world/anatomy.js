import * as THREE from "three";

// A station describes an elliptical section of a body or a fin. The two
// radii lie in the plane normal to the selected axis.
export function loft(axis, stations, segments = 44, sides = 28, flat = 1) {
  const points = [],
    indices = [];
  const shape = [];
  function sample(t) {
    const j = Math.min(stations.length - 2, Math.floor(t));
    const k = t - j;
    const a = stations[Math.max(0, j - 1)],
      b = stations[j];
    const c = stations[j + 1],
      d = stations[Math.min(stations.length - 1, j + 2)];
    for (let i = 0; i < b.length; i++) {
      shape[i] =
        b[i] +
        0.5 * k * (c[i] - a[i] + k * (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i] + k * (3 * (b[i] - c[i]) + d[i] - a[i])));
    }
    return shape;
  }
  const power = (v) => Math.sign(v) * Math.abs(v) ** flat;
  for (let i = 0; i <= segments; i++) {
    const [x, y, z, a, b] = sample((i / segments) * (stations.length - 1));
    for (let j = 0; j < sides; j++) {
      const theta = (Math.PI * 2 * j) / sides;
      const u = Math.max(0.0001, a) * power(Math.cos(theta));
      const v = Math.max(0.0001, b) * power(Math.sin(theta));
      if (axis === "x") points.push(x, y + u, z + v);
      if (axis === "y") points.push(x + v, y, z + u);
      if (axis === "z") points.push(x + u, y + v, z);
      if (i === 0) continue;
      const m = i * sides + j,
        n = i * sides + ((j + 1) % sides);
      indices.push(m - sides, n - sides, n, m - sides, n, m);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function organ(parent, geometry, material) {
  const mesh = new THREE.Mesh(geometry, material);
  parent.add(mesh);
  return mesh;
}

// Sunlit patches and caustics projected from surface space. Use the same
// coordinates on swimmers, sand and plants so a moving stripe spans objects.
export const sunLight = `
  uniform float uTime;
  uniform vec2 uSun;
  uniform sampler2D uSwell;
  float sunshafts(vec3 world, float slope) {
    float a = world.x - slope*world.y + 0.31*world.z;
    float b = sin(0.83*a - uTime*0.47 + 0.77*sin(1.43*a+0.24*uTime));
    float c = sin(2.34*a + 1.1*b + 0.73*uTime);
    return 0.5 + 0.34*b + 0.16*c;
  }

  float sunflecks(vec3 world) {
    vec2 uv = (world.xz - world.y * uSun)*0.068;
    float t = uTime*0.012;
    vec2 flow = vec2(.014*sin(2.24*uv.y+uTime*.56),.012*cos(3.61*uv.x-uTime*.44));
    vec3 a = texture2D(uSwell, uv + t*vec2(0.62,-0.53)+flow).rgb;
    vec3 b = texture2D(uSwell, uv.yx*1.21 - t*vec2(0.67,0.18) + 0.036*a.rg).rgb;
    return 0.65*b.b + 0.95*a.b + 0.53*(a.g+b.r-1.) - 0.17;
  }
`;

export const waterLight =
  sunLight +
  `
  varying vec3 vNormal;
  varying vec3 vWorld;
  varying vec3 vLocal;
  float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031,0.1030,0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x+p3.y)*p3.z);
  }
`;
