"""Build the browser GLBs from the supplied STL ZIPs (numpy, fast-simplification).

Run with Python from any directory. STL files stay in their original archives.
The display meshes use the same outer shell for all three build configurations.
The indexed quantized meshes are meant for viewing; downloads use the original CAD.
"""

import json
import math
from pathlib import Path
import struct
from zipfile import ZipFile

import fast_simplification
import numpy as np


OUTPUT = Path(__file__).resolve().parent
STL_TRIANGLE = np.dtype([
    ("normal", "<f4", (3,)), ("points", "<f4", (3, 3)), ("attribute", "<u2"),
])
# glTF requires each vertex attribute to begin on a four-byte boundary.
VERTEX = np.dtype([
    ("position", "<i2", (3,)), ("position_padding", "<i2"),
    ("normal", "i1", (3,)), ("normal_padding", "i1"),
])
SHARP_EDGE = math.cos(math.radians(38))


def load_stl(data):
    count = struct.unpack_from("<I", data, 80)[0]
    triangles = np.frombuffer(data, dtype=STL_TRIANGLE, count=count, offset=84)
    points, corners = np.unique(triangles["points"].reshape(-1, 3), axis=0, return_inverse=True)
    return points, corners.reshape(-1, 3)


def indexed_normals(points, faces):
    """Average neighboring face normals where the CAD surface is smooth."""
    triangles = points[faces]
    face_normals = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    areas = np.linalg.norm(face_normals, axis=1)
    nondegenerate = areas > 1e-10
    faces = faces[nondegenerate]
    face_normals = face_normals[nondegenerate] / areas[nondegenerate, None]
    groups = [[] for _ in points]
    positions = []
    normal_sums = []
    corners = np.empty(faces.shape, dtype=np.uint32)
    for face_index, face in enumerate(faces):
        normal = face_normals[face_index]
        for corner, point_index in enumerate(face):
            for reference_normal, vertex_index in groups[point_index]:
                if np.dot(normal, reference_normal) >= SHARP_EDGE:
                    normal_sums[vertex_index] += normal
                    break
            else:
                vertex_index = len(positions)
                groups[point_index].append((normal, vertex_index))
                positions.append(points[point_index])
                normal_sums.append(normal.copy())
            corners[face_index, corner] = vertex_index

    normals = np.asarray(normal_sums)
    normals /= np.linalg.norm(normals, axis=1, keepdims=True)
    return np.asarray(positions), normals, corners


def pack_surface(stl, target):
    points, faces = load_stl(stl)
    points, faces = fast_simplification.simplify(points, faces, target_count=target, preserve_border=True)
    # Convert the Z-up CAD coordinates to Y-up glTF, centered on the vessel.
    points = points[:, (0, 2, 1)]
    points[:, 1] -= 30
    points[:, 2] *= -1
    positions, normals, indices = indexed_normals(points, faces)
    if len(positions) > np.iinfo(np.uint16).max:
        raise ValueError(f"16-bit index limit exceeded: {len(positions)} vertices")
    if np.max(np.abs(positions)) > 100:
        raise ValueError("Positions exceed the 100 mm range of the preview mesh")
    vertices = np.zeros(len(positions), dtype=VERTEX)
    vertices["position"] = np.rint(positions * (32767 / 100)).astype("<i2")
    vertices["normal"] = np.rint(normals * 127).astype("i1")
    return vertices, indices.astype("<u2")


def write_glb(path, surfaces):
    data = bytearray()
    buffer_views = []
    accessors = []
    primitives = []

    def add_buffer_view(content, **properties):
        data.extend(bytes(-len(data) % 4))
        index = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": len(data), "byteLength": content.nbytes, **properties})
        data.extend(content.tobytes())
        return index

    for material, (vertices, indices) in enumerate(surfaces):
        vertex_view = add_buffer_view(vertices, target=34962, byteStride=VERTEX.itemsize)
        index_view = add_buffer_view(indices, target=34963)
        first_accessor = len(accessors)
        positions = vertices["position"]
        accessors.extend([
            {"bufferView": vertex_view, "byteOffset": 0, "componentType": 5122, "normalized": True,
             "count": len(vertices), "type": "VEC3", "min": positions.min(axis=0).tolist(),
             "max": positions.max(axis=0).tolist()},
            {"bufferView": vertex_view, "byteOffset": 8, "componentType": 5120, "normalized": True,
             "count": len(vertices), "type": "VEC3"},
            {"bufferView": index_view, "componentType": 5123, "count": indices.size, "type": "SCALAR"},
        ])
        primitives.append({
            "attributes": {"POSITION": first_accessor, "NORMAL": first_accessor + 1},
            "indices": first_accessor + 2, "material": material,
        })

    data.extend(bytes(-len(data) % 4))
    colors = [[0.04, 0.53, 0.25, 1], [0.95, 0.95, 0.89, 1]]
    model = {
        "asset": {"version": "2.0", "generator": "Лён Лаб"},
        "extensionsUsed": ["KHR_mesh_quantization"],
        "extensionsRequired": ["KHR_mesh_quantization"],
        "scene": 0, "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "scale": [0.1, 0.1, 0.1]}],
        "meshes": [{"primitives": primitives}],
        "materials": [{"pbrMetallicRoughness": {"baseColorFactor": color, "metallicFactor": 0, "roughnessFactor": 0.82}}
                      for color in colors[:len(surfaces)]],
        "buffers": [{"byteLength": len(data)}], "bufferViews": buffer_views, "accessors": accessors,
    }
    document = json.dumps(model, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    document += b" " * (-len(document) % 4)
    size = 12 + 8 + len(document) + 8 + len(data)
    with path.open("wb") as handle:
        handle.write(struct.pack("<4sII", b"glTF", 2, size))
        handle.write(struct.pack("<I4s", len(document), b"JSON"))
        handle.write(document)
        handle.write(struct.pack("<I4s", len(data), b"BIN\x00"))
        handle.write(data)


def main():
    for variant in ("engraved", "flush", "raised"):
        with ZipFile(OUTPUT.parent / variant / "model.stl.zip") as archive:
            surface_names = sorted(name for name in archive.namelist() if name.endswith(".stl"))
            surfaces = [pack_surface(archive.read(name), 18_000 if name.endswith("-white.stl") else 40_000)
                        for name in surface_names]
        path = OUTPUT / f"{variant}.glb"
        write_glb(path, surfaces)
        print(f"{path.name}: {path.stat().st_size:,} bytes, "
              f"{sum(len(indices) for _, indices in surfaces):,} triangles")


if __name__ == "__main__":
    main()
