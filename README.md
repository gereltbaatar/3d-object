# 3D Object Mapper

Upload a set of photos of a real-world object taken from different
angles, and this app reconstructs a rotatable, colored 3D point cloud
you can view in the browser and download as a `.ply` file.

It's a small end-to-end **photogrammetry** pipeline:

1. **SIFT** feature detection on every uploaded photo (OpenCV).
2. **Feature matching** between consecutive photos.
3. **Essential matrix + pose recovery** to bootstrap the first two cameras,
   then **incremental registration** (solvePnP) of every following photo.
4. **Triangulation** of matched points into 3D, merged into one colored
   point cloud with simple statistical outlier removal.
5. A **Flask** backend serves the pipeline; the frontend renders the
   result with **Three.js** (orbit/zoom controls) and offers a `.ply`
   download for use in Blender, MeshLab, CloudCompare, etc.

No paid APIs, no cloud processing - everything runs locally.

## Setup

```bash
cd 3d-object-mapper
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cd web && pnpm install
```

The **Full 3D model** mode needs a Mac with Apple silicon and Xcode
(it builds a small Swift helper around Apple Object Capture on first use).

## Run

```bash
cd web
pnpm dev        # starts the Flask API (127.0.0.1:5050) and the web app (port 3000)
```

Then open **http://localhost:3000**. The web app listens on your Wi-Fi
too, so an iPhone on the same network can open AR models from the QR code.

## Usage

1. Take 20-40 photos of an object, moving all the way around it in small
   steps, keeping the object centered and in focus.
2. Drop them on the page and pick an output:
   - **Full 3D model** - textured mesh via Apple Object Capture (~2-4 min).
   - **Quick point cloud** - colored points from the built-in SfM pipeline (~1 min).
3. Drag to orbit, scroll to zoom. For a 3D model, switch between **Mesh**
   and **Points**, and use **Material** to change color, finish and lighting.
4. **View in your room**: enter the object's real height, then scan the QR
   code with an iPhone to place it in AR at real size, with your material.
5. **Download** the model as `.usdz` or the point cloud as `.ply`.

### Tips for a good scan

- Use the **same camera** for every shot in a batch (the pipeline assumes
  one shared, uncalibrated focal-length estimate for the whole set).
- Keep **~60-80% visual overlap** between consecutive photos - lots of
  small steps beats a few big jumps around the object.
- Even, diffuse **lighting** and a **textured/detailed surface** help a
  lot - SIFT matching needs visual texture to lock onto. Plain, glossy,
  or transparent objects are hard to reconstruct.
- If a scan comes out empty or very sparse, the app's status message
  will suggest what to try (more overlap, more light/texture).

## Known limitations

This is a compact, from-scratch SfM pipeline (OpenCV + NumPy only) built
for a clear demo, not a COLMAP/RealityCapture replacement:

- Camera intrinsics are a **heuristic estimate** (no calibration step),
  so absolute scale and some geometry can be distorted.
- No bundle adjustment, so pose drift can accumulate over long photo
  sequences.
- Output is a **point cloud**, not a watertight mesh.
- Works best on a single object with a reasonably simple, textured
  surface - not whole rooms or scenes.

## Project layout

```
3d-object-mapper/
├── app.py                    # Flask API (reconstruct, jobs, AR model, downloads)
├── sfm.py                    # Point-cloud structure-from-motion pipeline
├── object_capture.py         # Apple Object Capture runner + AR (USDZ) packaging
├── tools/object_capture.swift
├── ply_io.py                 # Minimal ASCII .ply writer
├── web/                      # Next.js + shadcn/ui + react-three-fiber UI
└── tests/
```

## Tests

```bash
pytest
```
# 3d-object
# 3d-object
# 3d-object
