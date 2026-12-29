"""Bake the CC0 Acropora secale scan to two levels of detail inside Blender."""
import json
import math
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

source, target = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(Path(source).resolve()))
scan = next(obj for obj in bpy.context.scene.objects if obj.type == "MESH")
bpy.context.view_layer.objects.active = scan
scan.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
mesh = bmesh.new()
mesh.from_mesh(scan.data)

# Remove the museum plinth and weld seams left over from the UV atlas.
bmesh.ops.delete(mesh, geom=[v for v in mesh.verts if v.co.z < .306], context="VERTS")
bmesh.ops.remove_doubles(mesh, verts=list(mesh.verts), dist=.00035)
mesh.to_mesh(scan.data)
mesh.free()
scan.data.update()

directions = []
for j in range(48):
    z = 2 * (j + .5) / 48 - 1
    a = 2.399963 * j
    r = math.sqrt(1 - z*z)
    directions.append(Vector((r * math.cos(a), r * math.sin(a), z)))


def bake(budget):
    obj = scan.copy()
    obj.data = scan.data.copy()
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    modifier = obj.modifiers.new("Decimate", "DECIMATE")
    modifier.ratio = budget / len(obj.data.polygons)
    modifier.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    data = obj.data
    data.calc_loop_triangles()
    # Bake visibility at each vertex so the branch interiors remain in
    # shade without a per-frame shadow map or extra material textures.
    tree = BVHTree.FromPolygons([v.co for v in data.vertices],
                                [tri.vertices[:] for tri in data.loop_triangles],
                                all_triangles=True)
    points, indices = [], []
    for vert in data.vertices:
        p, n = vert.co, vert.normal
        origin = p + n * .006
        total = weight = 0.0
        for d in directions:
            w = n.dot(d) * (.6 + .4*d.z)
            if w <= 0:
                continue
            hit = tree.ray_cast(origin, d, .48)[-1]
            total += w * (1 if hit is None else hit/.48)
            weight += w
        points.extend((round(1000*p.x), round(1000*(p.z-.306)), round(-1000*p.y),
                       round(255*total/max(weight, .001))))
    for tri in data.loop_triangles:
        indices.extend(tri.vertices[:])
    print("Packed", len(data.vertices), "vertices", len(indices)//3, "triangles")
    return {"vertices": points, "indices": indices}


result = [bake(9400), bake(2700)]
Path(target).write_text(json.dumps(result, separators=(",", ":")) + "\n", encoding="utf-8")
