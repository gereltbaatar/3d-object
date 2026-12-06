export type Mode = "points" | "mesh" | "ai";

export type Point = [number, number, number, number, number, number];

export type PointCloudResult = {
  job_id: string;
  num_points: number;
  num_images_used: number;
  points: Point[];
  warnings: string[];
  download_url: string;
};

export type MeshJob = {
  status: "running" | "done" | "error";
  progress: number;
  num_images: number | null;
  source?: "capture" | "ai";
  error?: string;
  obj_url?: string;
  mtl_url?: string | null;
  download_url?: string;
  ply_url?: string;
  num_points?: number;
  textures?: { color?: string; normal?: string; ao?: string };
  size_cm?: [number, number, number];
  ar_url?: string | null;
  ar_height_cm?: number | null;
  ar_material?: Record<string, unknown> | null;
  warnings?: string[];
};

export type Capabilities = { mesh: boolean; mesh_reason: string };

export class ApiError extends Error {}

async function json<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = [body.error, body.detail].filter(Boolean).join(" ");
    throw new ApiError(message || `Хүсэлт амжилтгүй боллоо (${res.status}).`);
  }
  return body as T;
}

export function getCapabilities() {
  return fetch("/api/capabilities").then((r) => json<Capabilities>(r));
}

export function getLanIp() {
  return fetch("/api/network").then((r) => json<{ lan_ip: string | null }>(r));
}

function uploadForm(files: File[], mode: Mode) {
  const form = new FormData();
  files.forEach((f) => form.append("images", f));
  form.append("mode", mode);
  return form;
}

// XHR instead of fetch because only XHR reports upload progress.
function postReconstruct<T>(form: FormData, onUpload: (fraction: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/reconstruct");
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onUpload(e.loaded / e.total);
    };
    xhr.onload = () => {
      const body = xhr.response ?? {};
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(body as T);
      } else {
        const message = [body.error, body.detail].filter(Boolean).join(" ");
        reject(new ApiError(message || `Хүсэлт амжилтгүй боллоо (${xhr.status}).`));
      }
    };
    xhr.timeout = 15 * 60 * 1000;
    xhr.ontimeout = () => reject(new ApiError("Сервер хэт удаан хариулж байна. Дахин оролдоно уу."));
    xhr.onerror = () => reject(new ApiError("Сервертэй холбогдож чадсангүй. API ажиллаж байгаа эсэхийг шалгана уу."));
    xhr.send(form);
  });
}

export function buildPointCloud(files: File[], onUpload: (fraction: number) => void) {
  return postReconstruct<PointCloudResult>(uploadForm(files, "points"), onUpload);
}

export function startMeshJob(files: File[], onUpload: (fraction: number) => void, mode: "mesh" | "ai" = "mesh") {
  return postReconstruct<{ job_id: string; status_url: string }>(uploadForm(files, mode), onUpload);
}

export function getMeshJob(statusUrl: string) {
  return fetch(statusUrl, { cache: "no-store" }).then((r) => json<MeshJob>(r));
}

export function updateArModel(
  jobId: string,
  body: { height_cm: number | null; material: Record<string, unknown> | null }
) {
  return fetch(`/api/jobs/${jobId}/ar`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).then((r) =>
    json<{ ar_url: string; ar_height_cm: number | null; ar_material: Record<string, unknown> | null }>(r)
  );
}

export type ScanSummary = {
  id: string;
  kind: Mode;
  status: "done" | "running" | "failed";
  created_at: string;
  thumb_url: string | null;
  num_images: number | null;
  num_points?: number | null;
  size_cm?: [number, number, number] | null;
  ar_height_cm?: number | null;
};

export type SavedScan =
  | (MeshJob & { kind: "mesh"; job_id: string })
  | {
      kind: "points";
      job_id: string;
      num_points: number | null;
      num_images_used: number | null;
      ply_url: string;
      download_url: string;
    };

export function getHistory() {
  return fetch("/api/history", { cache: "no-store" }).then((r) => json<{ scans: ScanSummary[] }>(r));
}

export function openScan(id: string) {
  return fetch(`/api/history/${id}`, { cache: "no-store" }).then((r) => json<SavedScan>(r));
}

export function deleteScan(id: string) {
  return fetch(`/api/history/${id}`, { method: "DELETE" }).then((r) => json<{ deleted: string }>(r));
}
