"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import {
  BoxIcon,
  CameraIcon,
  DownloadIcon,
  LoaderIcon,
  LocateFixedIcon,
  Maximize2Icon,
  Minimize2Icon,
  PaletteIcon,
  PauseIcon,
  PlayIcon,
  ScanIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Result } from "@/hooks/use-reconstruction";
import type { LightingSettings, MaterialSettings } from "@/lib/material";
import { backdropCss, resolveBackdrop, type Backdrop, type SceneSettings } from "@/lib/scene";
import { cn } from "@/lib/utils";
import { MaterialPanel } from "./material-panel";
import type { SceneSource } from "./model-scene";

const ModelScene = dynamic(() => import("./model-scene"), {
  ssr: false,
  loading: () => <CenteredNote icon={<LoaderIcon className="size-4 animate-spin" />}>3D дэлгэцийг ачаалж байна…</CenteredNote>,
});

export type MeshView = "mesh" | "points";

type Props = {
  result: Result | null;
  busy: boolean;
  material: MaterialSettings;
  onMaterialChange: (m: MaterialSettings) => void;
  lighting: LightingSettings;
  onLightingChange: (l: LightingSettings) => void;
  scene: SceneSettings;
  onSceneChange: (s: SceneSettings) => void;
  className?: string;
};

export function ViewerPanel({
  result,
  busy,
  material,
  onMaterialChange,
  lighting,
  onLightingChange,
  scene,
  onSceneChange,
  className,
}: Props) {
  const [meshView, setMeshView] = useState<MeshView>("mesh");
  const [autoRotate, setAutoRotate] = useState(true);
  const [fitKey, setFitKey] = useState(0);
  const [panelOpen, setPanelOpen] = useState(false);

  const [fullscreen, setFullscreen] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const captureRef = useRef<(() => string) | null>(null);

  const source = sceneSource(result, meshView);
  const canEditMaterial = !!source;
  const showPanel = panelOpen && canEditMaterial;
  const panelLabel = source?.type === "mesh" ? "Материал" : "Тохиргоо";
  const backdrop = resolveBackdrop(scene);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === sectionRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else sectionRef.current?.requestFullscreen();
  }

  function saveImage() {
    const shot = captureRef.current?.();
    if (shot && result) downloadSnapshot(shot, backdrop, `3d-scan-${result.jobId}.png`);
  }

  return (
    <section
      ref={sectionRef}
      aria-label="3D дэлгэц"
      className={cn(
        "relative isolate overflow-hidden rounded-[32px] shadow-[inset_0_0_0_1px_rgb(15_23_42/0.05)] transition-[background] duration-500",
        fullscreen && "rounded-none",
        className
      )}
      style={{ background: backdropCss(backdrop) }}
    >
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-x-[12%] bottom-[8%] -z-10 h-[30%] rounded-[50%]",
          backdrop.dark
            ? "bg-[radial-gradient(closest-side,rgb(0_0_0/0.35),transparent)]"
            : "bg-[radial-gradient(closest-side,rgb(15_23_42/0.10),transparent)]"
        )}
      />

      {source ? (
        <div className="absolute inset-0">
          <ModelScene
            source={source}
            autoRotate={autoRotate}
            fitKey={fitKey}
            material={material}
            lighting={lighting}
            scene={scene}
            dark={backdrop.dark}
            captureRef={captureRef}
          />
        </div>
      ) : (
        <EmptyState busy={busy} dark={backdrop.dark} />
      )}

      {showPanel && (
        <div className="absolute inset-x-3 top-16 bottom-12 z-30 flex justify-center lg:inset-x-auto lg:top-20 lg:right-4 lg:bottom-24 lg:z-20">
          <MaterialPanel
            view={source?.type === "mesh" ? "mesh" : "points"}
            scene={scene}
            onSceneChange={onSceneChange}
            material={material}
            onMaterialChange={onMaterialChange}
            lighting={lighting}
            onLightingChange={onLightingChange}
            onClose={() => setPanelOpen(false)}
          />
        </div>
      )}

      {result && (
        <>
          <div className="absolute inset-x-0 top-0 z-20 flex flex-wrap items-center gap-2 p-4 lg:p-5">
            <Badge variant="secondary" className="tabular h-8 gap-1.5 rounded-full bg-white/80 px-3.5 shadow-sm backdrop-blur">
              {stats(result, meshView)}
            </Badge>
            <div className="ml-auto hidden items-center gap-1 rounded-full bg-white/85 p-1.5 lg:flex shadow-[0_8px_24px_-10px_rgb(15_23_42/0.25)] backdrop-blur">
              {result.kind === "mesh" && (
                <ToggleGroup
                  type="single"
                  size="sm"
                  spacing={0}
                  value={meshView}
                  onValueChange={(v) => v && setMeshView(v as MeshView)}
                  aria-label="Загварыг харуулах хэлбэр"
                >
                  <ToggleGroupItem value="mesh" className="rounded-full px-3.5 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
                    <BoxIcon /> Загвар
                  </ToggleGroupItem>
                  <ToggleGroupItem value="points" className="rounded-full px-3.5 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
                    <ScanIcon /> Цэгүүд
                  </ToggleGroupItem>
                </ToggleGroup>
              )}
              {canEditMaterial && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant={showPanel ? "secondary" : "ghost"}
                      size="sm"
                      onClick={() => setPanelOpen((v) => !v)}
                      aria-pressed={showPanel}
                      className="gap-1.5 rounded-full"
                    >
                      <PaletteIcon /> {panelLabel}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Өнгө, дэвсгэр, гэрэл</TooltipContent>
                </Tooltip>
              )}
              <IconButton
                label={autoRotate ? "Эргэлтийг зогсоох" : "Эргүүлэх"}
                onClick={() => setAutoRotate((v) => !v)}
              >
                {autoRotate ? <PauseIcon /> : <PlayIcon />}
              </IconButton>
              <IconButton label="Голлуулах" onClick={() => setFitKey((k) => k + 1)}>
                <LocateFixedIcon />
              </IconButton>
              <IconButton label="Зураг авах" onClick={saveImage}>
                <CameraIcon />
              </IconButton>
              <IconButton label={fullscreen ? "Бүтэн дэлгэцээс гарах" : "Бүтэн дэлгэц"} onClick={toggleFullscreen}>
                {fullscreen ? <Minimize2Icon /> : <Maximize2Icon />}
              </IconButton>
              <DownloadMenu result={result} />
            </div>
          </div>

          <div className="absolute top-16 right-3 z-20 flex flex-col gap-3 lg:hidden">
            {canEditMaterial && (
              <RailButton label={panelLabel} active={showPanel} onClick={() => setPanelOpen((v) => !v)}>
                <PaletteIcon />
              </RailButton>
            )}
            {result.kind === "mesh" && (
              <RailButton
                label={meshView === "mesh" ? "Цэгүүд" : "Загвар"}
                onClick={() => setMeshView((v) => (v === "mesh" ? "points" : "mesh"))}
              >
                {meshView === "mesh" ? <ScanIcon /> : <BoxIcon />}
              </RailButton>
            )}
            <RailButton label={autoRotate ? "Зогсоох" : "Эргүүлэх"} onClick={() => setAutoRotate((v) => !v)}>
              {autoRotate ? <PauseIcon /> : <PlayIcon />}
            </RailButton>
            <RailButton label="Голлуулах" onClick={() => setFitKey((k) => k + 1)}>
              <LocateFixedIcon />
            </RailButton>
            <RailButton label="Зураг" onClick={saveImage}>
              <CameraIcon />
            </RailButton>
            <DownloadMenu result={result} rail />
          </div>

          <div className="absolute bottom-0 left-0 z-20 p-5 pb-12 lg:pb-5">
            <Dimensions result={result} />
          </div>
        </>
      )}

      {busy && result && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-white/60 backdrop-blur-[3px]">
          <CenteredNote icon={<LoaderIcon className="size-4 animate-spin text-primary" />}>
            Шинэ загвар бүтээж байна…
          </CenteredNote>
        </div>
      )}
    </section>
  );
}

