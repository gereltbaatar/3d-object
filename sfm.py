"""
sfm.py - A compact incremental Structure-from-Motion (SfM) pipeline.

Photos can be uploaded in any order. Every pair of photos is matched and
geometrically verified, matches are chained into multi-view tracks, and
cameras are registered one by one (PnP) starting from the best-baselined
pair. Points are kept only if they reproject well, and the final cloud is
cropped to the object the cameras were looking at.

Built on OpenCV + NumPy only; not a COLMAP replacement.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field

import cv2
import numpy as np

MAX_IMAGE_DIM = 1400       # resize longest edge to this before processing
MAX_FEATURES = 6000
MIN_MATCHES = 30           # below this, two images are considered non-overlapping
RATIO_TEST = 0.8           # SIFT descriptor ratio test threshold
MIN_PNP_CORRESPONDENCES = 12
REPROJ_PX = 4.0            # max reprojection error, in pixels
MIN_ANGLE_DEG = 1.5        # min triangulation angle for a new point
OBJECT_RADIUS = 0.45       # crop radius, as a fraction of camera-to-object distance


@dataclass
class ReconstructionResult:
    points: list              # list of [x, y, z, r, g, b]
    num_points: int
    num_images_used: int
    warnings: list = field(default_factory=list)


def _load_and_resize(path: str, max_dim: int = MAX_IMAGE_DIM) -> np.ndarray:
    img = cv2.imread(path)
    if img is None:
        raise ValueError(f"Could not read image: {os.path.basename(path)}")
    h, w = img.shape[:2]
    scale = min(1.0, max_dim / float(max(h, w)))
    if scale < 1.0:
        img = cv2.resize(img, (int(round(w * scale)), int(round(h * scale))), interpolation=cv2.INTER_AREA)
    return img


def _intrinsics_for(width: int, height: int) -> np.ndarray:
    # Matches a ~26mm-equivalent phone main camera.
    focal = 0.8 * max(width, height)
    return np.array([
        [focal, 0, width / 2.0],
        [0, focal, height / 2.0],
        [0, 0, 1.0],
    ], dtype=np.float64)


def _detect_features(img: np.ndarray):
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    # Local contrast boost so dark or glossy surfaces still yield features.
    gray = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(8, 8)).apply(gray)
    sift = cv2.SIFT_create(nfeatures=MAX_FEATURES)
    kp, des = sift.detectAndCompute(gray, None)
    return kp, des


def _matcher_for(des):
    matcher = cv2.FlannBasedMatcher(dict(algorithm=1, trees=5), dict(checks=64))
    matcher.add([des])
    matcher.train()
    return matcher


def _match(matcher, des_query):
    if des_query is None or len(des_query) < 2:
        return []
    good = []
    for pair in matcher.knnMatch(des_query, k=2):
        if len(pair) == 2 and pair[0].distance < RATIO_TEST * pair[1].distance:
            good.append(pair[0])
    return good


def _sample_color(img: np.ndarray, pt) -> list:
    h, w = img.shape[:2]
    x = int(round(min(max(pt[0], 0), w - 1)))
    y = int(round(min(max(pt[1], 0), h - 1)))
    b, g, r = img[y, x].tolist()
    return [r, g, b]


def _remove_outliers(points: np.ndarray, k: int = 12, std_ratio: float = 2.0) -> np.ndarray:
    """Simple statistical outlier filter (no Open3D dependency).

    For each point, compute the mean distance to its k nearest
    neighbours; drop points whose mean distance is more than
    `std_ratio` standard deviations above the global average.
    """
    n = len(points)
    if n < k + 2:
        return np.ones(n, dtype=bool)

    xyz = points[:, :3]
    mean_dists = np.empty(n)
    for i in range(n):
        d = np.linalg.norm(xyz - xyz[i], axis=1)
        d.sort()
        mean_dists[i] = d[1:k + 1].mean()

    global_mean = mean_dists.mean()
    global_std = mean_dists.std()
    threshold = global_mean + std_ratio * global_std
    return mean_dists <= threshold


def _verify_pairs(feats, norm, thresh):
    pairs = {}
    n = len(feats)
    for j in range(n):
        if feats[j][1] is None or len(feats[j][1]) < 2:
            continue
        matcher = _matcher_for(feats[j][1])
        for i in range(j):
            matches = _match(matcher, feats[i][1])
            if len(matches) < MIN_MATCHES:
                continue
            qi = np.array([m.queryIdx for m in matches])
            tj = np.array([m.trainIdx for m in matches])
            _, first = np.unique(tj, return_index=True)
            qi, tj = qi[first], tj[first]
            if len(qi) < MIN_MATCHES:
                continue
            E, mask = cv2.findEssentialMat(norm[i][qi], norm[j][tj], np.eye(3),
                                           method=cv2.RANSAC, prob=0.999, threshold=thresh)
            if E is None or mask is None:
                continue
            inl = mask.ravel().astype(bool)
            if inl.sum() >= MIN_MATCHES:
                pairs[(i, j)] = np.stack([qi[inl], tj[inl]], axis=1)
    return pairs


def _build_tracks(pairs, counts):
    offsets = np.concatenate([[0], np.cumsum(counts)]).astype(np.int64)
    parent = np.arange(offsets[-1])

    def find(x):
        root = x
        while parent[root] != root:
            root = parent[root]
        while parent[x] != root:
            parent[x], x = root, parent[x]
        return root

    touched = set()
    for (i, j), m in pairs.items():
        for a, b in m:
            na, nb = int(offsets[i] + a), int(offsets[j] + b)
            touched.add(na)
            touched.add(nb)
            ra, rb = find(na), find(nb)
            if ra != rb:
                parent[ra] = rb

    groups = {}
    for node in touched:
        groups.setdefault(find(node), []).append(node)

    tracks = []
    for nodes in groups.values():
        nodes = np.array(nodes)
        imgs = np.searchsorted(offsets, nodes, side="right") - 1
        # A track seen twice in one image is a bad chain of matches.
        if len(nodes) < 2 or len(set(imgs.tolist())) != len(imgs):
            continue
        tracks.append({int(im): int(nd - offsets[im]) for im, nd in zip(imgs, nodes)})
    return tracks


def _center(pose):
    R, t = pose
    return -R.T @ t


def _project(pose, X, x):
    R, t = pose
    Xc = X @ R.T + t
    z = Xc[:, 2]
    with np.errstate(divide="ignore", invalid="ignore"):
        err = np.linalg.norm(Xc[:, :2] / z[:, None] - x, axis=1)
    return np.nan_to_num(err, nan=np.inf), z


def _ray_angle(X, pose_a, pose_b):
    ra = X - _center(pose_a)
    rb = X - _center(pose_b)
    cos = np.sum(ra * rb, axis=1) / (np.linalg.norm(ra, axis=1) * np.linalg.norm(rb, axis=1) + 1e-12)
    return np.degrees(np.arccos(np.clip(cos, -1.0, 1.0)))


def _triangulate_pair(pose_a, pose_b, xa, xb, thresh):
    Pa = np.hstack([pose_a[0], pose_a[1][:, None]])
    Pb = np.hstack([pose_b[0], pose_b[1][:, None]])
    X4 = cv2.triangulatePoints(Pa, Pb, xa.T.astype(np.float64), xb.T.astype(np.float64))
    with np.errstate(divide="ignore", invalid="ignore"):
        X = (X4[:3] / X4[3]).T
    ok = np.all(np.isfinite(X), axis=1)
    X[~ok] = 0.0
    for pose, x in ((pose_a, xa), (pose_b, xb)):
        err, z = _project(pose, X, x)
        ok &= (z > 0) & (err < thresh)
    ok &= _ray_angle(X, pose_a, pose_b) > MIN_ANGLE_DEG
    return X, ok


def _initialize(pairs, tracks, norm, thresh):
    best = None
    for (i, j), m in sorted(pairs.items(), key=lambda kv: -len(kv[1]))[:20]:
        xa, xb = norm[i][m[:, 0]], norm[j][m[:, 1]]
        E, mask = cv2.findEssentialMat(xa, xb, np.eye(3), method=cv2.RANSAC, prob=0.999, threshold=thresh)
        if E is None:
            continue
        _, R, t, _ = cv2.recoverPose(E[:3], xa, xb, np.eye(3), mask=mask)
        pose_a = (np.eye(3), np.zeros(3))
        pose_b = (R, t.ravel())
        X, ok = _triangulate_pair(pose_a, pose_b, xa, xb, thresh)
        if ok.sum() < 50:
            continue
        median_angle = np.median(_ray_angle(X[ok], pose_a, pose_b))
        score = ok.sum() * min(median_angle / 5.0, 1.0)
        if best is None or score > best[0]:
            best = (score, i, j, pose_a, pose_b, m[ok], X[ok])
    return best


def _known_correspondences(im, obs_track, xyz):
    corr = [(kp, t) for kp, t in obs_track[im].items() if not np.isnan(xyz[t, 0])]
    kps = np.array([k for k, _ in corr], dtype=int)
    tid = np.array([t for _, t in corr], dtype=int)
    return kps, tid


def _register_pnp(im, obs_track, xyz, norm, thresh):
    kps, tid = _known_correspondences(im, obs_track, xyz)
    if len(kps) < MIN_PNP_CORRESPONDENCES:
        return None
    obj, img_pts = xyz[tid], norm[im][kps]
    ok, rvec, tvec, inl = cv2.solvePnPRansac(obj, img_pts, np.eye(3), None, iterationsCount=2000,
                                             reprojectionError=thresh, confidence=0.999)
    if not ok or inl is None or len(inl) < MIN_PNP_CORRESPONDENCES:
        return None
    inl = inl.ravel()
    rvec, tvec = cv2.solvePnPRefineLM(obj[inl], img_pts[inl], np.eye(3), None, rvec, tvec)
    return cv2.Rodrigues(rvec)[0], tvec.ravel()


# Chains across big camera jumps where too few points are shared for PnP.
def _register_essential(im, poses, pairs, obs_track, xyz, norm, thresh):
    neighbours = []
    for (a, b), m in pairs.items():
        if a == im and poses[b] is not None:
            neighbours.append((len(m), b, m[:, 1], m[:, 0]))
        elif b == im and poses[a] is not None:
            neighbours.append((len(m), a, m[:, 0], m[:, 1]))

    eye, zero = np.eye(3), np.zeros(3)
    for _, r, kr, kn in sorted(neighbours, key=lambda n: -n[0]):
        xr, xn = norm[r][kr], norm[im][kn]
        E, mask = cv2.findEssentialMat(xr, xn, eye, method=cv2.RANSAC, prob=0.999, threshold=thresh)
        if E is None:
            continue
        _, R_rel, t_rel, _ = cv2.recoverPose(E[:3], xr, xn, eye, mask=mask)
        t_rel = t_rel.ravel()
        X_unit, ok = _triangulate_pair((eye, zero), (R_rel, t_rel), xr, xn, thresh)
        tid = np.array([obs_track[r].get(int(k), -1) for k in kr])
        known = ok & (tid >= 0)
        known[known] &= ~np.isnan(xyz[tid[known], 0])
        if known.sum() < 4:
            continue
        R_r, t_r = poses[r]
        X_r = xyz[tid[known]] @ R_r.T + t_r
        ratio = X_r[:, 2] / X_unit[known, 2]
        ratio = ratio[ratio > 0]
        if len(ratio) < 4:
            continue
        pose = (R_rel @ R_r, R_rel @ t_r + np.median(ratio) * t_rel)
        err, z = _project(pose, xyz[tid[known]], xn[known])
        good = (z > 0) & (err < 3 * thresh)
        if good.mean() < 0.5:
            continue
        if good.sum() >= 6:
            rvec, _ = cv2.Rodrigues(pose[0])
            rvec, tvec = cv2.solvePnPRefineLM(xyz[tid[known]][good], xn[known][good], eye, None,
                                              rvec, pose[1].reshape(3, 1).copy())
            pose = (cv2.Rodrigues(rvec)[0], tvec.ravel())
        return pose
    return None


def _refine(poses, tracks, xyz, norm, thresh, rounds):
    registered = [i for i, p in enumerate(poses) if p is not None]
    for _ in range(rounds):
        for im in registered:
            ts = [(kp, t) for t, tr in enumerate(tracks) if (kp := tr.get(im)) is not None and not np.isnan(xyz[t, 0])]
            if len(ts) < MIN_PNP_CORRESPONDENCES:
                continue
            kps = np.array([k for k, _ in ts])
            tid = np.array([t for _, t in ts])
            err, z = _project(poses[im], xyz[tid], norm[im][kps])
            good = (z > 0) & (err < 2 * thresh)
            if good.sum() < MIN_PNP_CORRESPONDENCES:
                continue
            rvec, _ = cv2.Rodrigues(poses[im][0])
            rvec, tvec = cv2.solvePnPRefineLM(xyz[tid[good]], norm[im][kps[good]], np.eye(3), None,
                                              rvec, poses[im][1].reshape(3, 1).copy())
            poses[im] = (cv2.Rodrigues(rvec)[0], tvec.ravel())
        _retriangulate(poses, tracks, xyz, norm, thresh)


def _retriangulate(poses, tracks, xyz, norm, thresh):
    P = {i: np.hstack([p[0], p[1][:, None]]) for i, p in enumerate(poses) if p is not None}
    by_len = {}
    for t, tr in enumerate(tracks):
        if np.isnan(xyz[t, 0]):
            continue
        views = []
        for im, kp in tr.items():
            if im in P:
                err, z = _project(poses[im], xyz[t:t + 1], norm[im][kp:kp + 1])
                if z[0] > 0 and err[0] < 3 * thresh:
                    views.append((im, kp))
        if len(views) < 2:
            xyz[t] = np.nan
            continue
        by_len.setdefault(len(views), []).append((t, views))

    for L, items in by_len.items():
        A = np.empty((len(items), 2 * L, 4))
        for v in range(L):
            Ps = np.stack([P[views[v][0]] for _, views in items])
            x = np.stack([norm[views[v][0]][views[v][1]] for _, views in items])
            A[:, 2 * v] = x[:, 0, None] * Ps[:, 2] - Ps[:, 0]
            A[:, 2 * v + 1] = x[:, 1, None] * Ps[:, 2] - Ps[:, 1]
        Xh = np.linalg.svd(A)[2][:, -1]
        with np.errstate(divide="ignore", invalid="ignore"):
            X = Xh[:, :3] / Xh[:, 3:4]
        ok = np.all(np.isfinite(X), axis=1)
        X[~ok] = 0.0
        for v in range(L):
            for k, (_, views) in enumerate(items):
                if not ok[k]:
                    continue
                im, kp = views[v]
                err, z = _project(poses[im], X[k:k + 1], norm[im][kp:kp + 1])
                ok[k] = z[0] > 0 and err[0] < 2 * thresh
        ts = np.array([t for t, _ in items])
        xyz[ts[ok]] = X[ok]


def _object_mask(xyz, poses):
    reg = [p for p in poses if p is not None]
    centers = np.array([_center(p) for p in reg])
    axes = np.array([p[0][2] for p in reg])
    A = np.zeros((3, 3))
    b = np.zeros(3)
    for c, d in zip(centers, axes):
        M = np.eye(3) - np.outer(d, d)
        A += M
        b += M @ c
    if np.linalg.cond(A) > 1e3:
        return np.ones(len(xyz), dtype=bool)
    focus = np.linalg.solve(A, b)
    cam_dist = np.median(np.linalg.norm(centers - focus, axis=1))
    mask = np.linalg.norm(xyz - focus, axis=1) < OBJECT_RADIUS * cam_dist
    if mask.sum() < max(50, 0.15 * len(xyz)):
        return np.ones(len(xyz), dtype=bool)
    return mask


def _up_rotation(poses):
    # Phone photos are mostly upright, so the cameras' average up is world up.
    up = -np.mean([p[0][1] for p in poses if p is not None], axis=0)
    up /= np.linalg.norm(up) + 1e-12
    target = np.array([0.0, 1.0, 0.0])
    axis = np.cross(up, target)
    s = np.linalg.norm(axis)
    if s < 1e-8:
        return np.eye(3) if up[1] > 0 else np.diag([1.0, -1.0, -1.0])
    angle = np.arctan2(s, np.dot(up, target))
    return cv2.Rodrigues(axis / s * angle)[0]


def reconstruct(image_paths: list) -> dict:
    """Run incremental SfM over `image_paths` (any order).

    Returns a dict: {points, num_points, num_images_used, warnings}
    where `points` is a list of [x, y, z, r, g, b].
    """
    warnings: list = []
    images = []
    for p in sorted(image_paths):
        try:
            images.append(_load_and_resize(p))
        except ValueError as e:
            warnings.append(str(e))

    def empty(used=0):
        return {"points": [], "num_points": 0, "num_images_used": used, "warnings": warnings}

    if len(images) < 3:
        return empty(len(images))

    Ks = [_intrinsics_for(img.shape[1], img.shape[0]) for img in images]
    feats = [_detect_features(img) for img in images]
    pixels = [np.float64([k.pt for k in kp]).reshape(-1, 2) for kp, _ in feats]
    norm = [(px - K[:2, 2]) / K[0, 0] for px, K in zip(pixels, Ks)]
    thresh = REPROJ_PX / float(np.mean([K[0, 0] for K in Ks]))

    pairs = _verify_pairs(feats, norm, thresh)
    tracks = _build_tracks(pairs, [len(px) for px in pixels]) if pairs else []
    init = _initialize(pairs, tracks, norm, thresh) if tracks else None
    if init is None:
        warnings.append("Could not find any two images with enough overlap to start reconstruction.")
        return empty()

    _, i0, j0, pose_a, pose_b, m0, X0 = init
    poses = [None] * len(images)
    poses[i0], poses[j0] = pose_a, pose_b
    xyz = np.full((len(tracks), 3), np.nan)
    obs_track = [dict() for _ in images]
    for t, tr in enumerate(tracks):
        for im, kp in tr.items():
            obs_track[im][kp] = t
    for (a, b), X in zip(m0, X0):
        t = obs_track[i0].get(int(a))
        if t is not None and tracks[t].get(j0) == int(b):
            xyz[t] = X

    failed_at = {}
    while True:
        n_reg = sum(p is not None for p in poses)
        open_ims = [im for im in range(len(images)) if poses[im] is None and failed_at.get(im) != n_reg]
        if not open_ims:
            break
        known = {im: sum(1 for t in obs_track[im].values() if not np.isnan(xyz[t, 0])) for im in open_ims}
        best = max(open_ims, key=known.get)
        pose = _register_pnp(best, obs_track, xyz, norm, thresh)
        if pose is None:
            pose = _register_essential(best, poses, pairs, obs_track, xyz, norm, thresh)
        if pose is None:
            failed_at[best] = n_reg
            continue
        poses[best] = pose

        cand = [(kp, t) for kp, t in obs_track[best].items() if np.isnan(xyz[t, 0])]
        for other in range(len(images)):
            if other == best or poses[other] is None:
                continue
            sel = [(t, kp, tracks[t][other]) for kp, t in cand
                   if other in tracks[t] and np.isnan(xyz[t, 0])]
            if not sel:
                continue
            ts, ka, kb = (np.array(v) for v in zip(*sel))
            X, good = _triangulate_pair(poses[best], poses[other], norm[best][ka], norm[other][kb], thresh)
            xyz[ts[good]] = X[good]

        if sum(p is not None for p in poses) % 5 == 0:
            _refine(poses, tracks, xyz, norm, thresh, rounds=1)

    _refine(poses, tracks, xyz, norm, thresh, rounds=3)
    used = sum(p is not None for p in poses)
    for im, p in enumerate(poses):
        if p is None:
            warnings.append(f"Image {im}: not enough overlap with the others, skipped.")

    valid = np.where(~np.isnan(xyz[:, 0]))[0]
    if len(valid) == 0:
        return empty(used)

    pts = xyz[valid]
    keep = _object_mask(pts, poses)
    pts, valid = pts[keep], valid[keep]

    colors = []
    for t in valid:
        samples = [_sample_color(images[im], pixels[im][kp]) for im, kp in tracks[t].items() if poses[im] is not None]
        colors.append(np.median(samples, axis=0))
    arr = np.hstack([pts, np.array(colors)])
    arr = arr[_remove_outliers(arr)]

    # Center and scale robustly so a few stray points can't shrink the object.
    xyz_out = (arr[:, :3] - np.median(arr[:, :3], axis=0)) @ _up_rotation(poses).T
    scale = np.percentile(np.linalg.norm(xyz_out, axis=1), 95)
    if scale > 1e-9:
        xyz_out = xyz_out / scale * 1.5
    arr[:, :3] = xyz_out

    points_out = arr.tolist()
    return {
        "points": points_out,
        "num_points": len(points_out),
        "num_images_used": used,
        "warnings": warnings,
    }
