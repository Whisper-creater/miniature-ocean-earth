import assert from "node:assert/strict";
import { test } from "node:test";
import { Vector3 } from "three";
import { createFishSchool, MAX_FISH, MIN_FISH_DISTANCE } from "../src/fish-school.js";

function meanDistance(fish, point) {
  return fish.reduce((sum, swimmer) => sum + swimmer.position.distanceTo(point), 0) / fish.length;
}

function assertSpacing(fish) {
  const clearanceSquared = (MIN_FISH_DISTANCE - 1e-6) ** 2;
  for (let i = 0; i < fish.length; i += 1) {
    const position = fish[i].position;
    for (let j = 0; j < i; j += 1) {
      if (!(position.distanceToSquared(fish[j].position) >= clearanceSquared)) {
        assert.fail(`fish ${i} and ${j} intersect or have an invalid position`);
      }
    }
  }
}

function move(school, seconds) {
  for (let step = 0; step < seconds * 45; step += 1) {
    school.update(1 / 45);
    assertSpacing(school.fish);
  }
}

test("a full school swims toward the selected water and spreads around individual positions", () => {
  const school = createFishSchool(MAX_FISH);
  assertSpacing(school.fish);
  const target = school.summon(new Vector3(1, -0.65, -0.5).setLength(13.23));
  assert.ok(target);
  const before = meanDistance(school.fish, target);

  move(school, 24);

  assert.ok(meanDistance(school.fish, target) < before * 0.45);
  const arrivals = school.fish.filter(fish => fish.position.distanceToSquared(fish.slot) < 1.2 ** 2);
  assert.ok(arrivals.length >= 200, `${arrivals.length} fish reached their positions`);
});

test("retargeting mid-swim and increasing the fish count preserves spacing", () => {
  const school = createFishSchool(90);
  assert.ok(school.summon(new Vector3(1, -0.65, -0.5).setLength(13.23)));
  move(school, 3);
  const target = school.summon(new Vector3(-0.28, -0.8, 1).setLength(13.23));
  assert.ok(target);
  school.setCount(MAX_FISH);
  assert.equal(school.fish.length, MAX_FISH);
  assertSpacing(school.fish);
  const before = meanDistance(school.fish, target);

  move(school, 12);

  assert.ok(meanDistance(school.fish, target) < before);
});