function sceneSource(result: Result | null, meshView: MeshView): SceneSource | null {
  if (!result) return null;
  if (result.kind === "points") {
    return result.points
      ? { type: "points", id: result.jobId, points: result.points }
      : { type: "ply", id: result.jobId, url: result.plyUrl!, dense: false };
  }
  const { job } = result;
  if (meshView === "points" && job.ply_url) return { type: "ply", id: `${result.jobId}-ply`, url: job.ply_url, dense: true };
  return { type: "mesh", id: `${result.jobId}-mesh`, objUrl: job.obj_url!, textures: job.textures ?? {} };
}

function stats(result: Result, meshView: MeshView) {
  if (result.kind === "points") {
    const photos = result.imagesUsed ? ` · ${result.imagesUsed} зураг` : "";
    return `${result.numPoints.toLocaleString()} цэг${photos}`;
  }
  if (meshView === "points") return `${(result.job.num_points ?? 0).toLocaleString()} цэг`;
  if (result.job.source === "ai") return "AI загвар · TRELLIS.2";
  return result.job.num_images ? `Өнгөт загвар · ${result.job.num_images} зураг` : "Өнгөт загвар";
}

function Dimensions({ result }: { result: Result }) {
  if (result.kind !== "mesh" || !result.job.size_cm) return <span />;
  const [w, h, d] = result.job.size_cm;
  const target = result.job.ar_height_cm;
  const k = target ? target / h : 1;
  const fmt = (v: number) => (v * k).toFixed(1);
  return (
    <div className="rounded-2xl bg-white/85 px-4 py-2.5 shadow-sm backdrop-blur">
      <p className="text-[10px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
        {target ? "Бодит хэмжээ" : "Ойролцоо хэмжээ"}
      </p>
      <p className="tabular text-sm">
        {fmt(w)} <span className="text-muted-foreground">×</span> {fmt(h)}{" "}
        <span className="text-muted-foreground">×</span> {fmt(d)} <span className="text-muted-foreground">см</span>
      </p>
    </div>
  );
}

