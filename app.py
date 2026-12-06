"""
3D Object Mapper - Flask API.

Reconstructs a colored point cloud (sfm.py) or a textured mesh (Apple
Object Capture) from photos. The web UI lives in web/ (Next.js).
"""

import os
import re
import shutil
import socket
import subprocess
import threading
import uuid

from flask import Flask, jsonify, request, send_from_directory

import ai_generate
import history
import object_capture
from ply_io import write_ply
from sfm import reconstruct

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOAD_DIR = os.path.join(BASE_DIR, "uploads")
OUTPUT_DIR = os.path.join(BASE_DIR, "outputs")
HEIC_EXT = {".heic", ".heif"}
ALLOWED_EXT = {".jpg", ".jpeg", ".png", ".bmp"} | HEIC_EXT
MIN_IMAGES = 3
MAX_IMAGES = 60
MESH_DETAIL = "medium"
JOB_ID_RE = re.compile(r"[0-9a-f]{12}")

os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(OUTPUT_DIR, exist_ok=True)

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 200 * 1024 * 1024  # 200 MB upload cap

_mesh_jobs = {}
# Object Capture saturates the GPU, so run one mesh job at a time.
_mesh_slot = threading.Lock()
# One AI job at a time keeps us inside the free Hugging Face GPU quota.
_ai_slot = threading.Lock()


def _save_uploads(files, dest_dir, convert_heic=False):
    saved_paths = []
    for idx, f in enumerate(files):
        ext = os.path.splitext(f.filename or "")[1].lower()
        if ext not in ALLOWED_EXT:
            continue
        save_path = os.path.join(dest_dir, f"{idx:03d}{ext}")
        f.save(save_path)
        if convert_heic and ext in HEIC_EXT:
            save_path = _heic_to_jpeg(save_path)
            if save_path is None:
                continue
        saved_paths.append(save_path)
    return saved_paths


# OpenCV can't decode HEIC; macOS's built-in sips can.
def _heic_to_jpeg(path):
    jpeg_path = os.path.splitext(path)[0] + ".jpg"
    try:
        subprocess.run(["sips", "-s", "format", "jpeg", path, "--out", jpeg_path],
                       capture_output=True, check=True, timeout=120)
    except (OSError, subprocess.SubprocessError):
        return None
    return jpeg_path if os.path.exists(jpeg_path) else None


def _too_few_photos():
    return jsonify({
        "error": f"Need at least {MIN_IMAGES} valid photos ({', '.join(sorted(ALLOWED_EXT))})."
    }), 400


@app.route("/")
def index():
    return ("<!doctype html><title>3D Object Mapper API</title>"
            "<p>3D Object Mapper API is running. Open the web app at "
            "<a href='http://localhost:3000'>http://localhost:3000</a>.</p>")


@app.route("/api/capabilities")
def capabilities():
    supported, reason = object_capture.support_status()
    return jsonify({"mesh": supported, "mesh_reason": reason})


@app.route("/api/network")
def network():
    # Connecting a UDP socket sends nothing; it only picks the outgoing LAN interface.
    lan_ip = None
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))
            lan_ip = s.getsockname()[0]
    except OSError:
        pass
    if lan_ip and lan_ip.startswith("127."):
        lan_ip = None
    return jsonify({"lan_ip": lan_ip})


@app.route("/api/reconstruct", methods=["POST"])
def api_reconstruct():
    files = request.files.getlist("images")

    if len(files) > MAX_IMAGES:
        return jsonify({"error": f"Please upload at most {MAX_IMAGES} photos per job."}), 400

    if request.form.get("mode") == "mesh":
        return _start_mesh_job(files)
    if request.form.get("mode") == "ai":
        return _start_ai_job(files)

    job_id = uuid.uuid4().hex[:12]
    job_upload_dir = os.path.join(UPLOAD_DIR, job_id)
    os.makedirs(job_upload_dir, exist_ok=True)

    try:
        saved_paths = _save_uploads(files, job_upload_dir, convert_heic=True)
        if len(saved_paths) < MIN_IMAGES:
            return _too_few_photos()

        try:
            result = reconstruct(saved_paths)
        except Exception as e:  # noqa: BLE001 - surface any reconstruction failure to the caller
            return jsonify({"error": f"Reconstruction failed: {e}"}), 500

        if result["num_points"] == 0:
            return jsonify({
                "error": "Could not reconstruct any 3D points from these photos.",
                "detail": "Try photos with more overlap between angles, better lighting, "
                           "and more surface texture/detail on the object.",
                "warnings": result.get("warnings", []),
            }), 422

        scan_dir = os.path.join(OUTPUT_DIR, job_id)
        os.makedirs(scan_dir, exist_ok=True)
        write_ply(os.path.join(scan_dir, "points.ply"), result["points"])
        history.write_thumbnail(saved_paths[0], scan_dir)
        history.write_meta(scan_dir, kind="points", status="done",
                           num_images_used=result["num_images_used"])

        return jsonify({
            "job_id": job_id,
            "num_points": result["num_points"],
            "num_images_used": result["num_images_used"],
            "points": result["points"],
            "warnings": result.get("warnings", []),
            "download_url": f"/api/download/{job_id}",
        })
    finally:
        shutil.rmtree(job_upload_dir, ignore_errors=True)


