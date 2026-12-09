import { Vector3 } from "three";
import { lagoonDirection, planetConfig } from "./config.js";
import { sampleCrustRadiusVec } from "./world/planet-field.js";

export const MAX_FISH = 240;
export const MIN_FISH_DISTANCE = 0.68;
const MIN_DISTANCE_SQUARED = MIN_FISH_DISTANCE ** 2;
const SLOT_DISTANCE_SQUARED = 0.75 ** 2;
const FIXED_STEP = 1 / 45;
const TOP = planetConfig.seaRadius - planetConfig.swimSurfaceClearance;
const CRUISE = TOP - 0.26;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function oceanPoint(direction, radius, target) {
  const floor = sampleCrustRadiusVec(direction) + planetConfig.swimBottomClearance;
  if (floor > TOP - 0.015) return false;
  target.copy(direction).multiplyScalar(Math.max(floor, Math.min(radius, TOP)));
  return true;
}

function isInWater(point, direction) {
  const radius = point.length();
  direction.copy(point).multiplyScalar(1 / radius);
  return radius <= TOP + 1e-7 && radius >= sampleCrustRadiusVec(direction) + planetConfig.swimBottomClearance - 1e-7;
}

function waterPath() {
  const point = new Vector3();
  return (start, end) => {
    const samples = Math.ceil(start.distanceTo(end) / 0.48);
    for (let i = 1; i < samples; i += 1) {
      point.copy(start).lerp(end, i / samples).normalize();
      if (point.lengthSq() < 0.5 || sampleCrustRadiusVec(point) + planetConfig.swimBottomClearance > TOP - 0.015) return false;
    }
    return true;
  };
}

function createNavigation() {
  const nodes = [];
  const direction = new Vector3();
  const canSwim = waterPath();
  const sampleCount = 960;
  for (let i = 0; i < sampleCount; i += 1) {
    const y = 1 - (i + 0.5) * 2 / sampleCount;
    const ring = Math.sqrt(1 - y * y);
    direction.set(Math.cos(i * GOLDEN_ANGLE) * ring, y, Math.sin(i * GOLDEN_ANGLE) * ring);
    const point = new Vector3();
    if (oceanPoint(direction, CRUISE, point)) nodes.push({ point, neighbors: [] });
  }
  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      const distance = nodes[i].point.distanceTo(nodes[j].point);
      if (distance > 3 || !canSwim(nodes[i].point, nodes[j].point)) continue;
      nodes[i].neighbors.push([j, distance]);
      nodes[j].neighbors.push([i, distance]);
    }
  }

  function routesTo(center) {
    const distances = new Float64Array(nodes.length).fill(Infinity);
    const done = new Uint8Array(nodes.length);
    for (let i = 0; i < nodes.length; i += 1) {
      const distance = nodes[i].point.distanceTo(center);
      if (distance <= 3.5 && canSwim(nodes[i].point, center)) distances[i] = distance;
    }
    for (let step = 0; step < nodes.length; step += 1) {
      let closest = -1;
      let distance = Infinity;
      for (let i = 0; i < nodes.length; i += 1) {
        if (done[i] || distances[i] >= distance) continue;
        closest = i;
        distance = distances[i];
      }
      if (closest < 0) break;
      done[closest] = 1;
      for (const [neighbor, length] of nodes[closest].neighbors) {
        if (distance + length >= distances[neighbor]) continue;
        distances[neighbor] = distance + length;
      }
    }
    return distances;
  }

  function pathTo(start, slot) {
    if (canSwim(start, slot)) return [slot];
    const open = new Set();
    const traveled = new Float64Array(nodes.length).fill(Infinity);
    const estimate = new Float64Array(nodes.length);
    const previous = new Int32Array(nodes.length).fill(-1);
    for (let i = 0; i < nodes.length; i += 1) {
      const point = nodes[i].point;
      estimate[i] = point.distanceTo(slot);
      const distance = start.distanceTo(point);
      if (distance > 3.6 || !canSwim(start, point)) continue;
      traveled[i] = distance;
      open.add(i);
    }

    while (open.size) {
      let current = -1;
      let cost = Infinity;
      for (const index of open) {
        const projected = traveled[index] + estimate[index];
        if (projected >= cost) continue;
        current = index;
        cost = projected;
      }
      open.delete(current);
      const node = nodes[current];
      if (estimate[current] < 3.5 && canSwim(node.point, slot)) {
        const path = [slot];
        for (let i = current; i >= 0; i = previous[i]) path.push(nodes[i].point);
        return path.reverse();
      }
      for (const [neighbor, length] of node.neighbors) {
        const distance = traveled[current] + length;
        if (distance >= traveled[neighbor]) continue;
        traveled[neighbor] = distance;
        previous[neighbor] = current;
        open.add(neighbor);
      }
    }
    return [slot];
  }

  function openWater(point) {
    const unit = point.clone().normalize();
    const anchor = new Vector3();
    if (oceanPoint(unit, point.length(), anchor)) return anchor;
    let best = null;
    let limit = 2.15 ** 2;
    for (const node of nodes) {
      const distance = node.point.distanceToSquared(point);
      if (distance >= limit) continue;
      best = node.point;
      limit = distance;
    }
    return best?.clone() ?? null;
  }

  return { canSwim, routesTo, pathTo, openWater, nodes };
}

