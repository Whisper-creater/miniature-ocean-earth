import { MathUtils } from "three";

const spacing = 0.16;

// Sample by arc length, so a slow corner of the drawing doesn't get more
// swimmers than a quick stroke. The curve lies on the camera's focal plane.
export function createSketch() {
  const points = [];
  let age = 0,
    closed = false,
    drawing = false;
  let cameraX = 0,
    cameraY = 0,
    scale = 1;
  let weight = 0;
  function clear() {
    points.length = 0;
    age = weight = 0;
    drawing = false;
  }
  function add(x, y) {
    if (!points.length) {
      points.push({ x, y });
      return;
    }
    const a = points.at(-1);
    const dx = x - a.x,
      dy = y - a.y;
    const steps = Math.hypot(dx, dy) / (spacing * scale);
    for (let s = 1; s <= steps && points.length < 2400; s++) {
      points.push({ x: a.x + (s * dx) / steps, y: a.y + (s * dy) / steps });
    }
  }
  function begin(x, y, camera) {
    clear();
    cameraX = camera.position.x;
    cameraY = camera.position.y;
    scale = 1 / camera.zoom;
    drawing = true;
    add(x, y);
  }
  function finish(width) {
    if (!drawing) return;
    if (points.length < 6) {
      points.length = 0;
      const size = (Math.min(width * 0.67, 5.8) * scale) / 16;
      for (let i = 0; i <= 220; i++) {
        const a = (2 * Math.PI * i) / 220;
        add(
          cameraX + size * 16 * Math.sin(a) ** 3,
          cameraY + size * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a) + 2.2),
        );
      }
    }
    const first = points[0],
      last = points.at(-1);
    closed = Math.hypot(first.x - last.x, first.y - last.y) < 1.3 * scale;
    if (closed) add(first.x, first.y);
    drawing = false;
  }

  function update(dt) {
    if (!points.length || drawing) return;
    age += dt;
    weight = MathUtils.smoothstep(age, 0, 0.5) * (1 - MathUtils.smoothstep(age, 8, 11.5));
    if (age > 11.5) clear();
  }

  function follow(f, target, focal) {
    if (!weight) return;
    const n = points.length - 1;
    const travel = (age * (1.72 * f.pace)) / (n * spacing);
    const phase = (f.seed * (closed ? 1 : 2) + travel) % (closed ? 1 : 2);
    const u = (phase > 1 ? 2 - phase : phase) * n;
    const i = Math.min(n - 1, Math.floor(u));
    const a = points[i],
      b = points[i + 1];
    const x = a.x + (b.x - a.x) * (u - i);
    const y = a.y + (b.y - a.y) * (u - i);
    // Spread the fish in depth while preserving the stroke seen by the lens.
    const z = f.r * 3.6 + 0.56 * Math.sin(f.lane + age * 1.3) + 0.25;
    const k = 1 - z / focal;
    const glide = ((phase > 1 ? -1 : 1) * f.pace * 1.7) / spacing;
    const aimX = cameraX + (x - cameraX) * k + scale * 0.48 * f.u;
    const aimY = cameraY + (y - cameraY) * k + scale * 0.48 * f.v;
    target
      .set(
        (aimX - f.pos.x) * 3.6 + (b.x - a.x) * glide,
        (aimY - f.pos.y) * 3.6 + (b.y - a.y) * glide,
        2.2 * (z - f.pos.z),
      )
      .clampLength(0, 9.3);
    f.steer.lerp(target, weight);
    f.flare = Math.max(f.flare, weight * 0.52 * (0.55 + 0.45 * Math.cos(phase * 13 - age * 4.3)));
  }
  return {
    points,
    begin,
    add,
    finish,
    clear,
    update,
    follow,
    get drawing() {
      return drawing;
    },
    get weight() {
      return weight;
    },
    get age() {
      return age;
    },
  };
}
