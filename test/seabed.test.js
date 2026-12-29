import assert from "node:assert/strict";
import test from "node:test";
import { Scene } from "three";
import { createSeabed } from "../src/world/seabed.js";
import { createSchool } from "../src/fish-school.js";

const scene = new Scene();
const uniforms = { uPixels: { value: 1080 }, uZoom: { value: 1 } };
const bed = createSeabed(scene, uniforms);

test("the relief has depth, all habitats draw only their own vegetation and the wide view stays compact", () => {
  const floor = scene.getObjectByName("floor").geometry;
  floor.computeBoundingBox();
  const { min, max } = floor.boundingBox;
  assert.ok(max.y - min.y > 7 && max.z - min.z > 55);
  for (const mesh of scene.children) {
    for (const attribute of Object.values(mesh.geometry.attributes)) {
      assert.ok(attribute.array.every(Number.isFinite), mesh.name);
    }
  }
  const coral = scene.getObjectByName("coral");
  const count = coral.geometry.drawRange.count;
  uniforms.uZoom.value = 2.8;
  coral.onBeforeRender();
  assert.ok(coral.geometry.drawRange.count > count);
  uniforms.uZoom.value = 1;
  coral.onBeforeRender();
  assert.equal(coral.geometry.drawRange.count, count);
  for (let site = 0; site < 3; site++) {
    bed.select(site);
    const visible = scene.children.filter((m) => m.visible);
    assert.equal(visible.length, site === 2 ? 5 : 4);
    assert.equal(scene.getObjectByName("kelp").visible, site === 1);
    assert.equal(coral.visible, site !== 1);
    assert.equal(scene.getObjectByName("polyps").visible, site === 2);
    const triangles = visible
      .filter((m) => m.isMesh)
      .reduce((sum, { geometry: g }) => sum + Math.min(g.index.count, g.drawRange.count) / 3, 0);
    assert.ok(triangles < 150000, triangles + " seabed triangles");
  }
});

test("blade tips flex while the roots and joints stay attached", () => {
  for (const name of ["eelgrass", "kelp"]) {
    const { uv, flex, position } = scene.getObjectByName(name).geometry.attributes;
    let roots = 0,
      freeTips = 0;
    for (let i = 0; i < uv.count; i++) {
      if (uv.getY(i) === 0) {
        assert.equal(flex.getY(i), 0);
        if (flex.getX(i) === 0) {
          assert.ok(position.getY(i) < 2);
          roots++;
        }
      }
      if (uv.getY(i) === 1 && flex.getY(i) > 0) freeTips++;
    }
    assert.ok(roots > 100 && freeTips > 500);
  }
});

test("swimmers start clear of the reef and turn away from an approaching ledge", () => {
  const floorAt = (x, z) => bed.ceiling(x, z, 0);
  const school = createSchool(600, 16 / 9, 24, floorAt);
  for (const { pos: p } of school.fish) {
    if (p.z < -2) assert.ok(p.y > floorAt(p.x, p.z));
  }
  const wall = bed.ceiling(-17, -8, 0);
  assert.ok(wall > bed.ceiling(0, -8, 0) + 3);
  const f = school.fish[0];
  f.pos.set(-17, wall + 0.26, -8);
  f.vel.set(0, -1, -2);
  school.update(0.025);
  assert.ok(f.steer.y > 0 && f.steer.z > 0);
});
