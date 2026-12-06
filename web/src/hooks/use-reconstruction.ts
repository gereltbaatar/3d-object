"use client";

import { useCallback, useRef, useState } from "react";
import {
  buildPointCloud,
  getMeshJob,
  startMeshJob,
  type MeshJob,
  type Mode,
  type Point,
  type SavedScan,
} from "@/lib/api";

export type Phase = "idle" | "uploading" | "processing" | "done" | "error";

export type Result =
  | {
      kind: "points";
      jobId: string;
      // Fresh builds carry the points; scans reopened from history load the .ply.
      points?: Point[];
      plyUrl?: string;
      numPoints: number;
      imagesUsed: number | null;
      downloadUrl: string;
    }
  | { kind: "mesh"; jobId: string; job: MeshJob };

const POLL_MS = 1500;

export function useReconstruction() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [mode, setMode] = useState<Mode>("points");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const runId = useRef(0);

  const run = useCallback(async (files: File[], runMode: Mode) => {
    const id = ++runId.current;
    const live = () => id === runId.current;
    setMode(runMode);
    setPhase("uploading");
    setProgress(0);
    setError(null);

    const onUpload = (fraction: number) => {
      if (!live()) return;
      setProgress(fraction);
      if (fraction >= 1) {
        setPhase("processing");
        setProgress(0);
      }
    };

    try {
      if (runMode === "points") {
        const data = await buildPointCloud(files, onUpload);
        if (!live()) return;
        setResult({
          kind: "points",
          jobId: data.job_id,
          points: data.points,
          numPoints: data.num_points,
          imagesUsed: data.num_images_used,
          downloadUrl: data.download_url,
        });
        setPhase("done");
        return;
      }

      const { job_id, status_url } = await startMeshJob(files, onUpload, runMode);
      setPhase("processing");
      for (;;) {
        await new Promise((r) => setTimeout(r, POLL_MS));
        if (!live()) return;
        const job = await getMeshJob(status_url);
        if (job.status === "error") throw new Error(job.error || "3D загвар бүтээж чадсангүй.");
        setProgress(job.progress);
        if (job.status === "done") {
          setResult({ kind: "mesh", jobId: job_id, job });
          setPhase("done");
          return;
        }
      }
    } catch (e) {
      if (!live()) return;
      setError(e instanceof Error ? e.message : String(e));
      setPhase("error");
    }
  }, []);

  const updateMeshJob = useCallback((patch: Partial<MeshJob>) => {
    setResult((r) => (r?.kind === "mesh" ? { ...r, job: { ...r.job, ...patch } } : r));
  }, []);

  const showScan = useCallback((scan: SavedScan) => {
    runId.current++;
    setError(null);
    setProgress(1);
    setMode(scan.kind);
    setResult(
      scan.kind === "mesh"
        ? { kind: "mesh", jobId: scan.job_id, job: scan }
        : {
            kind: "points",
            jobId: scan.job_id,
            plyUrl: scan.ply_url,
            numPoints: scan.num_points ?? 0,
            imagesUsed: scan.num_images_used,
            downloadUrl: scan.download_url,
          }
    );
    setPhase("done");
  }, []);

  const clearResult = useCallback(() => {
    runId.current++;
    setResult(null);
    setPhase("idle");
  }, []);

  return { phase, progress, mode, result, error, run, updateMeshJob, showScan, clearResult };
}