function DownloadMenu({ result, rail = false }: { result: Result; rail?: boolean }) {
  const items =
    result.kind === "points"
      ? [{ label: "Цэгэн үүл", ext: ".ply", href: result.downloadUrl }]
      : [
          { label: "3D загвар", ext: ".usdz", href: `${result.job.download_url}?download=1` },
          ...(result.job.ar_height_cm
            ? [{ label: `Бодит хэмжээтэй загвар (${result.job.ar_height_cm} см)`, ext: ".usdz", href: `${result.job.ar_url}&download=1` }]
            : []),
          { label: "Нягт цэгэн үүл", ext: ".ply", href: result.job.ply_url! },
        ];

  return (
    <DropdownMenu>
      {rail ? (
        <DropdownMenuTrigger asChild>
          <RailButton label="Татах">
            <DownloadIcon />
          </RailButton>
        </DropdownMenuTrigger>
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Татаж авах">
                <DownloadIcon />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>Татаж авах</TooltipContent>
        </Tooltip>
      )}
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuLabel>Татаж авах</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {items.map((item) => (
          <DropdownMenuItem key={item.href} asChild>
            <a href={item.href} download>
              <span className="flex-1">{item.label}</span>
              <span className="tabular text-xs text-muted-foreground">{item.ext}</span>
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function RailButton({
  label,
  active,
  children,
  ...props
}: { label: string; active?: boolean } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className="group flex flex-col items-center gap-1 outline-none"
      {...props}
    >
      <span
        className={cn(
          "flex size-11 items-center justify-center rounded-full bg-white/85 shadow-[0_6px_18px_-8px_rgb(15_23_42/0.35)] backdrop-blur transition group-active:scale-90 group-focus-visible:ring-3 group-focus-visible:ring-ring/50 [&_svg]:size-[18px]",
          active && "bg-primary text-primary-foreground"
        )}
      >
        {children}
      </span>
      <span className="text-[11px] font-medium text-foreground/80">{label}</span>
    </button>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" onClick={onClick} aria-label={label}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function CenteredNote({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
      {icon}
      {children}
    </div>
  );
}

// The scene is drawn on a transparent canvas, so paint the backdrop under it first.
function downloadSnapshot(dataUrl: string, backdrop: Backdrop, filename: string) {
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d")!;
    const g = ctx.createRadialGradient(img.width / 2, img.height * 0.1, 0, img.width / 2, img.height * 0.1, Math.max(img.width, img.height));
    g.addColorStop(0, backdrop.inner);
    g.addColorStop(1, backdrop.outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, img.width, img.height);
    ctx.drawImage(img, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, "image/png");
  };
  img.src = dataUrl;
}

function EmptyState({ busy, dark }: { busy: boolean; dark: boolean }) {
  return (
    <div
      className={cn(
        "flex h-full flex-col items-center justify-center gap-5 p-8 pb-14 text-center lg:pb-8",
        dark && "text-white [&_p]:text-white/70"
      )}
    >
      <svg viewBox="0 0 120 120" className={cn("size-20 opacity-70 lg:size-28", busy && "animate-pulse")} aria-hidden>
        <g fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round">
          <path d="M60 18 96 38v44L60 102 24 82V38z" opacity="0.9" />
          <path d="M24 38l36 20 36-20M60 58v44" opacity="0.5" />
          <path d="M14 38v44M10 38h8M10 82h8" opacity="0.6" />
          <path d="M24 110h72M24 106v8M96 106v8" opacity="0.6" />
        </g>
      </svg>
      <div className="max-w-sm space-y-2">
        <h2 className="text-xl font-extrabold tracking-tight uppercase lg:text-2xl">{busy ? "Бүтээж байна…" : "Таны 3D загвар энд гарна"}</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {busy
            ? "Түр хүлээнэ үү. Бэлэн болмогц чирж эргүүлж, гүйлгэж томруулж болно."
            : (
                <>
                  <span className="lg:hidden">Доор</span>
                  <span className="hidden lg:inline">Зүүн талд</span> зураг оруулаад бүтээгээрэй. Чирж эргүүлж, гүйлгэж
                  томруулаад, iPhone-оороо өрөөндөө байрлуулаарай.
                </>
              )}
        </p>
      </div>
    </div>
  );
}
