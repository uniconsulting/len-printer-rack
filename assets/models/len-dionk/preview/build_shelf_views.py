"""Render uncropped shelf images from the adjacent GLBs (moderngl, numpy, Pillow)."""

import json
import math
from pathlib import Path
import struct

import moderngl
import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parent
VARIANTS = ("engraved", "flush", "raised")
SIZE = (1000, 760)
VERTEX = np.dtype([("position", "<i2", 3), ("pad1", "i2"),
                   ("normal", "i1", 3), ("pad2", "i1")])

SHADOW_VERTEX = """
#version 330
in vec3 position;
uniform mat3 light_view;
void main() {
    vec3 point = light_view * position;
    gl_Position = vec4(point.xy / 0.88, -point.z / 1.2, 1.0);
}
"""

IMAGE_VERTEX = """
#version 330
in vec3 position;
in vec3 normal;
uniform mat3 camera;
uniform vec2 center;
uniform vec2 scale;
out vec3 surface_position;
out vec3 surface_normal;
void main() {
    vec3 point = camera * position;
    gl_Position = vec4((point.xy - center) * scale, -point.z, 1.0);
    surface_position = position;
    surface_normal = normal;
}
"""

IMAGE_FRAGMENT = """
#version 330
uniform mat3 light_view;
uniform mat3 camera;
uniform vec3 material;
uniform sampler2D shadows;
in vec3 surface_position;
in vec3 surface_normal;
out vec4 color;
void main() {
    vec3 n = normalize(surface_normal);
    vec3 key = vec3(light_view[0].z, light_view[1].z, light_view[2].z);
    float diffuse = max(dot(n, key), 0.0);
    vec3 light_point = light_view * surface_position;
    vec3 uvz = vec3(light_point.xy / 0.88, -light_point.z / 1.2) * 0.5 + 0.5;
    vec2 sample_step = 1.0 / vec2(textureSize(shadows, 0));
    float exposed = 0.0;
    float bias = 0.00055 + (1.0 - diffuse) * 0.00065;
    for (int x = -1; x <= 1; x++) {
        for (int y = -1; y <= 1; y++) {
            exposed += step(uvz.z - bias, texture(shadows, uvz.xy + vec2(x, y) * sample_step * 3.0).r);
        }
    }
    float cavity = (1.0 - smoothstep(0.30, 0.31, length(surface_position.xz))) *
                   (1.0 - smoothstep(-0.15, 0.30, surface_position.y));
    vec3 view_dir = vec3(camera[0].z, camera[1].z, camera[2].z);
    float fill = 0.26 * max(dot(n, normalize(vec3(0.6, 0.1, 0.8))), 0.0);
    float gloss = 0.10 * pow(max(dot(n, normalize(view_dir + key)), 0.0), 16.0);
    float illumination = 0.28 - 0.19 * cavity + fill + (0.71 * diffuse + gloss) * exposed / 9.0;
    vec3 linear = material * illumination;
    color = vec4(pow(clamp(linear, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}
"""

FLOOR_FRAGMENT = """
#version 330
uniform mat3 light_view;
uniform sampler2D shadows;
uniform vec2 image_size;
in vec3 surface_position;
out vec4 color;
void main() {
    vec3 point = light_view * surface_position;
    vec3 uvz = vec3(point.xy / 0.88, -point.z / 1.2) * 0.5 + 0.5;
    vec2 sample_step = 1.0 / vec2(textureSize(shadows, 0));
    float contact = 0.0;
    float softened = 0.0;
    for (int x = -3; x <= 3; x++) {
        for (int y = -3; y <= 3; y++) {
            vec2 tap = vec2(x, y) * sample_step;
            contact += step(texture(shadows, uvz.xy + tap * 4.0).r + 0.0015, uvz.z);
            softened += step(texture(shadows, uvz.xy + tap * 29.0).r + 0.0015, uvz.z);
        }
    }
    vec2 from_edge = 0.5 - abs(gl_FragCoord.xy / image_size - 0.5);
    float matte = smoothstep(0.0, 0.13, min(from_edge.x, from_edge.y));
    float ambient = max(0.0, 1.0 - length(surface_position.xz) / 0.9);
    float shadow = (0.13 * contact + 0.23 * softened) / 49.0 + ambient * 0.15;
    color = vec4(0.105, 0.18, 0.125, shadow * matte);
}
"""


def read_meshes(path):
    glb = path.read_bytes()
    json_size = struct.unpack_from("<I", glb, 12)[0]
    model = json.loads(glb[20:20 + json_size])
    binary_start = 28 + json_size

    def content(accessor_id):
        accessor = model["accessors"][accessor_id]
        view = model["bufferViews"][accessor["bufferView"]]
        start = binary_start + view["byteOffset"]
        return glb[start:start + view["byteLength"]]

    for primitive in model["meshes"][0]["primitives"]:
        packed = np.frombuffer(content(primitive["attributes"]["POSITION"]), dtype=VERTEX)
        positions = packed["position"].astype("f4") / 32767
        normals = packed["normal"].astype("f4") / 127
        material = model["materials"][primitive["material"]]["pbrMetallicRoughness"]["baseColorFactor"]
        yield positions, normals, content(primitive["indices"]), material[:3]


