import { MathUtils, Vector3 } from "three";
import { createRandom } from "./random.js";
import { createSketch } from "./sketch.js";
import { createChase } from "./chase.js";

export const MAX_FISH = 3000;
const TAU = 2 * Math.PI;
const step = 1 / 40;
const { sin, cos, sqrt, min, max } = Math;
const { clamp, smoothstep } = MathUtils;

// Local neighbourhoods, at most 27 adjacent cells per swimmer. A snapshot of
// the school is read before any velocities or positions are integrated.
const cell = 0.85;
const stride = 64;
function bin(p) {
  return (
    Math.floor(p.x / cell) +
    32 +
    (Math.floor(p.y / cell) + 32) * stride +
    (Math.floor(p.z / cell) + 32) * stride * stride
  );
}
const adjacent = [];
for (let z = -1; z <= 1; z++)
  for (let y = -1; y <= 1; y++)
    for (let x = -1; x <= 1; x++) {
      adjacent.push(x + y * stride + z * stride * stride);
    }

export function createSchool(count, aspect, focal, floorAt) {
  const random = createRandom(28721);
  const fish = [];
  const bins = new Int32Array(stride ** 3);
  const links = new Int32Array(MAX_FISH);
  const trail = [];
  const waves = [];
  const sketch = createSketch();
  const chase = createChase(focal);
  let eddy = null;
  let time = 0;
  let accumulator = 0;
  let width = 0;
  let habitat = 0;
  let flow = 0;
  let split = 0;
  let fold = 0;
  let feedingRadius = 1;
  const goal = new Vector3();
  const stream = new Vector3();
  const repel = new Vector3();
  const align = new Vector3();
  const centre = new Vector3();
  const dv = new Vector3();

  function aboveReef(p) {
    if (floorAt && p.z < -1.8 && p.y < 2.1) p.y = max(p.y, floorAt(p.x, p.z) + 0.52);
  }

  function resize(aspect) {
    const old = width;
    width = clamp(9 * aspect, 4.1, 21);
    if (old)
      for (const f of fish) {
        f.pos.x *= width / old;
        f.previous.x *= width / old;
        f.path.x *= width / old;
        aboveReef(f.pos);
        f.previous.y = f.pos.y;
      }
  }

  // The current folds from a long ribbon to a rolling bait ball. Swimmers
  // follow the tangent, with enough freedom to break away and rejoin.
  function channel(f, a, t, out) {
    const w = width * (0.74 - 0.44 * flow);
    const bend = sin(a + t * 0.16);
    const angle = a + (0.52 - flow * 0.36) * bend;
    const s = sin(angle),
      c = cos(angle);
    const lift = sin(t * 0.31 + f.lane * 0.63);
    const y =
      s * (2.8 - fold * 2.68 - flow * 1.43) +
      c * (1.42 + 1.1 * sin(t * 0.21)) +
      sin(angle * 2 + t * 0.27 - 0.7) * (1.43 - flow * 1.1);
    const radial = (1.52 + 0.48 * sin(3 * angle - t * 0.45)) * (0.88 + 0.88 * flow);
    const branch = f.lane < 2 ? 1 : -1;
    out.set(
      c * (w + f.u * radial) +
        width * (0.105 * sin(t * 0.23) + 0.122 * sin(2 * angle + t * 0.17)) +
        split * branch * 1.9 * s,
      y +
        f.v * radial +
        0.62 * lift +
        0.45 * cos(angle * 3 + t * 0.24) +
        split * branch * (2.44 + 1.1 * sin(angle + t * 0.4)),
      -0.7 + 3.65 * s + f.r * 2.8 + 1.1 * sin(t * 0.3 + 2 * angle + f.lane * 0.42),
    );
    if (f.lane < 0.25) {
      out.x = width * (1.36 * cos(a) + 0.09 * f.u);
      out.y = -3.2 + 1.86 * sin(t * 0.35 + a * 2) + f.v;
      out.z = 1.4 + 6.8 * sin(a) + f.r;
    }
    return out;
  }

  function setCount(n) {
    n = clamp(Math.round(n), 0, MAX_FISH);
    feedingRadius = Math.max(0.9, Math.cbrt(n / 1100));
    fish.length = min(fish.length, n);
    const bell = () => (random() + random() + random() - 1.5) * 1.4;
    while (fish.length < n) {
      const f = {
        pos: new Vector3(),
        vel: new Vector3(),
        steer: new Vector3(),
        facing: new Vector3(),
        path: new Vector3(),
        previous: new Vector3(),
        heading: new Vector3(),
        correction: new Vector3(),
        u: bell(),
        v: bell(),
        r: bell(),
        lane: random() * 4,
        a: TAU * random(),
        phase: TAU * random(),
        size: 0.37 + 0.39 * random() ** 2,
        pace: 0.88 + random() * 0.23,
        bank: 0,
        flare: 0,
        seed: random(),
      };
      channel(f, f.a, time, f.pos);
      aboveReef(f.pos);
      f.previous.copy(f.pos);
      f.path.copy(f.pos);
      channel(f, f.a + 0.03, time, f.vel)
        .sub(f.pos)
        .normalize();
      f.facing.copy(f.vel);
      f.heading.copy(f.facing);
      f.previousPhase = f.phase;
      f.previousBank = f.previousFlare = 0;
      f.vel.multiplyScalar(2.15 * f.pace);
      fish.push(f);
    }
  }

  function touch(tool, x, y) {
    sketch.clear();
    if (tool === "feed") {
      eddy = null;
      const last = trail.at(-1);
      if (last && (last.x - x) ** 2 + (last.y - y) ** 2 < 0.19) last.born = time;
      else {
        trail.push({ x, y, born: time });
        if (trail.length > 42) trail.shift();
      }
    } else if (tool === "vortex") {
      trail.length = 0;
      const recent = eddy && time - eddy.born < 0.36;
      eddy = { x, y, born: time, started: recent ? eddy.started : time };
    } else {
      eddy = null;
      trail.length = 0;
      waves.push({ x, y, born: time });
      if (waves.length > 6) waves.shift();
    }
  }

  function clear() {
    trail.length = waves.length = 0;
    sketch.clear();
    eddy = null;
  }

  function flock(i, f) {
    const id = bin(f.pos);
    align.set(0, 0, 0);
    centre.set(0, 0, 0);
    repel.set(0, 0, 0);
    f.correction.set(0, 0, 0);
    let n = 0;
    for (let k = 0; k < adjacent.length; k++) {
      for (let j = bins[id + adjacent[k]]; j >= 0; j = links[j]) {
        if (j === i) continue;
        const other = fish[j];
        dv.subVectors(f.pos, other.pos);
        const d2 = dv.lengthSq();
        if (d2 > cell * cell) continue;
        if (d2 < 0.54) {
          // More clearance nose-to-tail than between parallel flanks.
          const distance = sqrt(d2 + 0.000001);
          const along = (Math.abs(dv.dot(f.facing)) + Math.abs(dv.dot(other.facing))) / distance;
          const safe = 0.17 + (other.size + f.size) * 0.16 + 0.148 * along;
          if (distance < safe) repel.addScaledVector(dv, 2.55 * (safe / distance - 1));
          // A brief positional correction keeps close passes from collapsing
          // into the same point before steering has time to turn either fish.
          const core = (other.size + f.size) * (0.15 + 0.029 * along * along);
          if (distance < core) f.correction.addScaledVector(dv, 0.5 * (core / distance - 1));
        }
        align.add(other.vel);
        centre.add(other.pos);
        n++;
      }
    }
    if (n) {
      centre.multiplyScalar(1 / n).sub(f.pos);
      f.steer.lerp(align.multiplyScalar(1 / n), 0.32).addScaledVector(centre, 0.58);
      f.steer.addScaledVector(repel.clampLength(0, 1.6), 2.3);
    }
  }

  function interact(f) {
    const p = f.pos;
    if (trail.length && f.lane > 1.23) {
      // Each fish intercepts a different piece of the moving food ribbon.
      const j = Math.floor(f.seed * trail.length);
      const pt = trail[j];
      const age = time - pt.born;
      const a = time * 1.55 + f.seed * TAU;
      const dx = pt.x - p.x,
        dy = pt.y - p.y;
      const reach = 10 + 2.35 * f.lane;
      const strength = (1 - smoothstep(age, 2.55, 5.3)) * (1 - smoothstep(dx * dx + dy * dy, 20, reach ** 2));
      const size = feedingRadius;
      goal.set(
        dx + (f.u * 1.46 + cos(a) * 1.26) * size,
        dy + (f.v * 1.4 + sin(a)) * size - age * 0.17,
        f.r * 2.7 * size - p.z,
      );
      f.steer.lerp(goal.multiplyScalar(1.95).clampLength(0, 7.8), strength * 0.91);
      if (dx * dx + dy * dy < 4) f.flare = max(f.flare, strength * 0.7);
    }
    if (eddy) {
      const age = time - eddy.born;
      const x = p.x - eddy.x,
        y = p.y - eddy.y;
      const len = sqrt(x * x + y * y) + 0.01;
      const pull = clamp((len - (2.5 + f.u * 1.6)) * 2.2, -4, 7);
      const twist = 5.9 * f.pace;
      goal.set((-y * twist - x * pull) / len, (x * twist - y * pull) / len, 1.45 * (f.r * 2.7 - p.z));
      f.steer.lerp(goal, (1 - smoothstep(age, 2.3, 5.7)) * (1 - smoothstep(len, 10, 19)));
      if (len < 5 && age < 2.5) f.flare = max(0.5, f.flare);
    }
    for (const wave of waves) {
      const age = time - wave.born;
      const x = p.x - wave.x,
        y = p.y - wave.y;
      const len = sqrt(x * x + y * y);
      const front = len - 8.6 * age;
      if (front > 1.3 || front < -4.6) continue;
      const power = (1 - smoothstep(len, 3, 12)) * (1 - smoothstep(Math.abs(front), 1.1, 4.6));
      f.steer.addScaledVector(goal.set(x, y, f.r * 0.8).normalize(), 14 * power);
      f.flare = max(f.flare, power);
    }
  }

  function tick(visitors) {
    time += step;
    sketch.update(step);
    chase.tick(step, fish, width);
    flow = smoothstep(-cos(time * 0.223 + habitat * 0.5), -0.11, 1);
    split = smoothstep(sin(time * 0.305 - 0.9 + habitat * 1.77), 0.07, 0.96) * (1 - flow);
    fold = smoothstep(-cos(time * 0.37 + habitat * 2.1), -0.3, 0.84) * (1 - flow);
    while (trail.length && time - trail[0].born > 5.3) trail.shift();
    while (waves.length && time - waves[0].born > 2) waves.shift();
    if (eddy && time - eddy.born > 5.7) eddy = null;
    bins.fill(-1);
    for (let i = 0; i < fish.length; i++) {
      const id = bin(fish[i].pos);
      links[i] = bins[id];
      bins[id] = i;
    }

    for (let i = 0; i < fish.length; i++) {
      const f = fish[i],
        p = f.pos;
      f.previousFlare = f.flare;
      f.flare *= 0.951;
      const da = step * f.pace * (0.27 + flow * 0.21) * (habitat === 2 ? 0.79 : 1);
      f.a += da;
      channel(f, f.a, time, goal);
      // Reuse the previous sample of the current. This includes the drift
      // of the shoal itself when branches part or the bait ball contracts.
      stream
        .subVectors(goal, f.path)
        .multiplyScalar(1 / step)
        .clampLength(1.3, 4.4);
      f.path.copy(goal);
      f.steer.subVectors(goal, p).multiplyScalar(0.98).clampLength(0, 4.1).add(stream);
      f.steer.y += sin(f.seed * TAU + time * 1.8) * 0.28;
      f.steer.z += cos(f.seed * 3 + time * 1.1) * 0.32;
      // Round the ends of a turn in depth instead of pitching vertically
      // when the horizontal flow momentarily slows. Escape dives stay free.
      const climb = 0.56 + 0.74 * sqrt(f.steer.x ** 2 + f.steer.z ** 2);
      f.steer.y = clamp(f.steer.y, -climb, climb);
      interact(f);
      sketch.follow(f, goal, focal);
      if (chase.active && i < chase.size) chase.steer(i, f, goal, time);
      flock(i, f);
      // Track the same swell as the eelgrass, with the school swimming
      // under its own power. Look ahead before descending onto a ledge.
      const swell =
        0.69 * sin(0.91 * time + 0.24 * p.x + 0.26 * p.z - 0.27 * p.y) +
        0.35 * sin(1.67 * time + 0.56 * p.x - 0.38 * p.z - 0.2 * p.y);
      f.steer.x += 0.23 * swell;
      if (floorAt && p.z < -1.8 && p.y < 2.1) {
        const clearance = p.y + 0.28 * f.vel.y - floorAt(p.x + 0.28 * f.vel.x, p.z + 0.28 * f.vel.z);
        if (clearance < 1.58) {
          const lift = 1 - smoothstep(clearance, -0.4, 1.58);
          f.steer.y += 6.6 * lift;
          f.steer.z += 5.5 * lift;
        }
      }

      // Bow wave and a wake behind the passage of a larger animal.
      for (const body of visitors) {
        dv.subVectors(p, body);
        const distance = dv.lengthSq();
        if (distance >= body.radius ** 2) continue;
        const weight = 1 - sqrt(distance) / body.radius;
        dv.x *= 0.45;
        f.steer.addScaledVector(dv.normalize(), 16 * weight);
        f.flare = max(f.flare, weight);
      }
      if (Math.abs(p.y) > 7.8) f.steer.y -= 4 * (p.y - clamp(p.y, -7.8, 7.8));
      if (Math.abs(p.x) > width * 1.1) f.steer.x -= 3 * (p.x - clamp(p.x, -width, width));
      f.steer.clampLength(0.7, 9.8);
    }
    for (const f of fish) {
      f.previous.copy(f.pos);
      f.heading.copy(f.facing);
      f.previousBank = f.bank;
      f.previousPhase = f.phase;
      f.vel.lerp(f.steer, 0.145);
      f.pos.addScaledVector(f.vel, step).add(f.correction.clampLength(0, 0.071));
      const speed = f.vel.length();
      dv.copy(f.vel).normalize();
      const turn = dv.x * f.facing.z - dv.z * f.facing.x;
      f.bank += (clamp(2.3 * turn, -0.88, 0.88) - f.bank) * 0.22;
      f.facing.lerp(dv, 0.29).normalize();
      f.phase += step * (6.9 + min(speed, 8) * 2.55);
    }
  }

  function update(dt, visitors = []) {
    accumulator += min(dt, 0.1);
    while (accumulator >= step) {
      tick(visitors);
      accumulator -= step;
    }
  }

  resize(aspect);
  setCount(count);
  return {
    fish,
    trail,
    waves,
    sketch,
    chase,
    update,
    touch,
    clear,
    setCount,
    resize,
    setHabitat(index) {
      habitat = index;
      clear();
      for (const f of fish) {
        aboveReef(f.pos);
        f.previous.y = f.pos.y;
      }
    },
    get time() {
      return time;
    },
    get eddy() {
      return eddy;
    },
    get blend() {
      return accumulator / step;
    },
    get width() {
      return width;
    },
  };
}
