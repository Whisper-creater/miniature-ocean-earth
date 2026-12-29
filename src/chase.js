import { MathUtils, Vector2 } from "three";

const course = [
  [-0.49, 2.15],
  [0.53, -2.8],
  [0.39, 3.5],
  [-0.54, -2.5],
  [0.05, 1.15],
];
const size = 48;
const threshold = 16;
const { sin, cos, min, max } = Math;

// The light traces a path at a limited swimming speed. Each successive fish
// follows a slightly older point. Only fish entering the hoop count.
export function createChase(focal) {
  const history = Array.from({ length: size }, () => new Vector2());
  const crossed = new Uint8Array(size);
  const pointer = new Vector2();
  const anchor = new Vector2();
  const gate = { x: 0, y: 0, radius: 1, fill: 0, age: 0 };
  let head = 0,
    active = false,
    started = false,
    elapsed = 0,
    hits = 0,
    stage = 0,
    route = 0;
  let spread = 1;

  function start(index) {
    active = true;
    route = index;
    started = false;
    stage = hits = elapsed = gate.fill = gate.age = 0;
    crossed.fill(0);
    anchor.set(0, -0.9);
    pointer.copy(anchor);
    for (const p of history) p.copy(anchor);
  }

  function move(x, y) {
    started = true;
    pointer.set(x, y);
  }

  function tick(dt, fish, width) {
    if (!active) return;
    if (started && stage < course.length) elapsed += dt;
    const step = min(1, (dt * 7.65) / max(0.17, anchor.distanceTo(pointer)));
    anchor.lerp(pointer, step);
    const rest = 1 - MathUtils.smoothstep(anchor.distanceTo(pointer), 0.06, 1.2);
    spread = MathUtils.damp(spread, (0.4 + 0.6 * rest) * min(1, width * 0.16), 6, dt);
    head = (head + size - 1) % size;
    history[head].copy(anchor);
    gate.age += dt;
    if (stage === course.length || gate.age < 0) return;
    const [x, y] = course[(stage + 2 * route) % course.length];
    const t = elapsed * (0.79 + stage * 0.23);
    gate.x = width * (x * (route === 1 ? -1 : 1) + 0.078 * sin(t + stage));
    gate.y = y + 0.72 * sin(1.32 * t + stage);
    gate.radius = min(1.64, 0.24 * width) * (1 - stage * 0.058);
    if (!started) return;
    for (let i = 0; i < size; i++) {
      if (crossed[i]) continue;
      const { pos } = fish[i];
      const depth = 1 - pos.z / focal;
      if ((pos.x / depth - gate.x) ** 2 + (pos.y / depth - gate.y) ** 2 > gate.radius ** 2) continue;
      crossed[i] = 1;
      hits++;
    }
    gate.fill = min(1, hits / threshold);
    if (hits < threshold) return;
    stage++;
    gate.age = -0.62;
    gate.fill = hits = 0;
    crossed.fill(0);
  }

  function steer(i, fish, goal, time) {
    const target = history[(head + i) % size];
    const depth = 5.9 + fish.r * 1.25;
    const ratio = 1 - depth / focal;
    const phase = time * (2.25 - (0.51 * i) / size) + i * 2.4;
    const radius = (0.42 + (1.84 * i) / size) * spread;
    goal.set(
      ratio * (target.x + radius * cos(phase) + 0.18 * fish.u),
      ratio * (target.y + radius * sin(phase) * 0.74 + 0.18 * fish.v),
      depth,
    );
    fish.steer.copy(goal).sub(fish.pos).multiplyScalar(4.5).clampLength(0, 9.6);
    fish.flare = MathUtils.damp(fish.flare, 0.9, 8, 1 / 40);
  }

  return {
    start,
    move,
    steer,
    tick,
    gate,
    size,
    count: course.length,
    cancel() {
      active = false;
    },
    get active() {
      return active;
    },
    get elapsed() {
      return elapsed;
    },
    get stage() {
      return stage;
    },
    get finished() {
      return active && stage === course.length && gate.age >= 0;
    },
  };
}