export function createFishSchool(initialCount) {
  const navigation = createNavigation();
  const fish = [];
  const homeCenter = navigation.openWater(lagoonDirection.clone().multiplyScalar(CRUISE));
  const homeSlots = formation(homeCenter, MAX_FISH + 16, navigation);
  const spawnPoints = [...homeSlots, ...navigation.nodes.map(({ point }) => point)];
  const up = new Vector3();
  const goal = new Vector3();
  const steering = new Vector3();
  const separation = new Vector3();
  const nextPosition = new Vector3();
  const movement = new Vector3();
  const acceptedStep = new Vector3();
  const offset = new Vector3();
  const side = new Vector3();
  const normal = new Vector3();
  const intent = new Vector3();
  let destination = null;
  let destinationSlots = null;
  let elapsed = 0;
  let accumulator = 0;
  let nextShortcut = 0;

  function assignFormation() {
    const slots = destinationSlots.slice(0, fish.length);
    // Give the closest fish first choice and reserve each position only once.
    const order = [...fish].sort((a, b) => a.position.distanceToSquared(destination) - b.position.distanceToSquared(destination));
    for (const swimmer of order) {
      let index = 0;
      let distance = Infinity;
      for (let i = 0; i < slots.length; i += 1) {
        const squared = slots[i].distanceToSquared(swimmer.position);
        if (squared >= distance) continue;
        index = i;
        distance = squared;
      }
      swimmer.slot = slots.splice(index, 1)[0];
      swimmer.path = navigation.pathTo(swimmer.position, swimmer.slot);
      swimmer.waypoint = 0;
    }
  }

  function setCount(count) {
    fish.length = Math.min(count, fish.length);
    while (fish.length < count) {
      const index = fish.length;
      const home = homeSlots[index];
      const unoccupied = point => fish.every(other => other.position.distanceToSquared(point) >= MIN_DISTANCE_SQUARED);
      const spawn = unoccupied(home) ? home : spawnPoints.find(unoccupied);
      const up = spawn.clone().normalize();
      const heading = new Vector3(0, 1, 0).cross(up).normalize();
      fish.push({
        home, position: spawn.clone(), velocity: new Vector3(), heading,
        slot: home, path: navigation.pathTo(spawn, home), waypoint: 0, phase: index * GOLDEN_ANGLE,
      });
    }
    if (destination && count) assignFormation();
  }

  function summon(point) {
    const target = navigation.openWater(point);
    if (!target) return null;
    const slots = formation(target, MAX_FISH, navigation);
    if (slots.length < MAX_FISH) return null;
    destination = target;
    destinationSlots = slots;
    assignFormation();
    return destination;
  }

  function clearTarget() {
    destination = null;
    destinationSlots = null;
    for (const swimmer of fish) {
      swimmer.slot = swimmer.home;
      swimmer.path = navigation.pathTo(swimmer.position, swimmer.home);
      swimmer.waypoint = 0;
    }
  }

  function tryMove(swimmer, step) {
    const position = swimmer.position;
    nextPosition.copy(position).add(step);
    normal.copy(nextPosition).normalize();
    const floor = sampleCrustRadiusVec(normal) + planetConfig.swimBottomClearance;
    if (floor > TOP) return false;
    nextPosition.setLength(Math.max(floor, Math.min(nextPosition.length(), TOP)));
    acceptedStep.subVectors(nextPosition, position);
    const lengthSquared = acceptedStep.lengthSq();
    if (lengthSquared < 1e-9 || lengthSquared > 0.19 ** 2) return false;
    const reachSquared = (MIN_FISH_DISTANCE + Math.sqrt(lengthSquared)) ** 2;
    // Check the swept segment against every fish at its current accepted position.
    for (const other of fish) {
      if (other === swimmer) continue;
      offset.subVectors(other.position, position);
      if (offset.lengthSq() > reachSquared) continue;
      const nearest = Math.min(1, Math.max(0, offset.dot(acceptedStep) / lengthSquared));
      if (offset.addScaledVector(acceptedStep, -nearest).lengthSq() < MIN_DISTANCE_SQUARED) return false;
    }
    swimmer.position.copy(nextPosition);
    swimmer.velocity.copy(acceptedStep).multiplyScalar(1 / FIXED_STEP);
    return true;
  }

  function tick() {
    elapsed += FIXED_STEP;
    const shortcut = elapsed >= nextShortcut;
    if (shortcut) nextShortcut = elapsed + 0.45;

    for (const swimmer of fish) {
      const { position, velocity, path } = swimmer;
      const last = path.length - 1;
      if (swimmer.waypoint < last) {
        if (shortcut && navigation.canSwim(position, swimmer.slot)) swimmer.waypoint = last;
        else if (position.distanceToSquared(path[swimmer.waypoint]) < 1.15 ** 2 &&
          navigation.canSwim(position, path[swimmer.waypoint + 1])) swimmer.waypoint += 1;
      }
      goal.copy(path[swimmer.waypoint]);
      up.copy(position).normalize();
      if (swimmer.waypoint === last && position.distanceToSquared(goal) < 1) {
        const sway = destination ? 0.16 : 0.4;
        side.set(up.z, 0, -up.x).normalize();
        goal.addScaledVector(side, Math.sin(elapsed * 1.35 + swimmer.phase) * sway);
        goal.addScaledVector(steering.crossVectors(up, side), Math.cos(elapsed * 1.35 + swimmer.phase) * sway);
        if (!isInWater(goal, normal)) goal.copy(swimmer.slot);
      }

      steering.copy(goal).addScaledVector(up, -goal.dot(up));
      steering.addScaledVector(up, (goal.length() - position.length()) * 1.4).multiplyScalar(2.35).clampLength(0, 5.7);
      intent.copy(steering).normalize();
      const traveling = position.distanceToSquared(goal) > 0.75 ** 2;
      separation.set(0, 0, 0);
      for (const other of fish) {
        if (other === swimmer) continue;
        offset.subVectors(position, other.position);
        const squared = offset.lengthSq();
        if (squared >= 0.99 ** 2) continue;
        const distance = Math.sqrt(squared);
        if (traveling) offset.addScaledVector(intent, -0.9 * Math.min(0, offset.dot(intent)));
        separation.addScaledVector(offset, 6.3 * (0.99 - distance) / distance);
      }
      steering.add(separation).clampLength(0, 6.2);
      velocity.lerp(steering, 0.18);
      movement.copy(velocity).multiplyScalar(FIXED_STEP);
      if (movement.lengthSq() < 1e-9) continue;

      let moved = tryMove(swimmer, movement);
      if (!moved && traveling) {
        const turn = Math.sin(swimmer.phase + Math.floor(elapsed * 1.5) * 0.7) >= 0 ? 1 : -1;
        const altitude = Math.sin(swimmer.phase + 1.7) >= 0 ? 1 : -1;
        for (const angle of [0.36, -0.36, 0.93, -0.93, 1.64, -1.64]) {
          side.copy(intent).applyAxisAngle(up, angle * turn).multiplyScalar(0.077);
          if (tryMove(swimmer, side) ||
            tryMove(swimmer, side.addScaledVector(up, altitude * 0.069)) ||
            tryMove(swimmer, side.addScaledVector(up, -altitude * 0.138))) {
            moved = true;
            break;
          }
        }
      }
      if (!moved) velocity.set(0, 0, 0);
      else swimmer.heading.lerp(steering.copy(velocity).normalize(), 0.23).normalize();
    }
  }

  function update(dt) {
    accumulator += Math.min(dt, 0.09);
    while (accumulator >= FIXED_STEP) {
      tick();
      accumulator -= FIXED_STEP;
    }
  }

  setCount(initialCount);
  return { fish, summon, clearTarget, setCount, update, get destination() { return destination; } };
}

