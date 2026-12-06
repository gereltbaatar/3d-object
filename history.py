"""Saved scans in outputs/<id>/: metadata, thumbnails, listing and deletion."""

import json
import os
import re
import shutil
import subprocess
from datetime import datetime, timezone

import cv2

from object_capture import mesh_size_cm, mtl_maps

SCAN_ID_RE = re.compile(r"[0-9a-f]{12}")
THUMB_SIZE = 480


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _mtime_iso(path):
    return datetime.fromtimestamp(os.path.getmtime(path), timezone.utc).isoformat(timespec="seconds")


def read_meta(scan_dir):
    try:
        with open(os.path.join(scan_dir, "meta.json")) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _first_output_time(scan_dir):
    for name in ("model.usdz", "points.ply", "obj"):
        path = os.path.join(scan_dir, name)
        if os.path.exists(path):
            return _mtime_iso(path)
    return None


def write_meta(scan_dir, **fields):
    os.makedirs(scan_dir, exist_ok=True)
    meta = read_meta(scan_dir)
    # Older scans had no meta.json; keep their real date instead of "now".
    meta.setdefault("created_at", _first_output_time(scan_dir) or _now())
    meta.update(fields)
    tmp = os.path.join(scan_dir, "meta.json.tmp")
    with open(tmp, "w") as f:
        json.dump(meta, f, indent=2)
    os.replace(tmp, os.path.join(scan_dir, "meta.json"))
    return meta


def write_thumbnail(photo_path, scan_dir):
    """Save a small JPEG of the first photo; sips also handles HEIC."""
    os.makedirs(scan_dir, exist_ok=True)
    out = os.path.join(scan_dir, "thumb.jpg")
    try:
        subprocess.run(["sips", "-s", "format", "jpeg", "-Z", str(THUMB_SIZE), photo_path, "--out", out],
                       capture_output=True, check=True, timeout=60)
        return
    except (OSError, subprocess.SubprocessError):
        pass
    img = cv2.imread(photo_path)
    if img is not None:
        scale = THUMB_SIZE / max(img.shape[:2])
        if scale < 1:
            img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
        cv2.imwrite(out, img, [cv2.IMWRITE_JPEG_QUALITY, 85])


def _ply_vertex_count(path):
    try:
        with open(path, "rb") as f:
            for _ in range(20):
                line = f.readline().decode("ascii", "ignore")
                if line.startswith("element vertex"):
                    return int(line.split()[-1])
                if line.startswith("end_header"):
                    break
    except OSError:
        pass
    return None


def mesh_payload(output_dir, scan_id):
    """Rebuild a finished mesh job's API payload from the files on disk."""
    scan_dir = os.path.join(output_dir, scan_id)
    obj_dir = os.path.join(scan_dir, "obj")
    objs = sorted(f for f in os.listdir(obj_dir) if f.endswith(".obj")) if os.path.isdir(obj_dir) else []
    if not objs or not os.path.exists(os.path.join(scan_dir, "model.usdz")):
        return None
    mtls = sorted(f for f in os.listdir(obj_dir) if f.endswith(".mtl"))
    meta = read_meta(scan_dir)
    base = f"/api/mesh/{scan_id}/"
    dense = os.path.join(scan_dir, "dense.ply")
    has_ar = os.path.exists(os.path.join(scan_dir, "ar.usdz")) and meta.get("ar_version")
    return {
        "status": "done",
        "progress": 1.0,
        "kind": "mesh",
        "source": meta.get("source", "capture"),
        "job_id": scan_id,
        "created_at": meta.get("created_at") or _first_output_time(scan_dir),
        "num_images": meta.get("num_images"),
        "obj_url": base + "obj/" + objs[0],
        "mtl_url": base + "obj/" + mtls[0] if mtls else None,
        "textures": {k: base + "obj/" + v for k, v in (mtl_maps(obj_dir, mtls[0]) if mtls else {}).items()},
        "download_url": base + "model.usdz",
        "ply_url": base + "dense.ply" if os.path.exists(dense) else None,
        "num_points": _ply_vertex_count(dense),
        "size_cm": meta.get("size_cm") or mesh_size_cm(os.path.join(obj_dir, objs[0])),
        "ar_url": f"{base}ar.usdz?v={meta['ar_version']}" if has_ar else base + "model.usdz",
        "ar_height_cm": meta.get("ar_height_cm") if has_ar else None,
        "ar_material": meta.get("ar_material") if has_ar else None,
        "warnings": [],
    }


def points_payload(output_dir, scan_id):
    scan_dir = os.path.join(output_dir, scan_id)
    new_style = os.path.join(scan_dir, "points.ply")
    legacy = os.path.join(output_dir, f"{scan_id}.ply")
    if os.path.exists(new_style):
        path, url = new_style, f"/api/mesh/{scan_id}/points.ply"
    elif os.path.exists(legacy):
        path, url = legacy, f"/api/download/{scan_id}"
    else:
        return None
    meta = read_meta(scan_dir)
    return {
        "status": "done",
        "kind": "points",
        "job_id": scan_id,
        "created_at": meta.get("created_at") or _mtime_iso(path),
        "num_images_used": meta.get("num_images_used"),
        "num_points": _ply_vertex_count(path),
        "ply_url": url,
        "download_url": f"/api/download/{scan_id}",
    }


def load(output_dir, scan_id):
    if not SCAN_ID_RE.fullmatch(scan_id):
        return None
    return mesh_payload(output_dir, scan_id) or points_payload(output_dir, scan_id)


def list_scans(output_dir, running_ids=()):
    """Newest-first summaries of every saved scan, including unfinished ones."""
    ids = set()
    for name in os.listdir(output_dir):
        stem = name[:-4] if name.endswith(".ply") else name
        if SCAN_ID_RE.fullmatch(stem):
            ids.add(stem)

    scans = []
    for scan_id in ids:
        scan_dir = os.path.join(output_dir, scan_id)
        meta = read_meta(scan_dir)
        thumb = os.path.join(scan_dir, "thumb.jpg")
        summary = {
            "id": scan_id,
            "thumb_url": f"/api/mesh/{scan_id}/thumb.jpg" if os.path.exists(thumb) else None,
        }
        payload = None if scan_id in running_ids else load(output_dir, scan_id)
        if payload:
            summary.update({
                "kind": payload["kind"],
                "status": "done",
                "created_at": payload["created_at"],
                "num_images": payload.get("num_images") or payload.get("num_images_used"),
                "num_points": payload.get("num_points"),
                "size_cm": payload.get("size_cm"),
                "ar_height_cm": payload.get("ar_height_cm"),
            })
        else:
            summary.update({
                "kind": meta.get("kind", "mesh"),
                "status": "running" if scan_id in running_ids else meta.get("status", "failed"),
                "created_at": meta.get("created_at") or _mtime_iso(scan_dir),
                "num_images": meta.get("num_images"),
            })
        scans.append(summary)
    scans.sort(key=lambda s: s["created_at"], reverse=True)
    return scans


def delete(output_dir, scan_id):
    if not SCAN_ID_RE.fullmatch(scan_id):
        return False
    removed = False
    scan_dir = os.path.join(output_dir, scan_id)
    if os.path.isdir(scan_dir):
        shutil.rmtree(scan_dir)
        removed = True
    legacy = os.path.join(output_dir, f"{scan_id}.ply")
    if os.path.exists(legacy):
        os.remove(legacy)
        removed = True
    return removed
