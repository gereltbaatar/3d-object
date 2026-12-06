"""Single-photo 3D generation with Microsoft TRELLIS.2 on its free Hugging Face Space."""

import os
import re
import shutil
import subprocess
import tempfile

import numpy as np
import trimesh
from gradio_client import Client, handle_file

from object_capture import DENSE_POINTS, mesh_size_cm, mtl_maps, sample_surface
from ply_io import write_ply

SPACE = "microsoft/TRELLIS.2"
RESOLUTION = "1024"
DECIMATION_TARGET = 150_000
TEXTURE_SIZE = 2048


def run(photo_path: str, out_dir: str, on_progress) -> dict:
    """Generate a textured mesh from one photo, laid out like an Object Capture job."""
    client = Client(SPACE, token=os.environ.get("HF_TOKEN") or None, verbose=False)
    on_progress(0.05)
    try:
        client.predict(api_name="/start_session")
        prompt = client.predict(handle_file(photo_path), api_name="/preprocess_image")
        on_progress(0.15)
        client.predict(handle_file(prompt), 0, RESOLUTION, api_name="/image_to_3d")
        on_progress(0.75)
        _, glb_path = client.predict(DECIMATION_TARGET, TEXTURE_SIZE, api_name="/extract_glb")
    except Exception as e:  # noqa: BLE001 - the Space reports quota and queue errors as generic exceptions
        wait = re.search(r"Try again in ([\d:]+)", str(e))
        if "quota" in str(e).lower():
            raise RuntimeError("Hugging Face-ийн үнэгүй GPU хязгаар дууслаа."
                               + (f" {wait.group(1)}-ийн дараа дахин оролдоно уу." if wait else "")) from e
        raise RuntimeError(f"Hugging Face дээрх TRELLIS.2 алдаа гаргалаа: {e}") from e
    on_progress(0.9)
    result = convert(glb_path, out_dir)
    on_progress(1.0)
    return result


def convert(glb_path: str, out_dir: str) -> dict:
    """Write obj/, model.usdz and dense.ply for a generated GLB."""
    mesh = trimesh.load(glb_path, force="mesh")
    # AR Quick Look puts the origin on the floor, so stand the model on y = 0.
    low, high = mesh.bounds
    mesh.apply_translation([-(low[0] + high[0]) / 2, -low[1], -(low[2] + high[2]) / 2])

    obj_dir = os.path.join(out_dir, "obj")
    os.makedirs(obj_dir, exist_ok=True)
    obj_path = os.path.join(obj_dir, "model.obj")
    mesh.export(obj_path)
    maps = mtl_maps(obj_dir, next(f for f in os.listdir(obj_dir) if f.endswith(".mtl")))
    color_map = os.path.join(obj_dir, maps["color"]) if "color" in maps else None

    _write_usdz(mesh, color_map, os.path.join(out_dir, "model.usdz"))
    points = sample_surface(obj_path, color_map, DENSE_POINTS)
    write_ply(os.path.join(out_dir, "dense.ply"), points)
    return {"size_cm": mesh_size_cm(obj_path)}


# trimesh's own version takes minutes without scipy installed.
def _vertex_normals(mesh):
    normals = np.zeros_like(mesh.vertices)
    np.add.at(normals, mesh.faces.ravel(), np.repeat(mesh.face_normals * mesh.area_faces[:, None], 3, axis=0))
    return normals / np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)


def _vec(rows, fmt):
    return "[" + ", ".join(fmt % tuple(r) for r in rows) + "]"


# Same prim layout as Object Capture's USDZ, so write_ar_usdz can rescale and restyle it.
def _write_usdz(mesh, color_map, usdz_path):
    uv = getattr(mesh.visual, "uv", None)
    with tempfile.TemporaryDirectory() as tmp:
        texture = ""
        if color_map and uv is not None:
            shutil.copy(color_map, os.path.join(tmp, "color.png"))
            texture = _TEXTURE.format(st=_vec(uv, "(%.6f, %.6f)"))
        usda = _LAYER.format(
            points=_vec(mesh.vertices, "(%.5f, %.5f, %.5f)"),
            normals=_vec(_vertex_normals(mesh), "(%.4f, %.4f, %.4f)"),
            counts="[" + ", ".join(["3"] * len(mesh.faces)) + "]",
            indices="[" + ", ".join(map(str, np.asarray(mesh.faces).ravel())) + "]",
            st=texture and _ST.format(st=_vec(uv, "(%.6f, %.6f)")),
            diffuse=_DIFFUSE_TEXTURED if texture else _DIFFUSE_FLAT,
            texture=texture,
        )
        with open(os.path.join(tmp, "model.usda"), "w") as f:
            f.write(usda)
        files = ["model.usdc"] + (["color.png"] if texture else [])
        for cmd in (["usdcat", "model.usda", "-o", "model.usdc"], ["usdzip", usdz_path, *files]):
            result = subprocess.run(cmd, cwd=tmp, capture_output=True, text=True)
            if result.returncode != 0:
                raise RuntimeError("Could not package the AI model: " + result.stderr[-300:])


_LAYER = """#usda 1.0
(
    defaultPrim = "Model"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "Model" (
    kind = "component"
)
{{
    def Mesh "Mesh" (
        prepend apiSchemas = ["MaterialBindingAPI"]
    )
    {{
        point3f[] points = {points}
        normal3f[] normals = {normals} (
            interpolation = "vertex"
        )
        int[] faceVertexCounts = {counts}
        int[] faceVertexIndices = {indices}
{st}
        uniform token subdivisionScheme = "none"
        rel material:binding = </Model/Materials/Material>
    }}

    def Scope "Materials"
    {{
        def Material "Material"
        {{
            token outputs:surface.connect = </Model/Materials/Material/Surface.outputs:surface>

            def Shader "Surface"
            {{
                uniform token info:id = "UsdPreviewSurface"
{diffuse}
                float inputs:roughness = 0.9
                float inputs:metallic = 0
                token outputs:surface
            }}
{texture}
        }}
    }}
}}
"""

_ST = """        texCoord2f[] primvars:st = {st} (
            interpolation = "vertex"
        )"""

_DIFFUSE_TEXTURED = "                color3f inputs:diffuseColor.connect = </Model/Materials/Material/Diffuse.outputs:rgb>"
_DIFFUSE_FLAT = "                color3f inputs:diffuseColor = (0.8, 0.8, 0.8)"

_TEXTURE = """
            def Shader "Diffuse"
            {{
                uniform token info:id = "UsdUVTexture"
                asset inputs:file = @color.png@
                token inputs:sourceColorSpace = "sRGB"
                float2 inputs:st.connect = </Model/Materials/Material/Reader.outputs:result>
                float3 outputs:rgb
            }}

            def Shader "Reader"
            {{
                uniform token info:id = "UsdPrimvarReader_float2"
                string inputs:varname = "st"
                float2 outputs:result
            }}"""