function formation(center, count, navigation) {
  const points = [];
  const up = center.clone().normalize();
  const east = new Vector3(0, 1, 0).cross(up).normalize();
  if (east.lengthSq() < 0.5) east.set(1, 0, 0);
  const north = new Vector3().crossVectors(up, east);
  const direction = new Vector3();
  const point = new Vector3();

  for (let i = 0; i < 1900 && points.length < count; i += 1) {
    const spread = Math.min(1.42, 0.46 * Math.sqrt(i) / center.length());
    const angle = i * GOLDEN_ANGLE;
    direction.copy(up).multiplyScalar(Math.cos(spread))
      .addScaledVector(east, Math.cos(angle) * Math.sin(spread))
      .addScaledVector(north, Math.sin(angle) * Math.sin(spread));
    const depth = i === 0 ? center.length() : center.length() + ((i % 4) - 1.5) * 0.37;
    if (!oceanPoint(direction, depth, point) || !navigation.canSwim(center, point)) continue;
    if (points.every(slot => slot.distanceToSquared(point) >= SLOT_DISTANCE_SQUARED)) points.push(point.clone());
  }

  if (points.length < count) {
    const distances = navigation.routesTo(center);
    const near = navigation.nodes.map((node, index) => ({ point: node.point, distance: distances[index] }))
      .filter(({ distance }) => Number.isFinite(distance)).sort((a, b) => a.distance - b.distance);
    for (const { point } of near) {
      if (points.length === count) break;
      if (points.every(slot => slot.distanceToSquared(point) >= SLOT_DISTANCE_SQUARED)) points.push(point);
    }
  }
  return points;
}
