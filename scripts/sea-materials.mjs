import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { createRandom } from "../src/random.js";

// Offline material bake. The game ships just the two packed RGB textures.
// FFMPEG=/path/to/ffmpeg node scripts/sea-materials.mjs /path/to/rock_3
const ffmpeg = process.env.FFMPEG || "ffmpeg";
function run(...args) {
  return execFileSync(ffmpeg, ["-v", "error", "-y", ...args], { maxBuffer: 8_000_000 });
}

function save(name, size, buffer) {
  execFileSync(
    ffmpeg,
    [
      "-v",
      "error",
      "-y",
      "-f",
      "rawvideo",
      "-pixel_format",
      "rgb24",
      "-video_size",
      size + "x" + size,
      "-i",
      "pipe:0",
      "-frames:v",
      "1",
      "-c:v",
      "libwebp",
      "-lossless",
      "1",
      "-compression_level",
      "6",
      "src/media/" + name + ".webp",
    ],
    { input: buffer },
  );
}

// Pack tangent-space slopes and a single reflectance/occlusion channel.
// Underwater most of the rock's colour comes from the incident light.
function stone(dir) {
  const size = 512;
  function read(channel, format) {
    return run(
      "-i",
      join(dir, "rock_3_" + channel + "_1k.jpg"),
      "-vf",
      "scale=512:512:flags=lanczos",
      "-pix_fmt",
      format,
      "-f",
      "rawvideo",
      "pipe:1",
    );
  }
  const pixels = read("nor_gl", "rgb24");
  const base = read("diff", "gray");
  const ao = read("ao", "gray");
  for (let i = 0; i < base.length; i++) {
    pixels[3 * i + 2] = Math.min(255, Math.round(((base[i] * 1.37 + 3) * ao[i]) / 255));
  }
  save("limestone", size, pixels);
}

// Periodic wave spectrum. Project rays refracted at the moving interface
// onto a receiver plane. The caustic filaments are folds of this mapping.
function waves() {
  const size = 512,
    n = size * size,
    random = createRandom(951380);
  const dx = new Float32Array(n),
    dz = new Float32Array(n);
  const power = new Float32Array(n);
  const { PI, sin, cos, round, floor, min, max } = Math;
  const tau = 2 * PI;
  const profile = new Float32Array(size);
  for (let wave = 0; wave < 168; wave++) {
    const k = 2.6 * Math.pow(32, wave / 168);
    const a = tau * random(),
      phi = tau * random();
    const kx = round(k * cos(a)),
      kz = round(k * sin(a));
    const amplitude = (0.65 + random() * 0.55) * Math.pow(k, -0.36) * (wave < 84 ? 0.9 : 1);
    for (let j = 0; j < size; j++) profile[j] = sin((tau * j) / size + phi) * amplitude;
    for (let z = 0; z < size; z++)
      for (let x = 0; x < size; x++) {
        const i = z * size + x;
        const slope = profile[(x * kx + z * kz) & (size - 1)];
        dx[i] += (slope * kx) / k;
        dz[i] += (slope * kz) / k;
      }
  }
  // Smooth the slope used to focus light. Short capillary waves
  // contribute to specular reflection but lose focus at depth.
  function blur(a, radius) {
    const b = new Float32Array(n);
    const out = new Float32Array(n);
    for (let j = 0; j < 2; j++) {
      const from = j ? b : a,
        to = j ? out : b;
      for (let z = 0; z < size; z++)
        for (let x = 0; x < size; x++) {
          let v = 0;
          for (let d = -radius; d <= radius; d++)
            v += from[((x + d) & (size - 1)) + z * size] * (radius + 1 - Math.abs(d));
          to[x * size + z] = v / ((radius + 1) * (radius + 1));
        }
    }
    return out;
  }
  const sx = blur(dx, 8),
    sz = blur(dz, 8);
  const index = (x, z) => (z & (size - 1)) * size + (x & (size - 1));
  const samples = 5;
  for (let z = 0; z < size; z++)
    for (let x = 0; x < size; x++) {
      const ia = index(x, z),
        ib = index(x + 1, z),
        ic = index(x, z + 1),
        id = index(x + 1, z + 1);
      for (let s = 0; s < samples; s++)
        for (let r = 0; r < samples; r++) {
          const u = (s + 0.5) / samples,
            v = (r + 0.5) / samples;
          const a = (1 - u) * (1 - v),
            b = u * (1 - v),
            c = (1 - u) * v,
            d = u * v;
          const px = x + u - (a * sx[ia] + b * sx[ib] + c * sx[ic] + d * sx[id]) * 4.9;
          const pz = z + v - (a * sz[ia] + b * sz[ib] + c * sz[ic] + d * sz[id]) * 4.9;
          const ix = floor(px),
            iz = floor(pz),
            fx = px - ix,
            fz = pz - iz;
          power[index(ix, iz)] += (1 - fx) * (1 - fz);
          power[index(ix + 1, iz)] += fx * (1 - fz);
          power[index(ix, iz + 1)] += (1 - fx) * fz;
          power[index(ix + 1, iz + 1)] += fx * fz;
        }
    }
  const output = Buffer.alloc(3 * n);
  const encode = (v) => max(0, min(255, round(v)));
  for (let i = 0; i < n; i++) {
    output[3 * i] = encode(127.5 + dx[i] * 14.0);
    output[3 * i + 1] = encode(127.5 + dz[i] * 14.0);
    output[3 * i + 2] = encode((power[i] * 72) / (samples * samples));
  }
  save("swell", size, output);
}

waves();
if (process.argv[2]) stone(process.argv[2]);
