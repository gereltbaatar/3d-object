"""Textured mesh reconstruction via Apple Object Capture (macOS, Apple silicon)."""

import os
import platform
import re
import shutil
import subprocess
import tempfile
import zipfile

import cv2
import numpy as np

from ply_io import write_ply

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SWIFT_SRC = os.path.join(BASE_DIR, "tools", "object_capture.swift")
BINARY = os.path.join(BASE_DIR, "bin", "object-capture")
TIMEOUT_SECONDS = 30 * 60
DENSE_POINTS = 200_000

_support = None


def _ensure_binary() -> None:
    if os.path.exists(BINARY) and os.path.getmtime(BINARY) >= os.path.getmtime(SWIFT_SRC):
        return
    if shutil.which("xcrun") is None:
        raise RuntimeError("Xcode command line tools are needed to build the Object Capture helper.")
    os.makedirs(os.path.dirname(BINARY), exist_ok=True)
    result = subprocess.run(["xcrun", "swiftc", "-O", SWIFT_SRC, "-o", BINARY],
                            capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError("Could not build the Object Capture helper: " + result.stderr[-500:])


def support_status() -> tuple:
    """Return (supported, reason)."""
    global _support
    if _support is not None:
        return _support
    if platform.system() != "Darwin":
        _support = (False, "Full mesh mode needs macOS (Apple Object Capture).")
        return _support
    try:
        _ensure_binary()
        out = subprocess.run([BINARY, "--check"], capture_output=True, text=True, timeout=60).stdout
        ok = out.strip() == "supported"
        _support = (ok, "" if ok else "This Mac does not support Object Capture.")
    except (RuntimeError, OSError, subprocess.TimeoutExpired) as e:
        _support = (False, str(e))
    return _support


def run(images_dir: str, out_dir: str, detail: str, on_progress) -> dict:
    """Build a textured mesh; returns {obj, usdz, warnings} with paths relative to out_dir."""
    _ensure_binary()
    warnings, error = [], None
    proc = subprocess.Popen([BINARY, images_dir, out_dir, detail],
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        for line in proc.stdout:
            line = line.strip()
            if line.startswith("progress "):
                on_progress(float(line.split()[1]))
            elif line.startswith("warning: "):
                warnings.append(line[len("warning: "):])
            elif line.startswith("error: "):
                error = line[len("error: "):]
        proc.wait(timeout=TIMEOUT_SECONDS)
    except subprocess.TimeoutExpired:
        proc.kill()
        raise RuntimeError("Object Capture took too long and was stopped.")

    if proc.returncode != 0:
        raise RuntimeError(error or f"Object Capture failed (exit code {proc.returncode}).")

    obj_dir = os.path.join(out_dir, "obj")
    objs = sorted(f for f in os.listdir(obj_dir) if f.endswith(".obj")) if os.path.isdir(obj_dir) else []
    if not objs:
        raise RuntimeError("Object Capture finished but produced no model.")
    mtls = sorted(f for f in os.listdir(obj_dir) if f.endswith(".mtl"))
    maps = mtl_maps(obj_dir, mtls[0]) if mtls else {}
    color_map = os.path.join(obj_dir, maps["color"]) if "color" in maps else None
    points = sample_surface(os.path.join(obj_dir, objs[0]), color_map, DENSE_POINTS)
    write_ply(os.path.join(out_dir, "dense.ply"), points)
    return {
        "obj": "obj/" + objs[0],
        "mtl": ("obj/" + mtls[0]) if mtls else None,
        "textures": {kind: "obj/" + name for kind, name in maps.items()},
        "usdz": "model.usdz" if os.path.exists(os.path.join(out_dir, "model.usdz")) else None,
        "ply": "dense.ply",
        "num_points": len(points),
        "size_cm": mesh_size_cm(os.path.join(obj_dir, objs[0])),
        "warnings": warnings,
    }


def mesh_size_cm(obj_path):
    """Return the mesh's [width, height, depth] in centimetres (Object Capture works in metres)."""
    with open(obj_path) as f:
        verts = np.array([line.split()[1:4] for line in f if line.startswith("v ")], dtype=np.float64)
    if len(verts) == 0:
        return [0.0, 0.0, 0.0]
    return (np.ptp(verts, axis=0) * 100).round(1).tolist()


def normalize_material(raw):
    """Clamp a material dict from the client to safe values; None means "unchanged"."""
    if not isinstance(raw, dict):
        return None

    def num(key, default, lo, hi):
        try:
            return min(max(float(raw.get(key, default)), lo), hi)
        except (TypeError, ValueError):
            return default

    def color(key, default):
        value = str(raw.get(key, default))
        return value.lower() if re.fullmatch(r"#[0-9a-fA-F]{6}", value) else default

    return {
        "roughness": num("roughness", 0.9, 0.0, 1.0),
        "metalness": num("metalness", 0.0, 0.0, 1.0),
        "clearcoat": num("clearcoat", 0.0, 0.0, 1.0),
        "brightness": num("brightness", 1.0, 0.2, 3.0),
        "saturation": num("saturation", 1.0, 0.0, 2.0),
        "tint": color("tint", "#ffffff"),
        "baseColor": color("baseColor", "#d8d2c8"),
        "useTexture": bool(raw.get("useTexture", True)),
    }


def write_ar_usdz(out_dir, height_cm=None, material=None):
    """Write ar.usdz: model.usdz resized to `height_cm` tall and with `material` applied."""
    out_dir = os.path.abspath(out_dir)
    obj_dir = os.path.join(out_dir, "obj")
    obj_name = next(f for f in os.listdir(obj_dir) if f.endswith(".obj"))
    scale = 1.0
    if height_cm:
        current_height = mesh_size_cm(os.path.join(obj_dir, obj_name))[1]
        if current_height <= 0:
            raise RuntimeError("The model has no height to scale from.")
        scale = height_cm / current_height

    with tempfile.TemporaryDirectory() as tmp:
        src_dir = os.path.join(tmp, "src")
        with zipfile.ZipFile(os.path.join(out_dir, "model.usdz")) as zf:
            zf.extractall(src_dir)
        layer = next(f for f in os.listdir(src_dir) if f.endswith((".usdc", ".usda")))
        overrides = _material_overrides(src_dir, layer, material) if material else ""
        wrapper = os.path.join(tmp, "ar.usda")
        with open(wrapper, "w") as f:
            f.write(_AR_WRAPPER.format(scale=scale, layer=layer, overrides=overrides))
        partial = os.path.join(out_dir, "ar.partial.usdz")
        # --arkitAsset flattens the stage and packages its textures the way AR Quick Look expects.
        result = subprocess.run(["usdzip", "--arkitAsset", wrapper, partial],
                                cwd=tmp, capture_output=True, text=True)
        if result.returncode != 0 or not os.path.exists(partial):
            raise RuntimeError("Could not package the AR model: " + result.stderr[-300:])
        os.replace(partial, os.path.join(out_dir, "ar.usdz"))
    return scale


_AR_WRAPPER = """#usda 1.0
(
    defaultPrim = "Root"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "Root"
{{
    double3 xformOp:scale = ({scale}, {scale}, {scale})
    uniform token[] xformOpOrder = ["xformOp:scale"]

    def Xform "Model" (
        prepend references = @./src/{layer}@
    )
    {{
{overrides}
    }}
}}
"""


def _srgb_to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _linear_to_srgb(c):
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


def _hex_linear(value):
    return _srgb_to_linear(np.array([int(value[i:i + 2], 16) / 255 for i in (1, 3, 5)]))


# Same math as the web viewer's shader, so AR matches what was previewed.
def _bake_color(src_path, dst_path, material):
    img = cv2.imread(src_path, cv2.IMREAD_COLOR)
    if img is None:
        raise RuntimeError("Could not read the model's color texture.")
    lin = _srgb_to_linear(img[:, :, ::-1].astype(np.float32) / 255)
    lin = lin * _hex_linear(material["tint"]) * material["brightness"]
    lum = lin @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    lin = lum[:, :, None] + (lin - lum[:, :, None]) * material["saturation"]
    out = _linear_to_srgb(np.clip(lin, 0, 1)) * 255
    cv2.imwrite(dst_path, out.round().astype(np.uint8)[:, :, ::-1])


def _material_overrides(src_dir, layer, material):
    text = subprocess.run(["usdcat", os.path.join(src_dir, layer)], capture_output=True, text=True).stdout
    surface = re.search(r"outputs:surface\.connect = <(/[^>.]+)\.outputs:surface>", text)
    diffuse = re.search(r"inputs:diffuseColor\.connect = <(/[^>.]+)\.outputs:rgb>", text)
    if not surface:
        raise RuntimeError("Could not find the model's material.")

    overrides = {
        _below_root(surface.group(1)): [
            f"float inputs:roughness = {material['roughness']:.4f}",
            f"float inputs:metallic = {material['metalness']:.4f}",
            f"float inputs:clearcoat = {material['clearcoat']:.4f}",
            "float inputs:clearcoatRoughness = 0.08",
        ]
    }
    if diffuse:
        tex_lines = []
        if material["useTexture"]:
            identity = (material["tint"] == "#ffffff" and material["brightness"] == 1.0
                        and material["saturation"] == 1.0)
            source = re.search(re.escape(diffuse.group(1).rsplit("/", 1)[1]) + r'".*?asset inputs:file = @([^@]+)@',
                               text, re.S)
            if not identity and source:
                rel = source.group(1)
                edited = os.path.join(os.path.dirname(rel), "color_edited.png")
                _bake_color(os.path.join(src_dir, rel), os.path.join(src_dir, edited), material)
                tex_lines.append(f"asset inputs:file = @./src/{edited}@")
        else:
            r, g, b = _hex_linear(material["baseColor"]) * material["brightness"]
            tex_lines += ["float4 inputs:scale = (0, 0, 0, 0)",
                          f"float4 inputs:bias = ({r:.4f}, {g:.4f}, {b:.4f}, 1)"]
        if tex_lines:
            overrides[_below_root(diffuse.group(1))] = tex_lines
    return _render_overs(overrides, "        ")


def _below_root(prim_path):
    return tuple(prim_path.strip("/").split("/")[1:])


def _render_overs(overrides, indent):
    tree = {}
    for path, lines in overrides.items():
        node = tree
        for part in path:
            node = node.setdefault(part, {})
        node.setdefault("", []).extend(lines)

    def render(node, pad):
        out = []
        for name, child in node.items():
            if name == "":
                continue
            out += [f'{pad}over "{name}"', f"{pad}{{"]
            out += [f"{pad}    {line}" for line in child.get("", [])]
            out += render(child, pad + "    ")
            out.append(f"{pad}}}")
        return out

    return "\n".join(render(tree, indent))


def mtl_maps(obj_dir, mtl_name):
    keys = {"map_kd": "color", "norm": "normal", "map_bump": "normal", "bump": "normal", "map_ao": "ao"}
    maps = {}
    with open(os.path.join(obj_dir, mtl_name)) as f:
        for line in f:
            parts = line.split()
            kind = keys.get(parts[0].lower()) if len(parts) >= 2 else None
            if kind and kind not in maps and os.path.exists(os.path.join(obj_dir, parts[-1])):
                maps[kind] = parts[-1]
    return maps


def sample_surface(obj_path, texture_path, count):
    """Sample `count` colored points evenly over a textured OBJ mesh's surface."""
    verts, uvs, faces = [], [], []
    with open(obj_path) as f:
        for line in f:
            if line.startswith("v "):
                verts.append(line.split()[1:4])
            elif line.startswith("vt "):
                uvs.append(line.split()[1:3])
            elif line.startswith("f "):
                corners = [p.split("/") for p in line.split()[1:4]]
                faces.append([[int(c[0]) - 1, int(c[1]) - 1 if len(c) > 1 and c[1] else 0] for c in corners])
    V = np.array(verts, dtype=np.float64)
    T = np.array(uvs, dtype=np.float64) if uvs else np.zeros((1, 2))
    F = np.array(faces, dtype=np.int64)
    if len(F) == 0:
        return []

    tri = V[F[:, :, 0]]
    area = 0.5 * np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1)
    rng = np.random.default_rng(0)
    idx = rng.choice(len(F), size=count, p=area / area.sum())
    s, r = np.sqrt(rng.random(count)), rng.random(count)
    weights = np.stack([1 - s, s * (1 - r), s * r], axis=1)[:, :, None]
    xyz = (tri[idx] * weights).sum(axis=1)

    texture = cv2.imread(texture_path) if texture_path else None
    if texture is None:
        rgb = np.full((count, 3), 200)
    else:
        uv = (T[F[idx, :, 1]] * weights).sum(axis=1)
        h, w = texture.shape[:2]
        px = np.clip((uv[:, 0] * (w - 1)).round().astype(int), 0, w - 1)
        py = np.clip(((1 - uv[:, 1]) * (h - 1)).round().astype(int), 0, h - 1)
        rgb = texture[py, px][:, ::-1]
    return np.hstack([xyz, rgb]).tolist()