def rotation(yaw, pitch):
    cy, sy, cp, sp = math.cos(yaw), math.sin(yaw), math.cos(pitch), math.sin(pitch)
    return np.array([[cy, 0, sy], [sp * sy, cp, -sp * cy], [-cp * sy, sp, cp * cy]])


def matrix_bytes(matrix):
    return matrix.T.astype("f4").tobytes()


def main():
    ctx = moderngl.create_standalone_context()
    size = tuple(dimension * 2 for dimension in SIZE)
    shadow_program = ctx.program(vertex_shader=SHADOW_VERTEX, fragment_shader="#version 330\nvoid main() {}")
    image_program = ctx.program(vertex_shader=IMAGE_VERTEX, fragment_shader=IMAGE_FRAGMENT)
    floor_program = ctx.program(vertex_shader=IMAGE_VERTEX, fragment_shader=FLOOR_FRAGMENT)
    depth = ctx.depth_texture((2304, 2304))
    depth.compare_func = ""
    depth.repeat_x = depth.repeat_y = False
    depth.filter = (moderngl.NEAREST, moderngl.NEAREST)
    shadow = ctx.framebuffer(depth_attachment=depth)
    target = ctx.simple_framebuffer(size, components=4)
    ctx.enable(moderngl.DEPTH_TEST | moderngl.CULL_FACE)
    light_z = np.array([-0.33, 0.88, 0.39])
    light_z /= np.linalg.norm(light_z)
    light_x = np.cross([0, 1, 0], light_z)
    light_x /= np.linalg.norm(light_x)
    light_view = np.array([light_x, np.cross(light_z, light_x), light_z])
    for program in (shadow_program, image_program, floor_program):
        program["light_view"].write(matrix_bytes(light_view))
    depth.use(0)
    image_program["shadows"].value = 0
    floor_program["shadows"].value = 0
    floor_program["image_size"].value = size
    views = {"cover": rotation(-0.20, 0.64), "top": rotation(0, math.pi / 2)}
    data = {variant: list(read_meshes(ROOT / f"{variant}.glb")) for variant in VARIANTS}
    envelope = np.concatenate([positions for meshes in data.values() for positions, *_ in meshes])
    floor_level = envelope[:, 1].min() - 0.002
    floor = ctx.buffer(np.array([[-1.4, floor_level, 1.4], [1.4, floor_level, 1.4],
                                 [-1.4, floor_level, -1.4], [1.4, floor_level, -1.4]], dtype="f4").tobytes())
    floor_mesh = ctx.vertex_array(floor_program, [(floor, "3f", "position")])

    for variant, meshes in data.items():
        sources = []
        for positions, normals, indices, material in meshes:
            index = ctx.buffer(indices)
            vertices = ctx.buffer(np.column_stack((positions, normals)).astype("f4").tobytes())
            mask = ctx.vertex_array(shadow_program, [(vertices, "3f 12x", "position")], index, index_element_size=2)
            lit = ctx.vertex_array(image_program, [(vertices, "3f 3f", "position", "normal")], index, index_element_size=2)
            sources.append((mask, lit, material))
        shadow.use()
        shadow.clear()
        for mask, *_ in sources:
            mask.render()

        for name, camera in views.items():
            projected = envelope @ camera[:2].T
            lower, upper = projected.min(axis=0), projected.max(axis=0)
            pixel_scale = min(np.array(SIZE) * 0.86 / (upper - lower))
            for program in [image_program, floor_program]:
                program["camera"].write(matrix_bytes(camera))
                program["center"].value = (upper + lower) / 2
                program["scale"].value = 2 * pixel_scale / np.array(SIZE)
            target.use()
            target.clear(0, 0, 0, 0)
            if name == "cover":
                floor_mesh.render(mode=moderngl.TRIANGLE_STRIP)
            for _, lit, material in sources:
                image_program["material"].value = material
                lit.render()
            rendered = Image.frombytes("RGBA", size, target.read(components=4)).transpose(Image.Transpose.FLIP_TOP_BOTTOM)
            rendered = rendered.resize(SIZE, Image.Resampling.LANCZOS)
            path = ROOT / f"{variant}-{name}.webp"
            rendered.save(path, quality=90, method=6)
            print(f"{path.name}: {path.stat().st_size:,} bytes")
            if name == "cover":
                # All variants use one camera and the same part of the near rim.
                detail = rendered.crop((335, 320, 666, 376))
                detail.save(ROOT / f"{variant}-detail.webp", quality=88, method=6)


if __name__ == "__main__":
    main()