@app.route("/api/download/<job_id>")
def download(job_id):
    if not JOB_ID_RE.fullmatch(job_id):
        return jsonify({"error": "File not found."}), 404
    scan_dir = os.path.join(OUTPUT_DIR, job_id)
    if os.path.exists(os.path.join(scan_dir, "points.ply")):
        return send_from_directory(scan_dir, "points.ply", as_attachment=True,
                                   download_name=f"{job_id}.ply")
    filename = f"{job_id}.ply"
    if not os.path.exists(os.path.join(OUTPUT_DIR, filename)):
        return jsonify({"error": "File not found."}), 404
    return send_from_directory(OUTPUT_DIR, filename, as_attachment=True)


def _start_mesh_job(files):
    supported, reason = object_capture.support_status()
    if not supported:
        return jsonify({"error": reason or "Full mesh mode is not available on this computer."}), 400
    if not _mesh_slot.acquire(blocking=False):
        return jsonify({"error": "Another full-mesh job is still running. Please wait for it to finish."}), 409

    job_id = uuid.uuid4().hex[:12]
    job_upload_dir = os.path.join(UPLOAD_DIR, job_id)
    os.makedirs(job_upload_dir, exist_ok=True)
    try:
        saved_paths = _save_uploads(files, job_upload_dir)
    except Exception:
        shutil.rmtree(job_upload_dir, ignore_errors=True)
        _mesh_slot.release()
        raise
    if len(saved_paths) < MIN_IMAGES:
        shutil.rmtree(job_upload_dir, ignore_errors=True)
        _mesh_slot.release()
        return _too_few_photos()

    scan_dir = os.path.join(OUTPUT_DIR, job_id)
    history.write_thumbnail(saved_paths[0], scan_dir)
    history.write_meta(scan_dir, kind="mesh", status="running", num_images=len(saved_paths))
    _mesh_jobs[job_id] = {"status": "running", "progress": 0.0, "num_images": len(saved_paths)}
    threading.Thread(target=_run_mesh_job, args=(job_id, job_upload_dir), daemon=True).start()
    return jsonify({"job_id": job_id, "status_url": f"/api/jobs/{job_id}"}), 202


def _run_mesh_job(job_id, upload_dir):
    job = _mesh_jobs[job_id]

    def on_progress(fraction):
        job["progress"] = fraction

    try:
        scan_dir = os.path.join(OUTPUT_DIR, job_id)
        result = object_capture.run(upload_dir, scan_dir, MESH_DETAIL, on_progress)
        history.write_meta(scan_dir, status="done", size_cm=result["size_cm"])
        payload = history.mesh_payload(OUTPUT_DIR, job_id)
        if payload is None:
            raise RuntimeError("Object Capture finished but its files are missing.")
        job.update(payload, warnings=result["warnings"])
    except Exception as e:  # noqa: BLE001 - report any failure through the job status
        history.write_meta(os.path.join(OUTPUT_DIR, job_id), status="failed")
        job.update({"status": "error", "error": f"Mesh reconstruction failed: {e}"})
    finally:
        shutil.rmtree(upload_dir, ignore_errors=True)
        _mesh_slot.release()


def _start_ai_job(files):
    if not _ai_slot.acquire(blocking=False):
        return jsonify({"error": "Another AI model is still being generated. Please wait for it to finish."}), 409

    job_id = uuid.uuid4().hex[:12]
    job_upload_dir = os.path.join(UPLOAD_DIR, job_id)
    os.makedirs(job_upload_dir, exist_ok=True)
    try:
        saved_paths = _save_uploads(files[:1], job_upload_dir, convert_heic=True)
    except Exception:
        shutil.rmtree(job_upload_dir, ignore_errors=True)
        _ai_slot.release()
        raise
    if not saved_paths:
        shutil.rmtree(job_upload_dir, ignore_errors=True)
        _ai_slot.release()
        return jsonify({"error": f"Upload one photo ({', '.join(sorted(ALLOWED_EXT))})."}), 400

    scan_dir = os.path.join(OUTPUT_DIR, job_id)
    history.write_thumbnail(saved_paths[0], scan_dir)
    history.write_meta(scan_dir, kind="mesh", source="ai", status="running", num_images=1)
    _mesh_jobs[job_id] = {"status": "running", "progress": 0.0, "num_images": 1, "source": "ai"}
    threading.Thread(target=_run_ai_job, args=(job_id, job_upload_dir, saved_paths[0]), daemon=True).start()
    return jsonify({"job_id": job_id, "status_url": f"/api/jobs/{job_id}"}), 202


def _run_ai_job(job_id, upload_dir, photo_path):
    job = _mesh_jobs[job_id]

    def on_progress(fraction):
        job["progress"] = fraction

    scan_dir = os.path.join(OUTPUT_DIR, job_id)
    try:
        result = ai_generate.run(photo_path, scan_dir, on_progress)
        history.write_meta(scan_dir, status="done", size_cm=result["size_cm"])
        payload = history.mesh_payload(OUTPUT_DIR, job_id)
        if payload is None:
            raise RuntimeError("The AI model finished but its files are missing.")
        job.update(payload)
    except Exception as e:  # noqa: BLE001 - report any failure through the job status
        history.write_meta(scan_dir, status="failed")
        job.update({"status": "error", "error": f"AI загвар үүсгэж чадсангүй. {e}"})
    finally:
        shutil.rmtree(upload_dir, ignore_errors=True)
        _ai_slot.release()


@app.route("/api/jobs/<job_id>")
def job_status(job_id):
    job = _mesh_jobs.get(job_id)
    if job is None:
        return jsonify({"error": "Job not found."}), 404
    return jsonify(job)


@app.route("/api/jobs/<job_id>/ar", methods=["POST"])
def update_ar_model(job_id):
    job = _mesh_jobs.get(job_id) or _load_finished_mesh(job_id)
    if job is None or job.get("status") != "done" or not job.get("ar_url"):
        return jsonify({"error": "No finished 3D model for this job."}), 404
    body = request.get_json(silent=True) or {}

    height_cm = None
    if body.get("height_cm") is not None:
        try:
            height_cm = float(body["height_cm"])
        except (TypeError, ValueError):
            return jsonify({"error": "Enter the real height in centimetres."}), 400
        if not 0.5 <= height_cm <= 1000:
            return jsonify({"error": "Height must be between 0.5 and 1000 cm."}), 400
    material = object_capture.normalize_material(body.get("material"))

    try:
        object_capture.write_ar_usdz(os.path.join(OUTPUT_DIR, job_id), height_cm, material)
    except Exception as e:  # noqa: BLE001 - surface packaging failures to the caller
        return jsonify({"error": f"Could not update the AR model: {e}"}), 500
    scan_dir = os.path.join(OUTPUT_DIR, job_id)
    version = history.read_meta(scan_dir).get("ar_version", 0) + 1
    history.write_meta(scan_dir, ar_version=version, ar_height_cm=height_cm, ar_material=material)
    job.update({
        "ar_url": f"/api/mesh/{job_id}/ar.usdz?v={version}",
        "ar_height_cm": height_cm,
        "ar_material": material,
    })
    return jsonify({k: job[k] for k in ("ar_url", "ar_height_cm", "ar_material")})


def _load_finished_mesh(job_id):
    payload = history.load(OUTPUT_DIR, job_id)
    if payload is None or payload["kind"] != "mesh":
        return None
    _mesh_jobs[job_id] = payload
    return payload


def _running_ids():
    return {jid for jid, job in _mesh_jobs.items() if job.get("status") == "running"}


@app.route("/api/history")
def list_history():
    return jsonify({"scans": history.list_scans(OUTPUT_DIR, _running_ids())})


@app.route("/api/history/<job_id>")
def open_history(job_id):
    if job_id in _running_ids():
        return jsonify({"error": "This scan is still being built."}), 409
    payload = history.load(OUTPUT_DIR, job_id)
    if payload is None:
        return jsonify({"error": "Scan not found."}), 404
    if payload["kind"] == "mesh":
        _mesh_jobs[job_id] = payload
    return jsonify(payload)


@app.route("/api/history/<job_id>", methods=["DELETE"])
def delete_history(job_id):
    if job_id in _running_ids():
        return jsonify({"error": "Wait for this scan to finish before deleting it."}), 409
    if not history.delete(OUTPUT_DIR, job_id):
        return jsonify({"error": "Scan not found."}), 404
    _mesh_jobs.pop(job_id, None)
    return jsonify({"deleted": job_id})


@app.route("/api/mesh/<job_id>/<path:filename>")
def mesh_file(job_id, filename):
    job_dir = os.path.join(OUTPUT_DIR, job_id)
    if not JOB_ID_RE.fullmatch(job_id) or not os.path.isdir(job_dir):
        return jsonify({"error": "File not found."}), 404
    if filename.endswith(".usdz"):
        # Inline + the USDZ MIME type lets iPhone Safari open it straight in AR Quick Look.
        return send_from_directory(job_dir, filename, mimetype="model/vnd.usdz+zip",
                                   as_attachment=request.args.get("download") == "1")
    return send_from_directory(job_dir, filename)


if __name__ == "__main__":
    # The Flask debugger can run code, so it is off unless FLASK_DEBUG=1.
    # 127.0.0.1 keeps the app reachable from this computer only.
    app.run(host="127.0.0.1", port=5050, debug=os.environ.get("FLASK_DEBUG") == "1")
