"use client";

import { useEffect, useState } from "react";
import { ArrowRightIcon, ChevronDownIcon, LoaderIcon } from "lucide-react";
import { ArPanel } from "@/components/ar-panel";
import { BuildStatus } from "@/components/build-status";
import { HistorySheet } from "@/components/history-sheet";
import { ModePicker } from "@/components/mode-picker";
import { PhotoDropzone } from "@/components/photo-dropzone";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ViewerPanel } from "@/components/viewer/viewer-panel";
import { useReconstruction } from "@/hooks/use-reconstruction";
import { getCapabilities, type Capabilities, type Mode } from "@/lib/api";
import { DEFAULT_LIGHTING, DEFAULT_MATERIAL } from "@/lib/material";
import { DEFAULT_SCENE } from "@/lib/scene";
import { cn } from "@/lib/utils";

const MIN_PHOTOS = 3;

const TIPS = [
  "Объектыг нэг өндрөөс бүтэн тойрч, 10–15° тутамд нэг зураг ав. Дараа нь арай өндрөөс дахин нэг тойр.",
  "Зураг бүрт объект ойролцоо ижил хэмжээтэй харагдах ёстой. Хэт ойроос бүү ав.",
  "Гэрэл зөөлөн, жигд байх хэрэгтэй. Шил, гялгар гадаргуу биш, бүдэг барзгар гадаргуун дээр тавь.",
  "AR-д бодит хэмжээгээр харуулахын тулд объектынхоо өндрийг хэмжээд, загвар бэлэн болсны дараа оруул.",
];

export default function Home() {
  const [files, setFiles] = useState<File[]>([]);
  const [mode, setMode] = useState<Mode>("points");
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [material, setMaterial] = useState(DEFAULT_MATERIAL);
  const [lighting, setLighting] = useState(DEFAULT_LIGHTING);
  const [scene, setScene] = useState(DEFAULT_SCENE);
  const recon = useReconstruction();
  const busy = recon.phase === "uploading" || recon.phase === "processing";
  const indeterminate = recon.phase === "processing" && recon.mode !== "mesh";
  const minPhotos = mode === "ai" ? 1 : MIN_PHOTOS;
  const pct = Math.round(recon.progress * 100);

  useEffect(() => {
    getCapabilities()
      .then((c) => {
        setCaps(c);
        if (c.mesh) setMode("mesh");
      })
      .catch(() => setCaps({ mesh: false, mesh_reason: "5050 порт дээрх сервертэй холбогдож чадсангүй." }));
  }, []);

  const summary =
    recon.result?.kind === "mesh"
      ? recon.result.job.source === "ai"
        ? "Зурагнаас AI загвар бэлэн боллоо."
        : recon.result.job.num_images
        ? `${recon.result.job.num_images} зургаас 3D загвар бэлэн боллоо.`
        : "3D загвар бэлэн боллоо."
      : recon.result?.kind === "points"
        ? `${recon.result.numPoints.toLocaleString()} цэг гаргалаа.`
        : undefined;

  return (
    <div className="mx-auto flex min-h-dvh max-w-[1680px] flex-col lg:h-dvh lg:overflow-hidden lg:px-8">
      <main className="grid flex-1 lg:min-h-0 lg:gap-5 lg:pt-5 lg:grid-cols-[minmax(340px,400px)_1fr] lg:grid-rows-[minmax(0,1fr)_auto] lg:pb-5 xl:grid-cols-[minmax(340px,390px)_1fr_minmax(300px,340px)] xl:grid-rows-[minmax(0,1fr)]">
        <aside className="relative z-10 -mt-8 flex flex-col gap-4 rounded-t-[32px] bg-background px-4 pt-3 shadow-[0_-16px_40px_-24px_rgb(15_23_42/0.35)] sm:px-6 lg:row-span-2 lg:mt-0 lg:min-h-0 lg:rounded-none lg:bg-transparent lg:px-0 lg:pt-0 lg:shadow-none xl:row-span-1">
          <span aria-hidden className="mx-auto h-1.5 w-10 shrink-0 rounded-full bg-border lg:hidden" />
          <div className="flex flex-col gap-6 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
            <div className="animate-rise space-y-3 pt-2">
              <div className="flex justify-end">
                <HistorySheet
                  currentId={recon.result?.jobId}
                  refreshKey={recon.result?.jobId}
                  disabled={busy}
                  onOpen={recon.showScan}
                  onDeleted={(id) => {
                    if (recon.result?.jobId === id) recon.clearResult();
                  }}
                />
              </div>
              <h1 className="text-[32px] leading-[0.95] font-extrabold tracking-tight uppercase sm:text-[44px]">
                Объектоо
                <br />
                3D болго
              </h1>
              <p className="max-w-sm text-[15px] leading-relaxed text-muted-foreground">
                Дурын объектын зургийг оруулаад эргүүлж, өнгө төрхийг нь өөрчилж, өрөөндөө байрлуулж болох 3D загвар аваарай.
              </p>
            </div>

            <section className="animate-rise space-y-3 [animation-delay:60ms]">
              <StepLabel n="1" title="Зураг" />
              <PhotoDropzone files={files} onChange={setFiles} disabled={busy} />
            </section>

            <section className="animate-rise space-y-3 [animation-delay:120ms]">
              <StepLabel n="2" title="Скан төрөл" />
              <ModePicker
                value={mode}
                onChange={setMode}
                meshAvailable={!!caps?.mesh}
                meshReason={caps?.mesh_reason}
                disabled={busy}
              />
            </section>

            <Collapsible className="animate-rise rounded-[24px] bg-secondary [animation-delay:240ms]">
              <CollapsibleTrigger className="group flex w-full items-center gap-2 px-5 py-4 text-left text-sm font-semibold">
                Сайн скан хийх зөвлөгөө
                <ChevronDownIcon className="ml-auto size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
              </CollapsibleTrigger>
              <CollapsibleContent>
                <ul className="space-y-2.5 px-5 pb-5 text-sm text-muted-foreground">
                  {TIPS.map((tip) => (
                    <li key={tip} className="flex gap-2.5 leading-relaxed">
                      <span className="mt-2 size-1.5 shrink-0 rounded-full bg-brand" />
                      {tip}
                    </li>
                  ))}
                </ul>
              </CollapsibleContent>
            </Collapsible>
          </div>

          <section className="animate-rise sticky bottom-0 z-10 space-y-3 bg-background pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] [animation-delay:180ms] lg:static lg:bg-transparent lg:pb-0">
            <button
              type="button"
              disabled={busy || files.length < minPhotos}
              onClick={() => recon.run(files, mode)}
              aria-live="polite"
              className={cn(
                "group relative flex h-16 w-full items-center justify-between overflow-hidden rounded-full bg-[linear-gradient(115deg,#06080b_40%,#24414f)] pr-2 pl-7 text-base font-semibold text-white shadow-xl shadow-slate-900/20 transition active:scale-[0.99] disabled:pointer-events-none",
                !busy && "disabled:opacity-35",
              )}
            >
              {busy &&
                (indeterminate ? (
                  <span
                    aria-hidden
                    className="absolute inset-y-0 w-1/3 animate-[slide_1.4s_ease-in-out_infinite] bg-white/15"
                  />
                ) : (
                  <span
                    aria-hidden
                    className="absolute inset-y-0 left-0 bg-white/15 transition-[width] duration-500"
                    style={{ width: `${pct}%` }}
                  />
                ))}
              <span className="tabular relative">
                {busy
                  ? `${recon.phase === "uploading" ? "Илгээж байна" : "Бүтээж байна"}…${indeterminate ? "" : ` ${pct}%`}`
                  : mode === "mesh"
                    ? "3D загвар бүтээх"
                    : mode === "ai"
                      ? "AI загвар үүсгэх"
                      : "Цэгэн үүл бүтээх"}
              </span>
              <span className="relative flex size-12 items-center justify-center rounded-full bg-white text-slate-900 transition-transform group-hover:translate-x-0.5">
                {busy ? <LoaderIcon className="size-5 animate-spin" /> : <ArrowRightIcon className="size-5" />}
              </span>
            </button>
            {files.length > 0 && files.length < minPhotos && (
              <p className="text-center text-xs text-muted-foreground">Дор хаяж {minPhotos} зураг оруулна уу.</p>
            )}
            {mode === "ai" && files.length > 1 && (
              <p className="text-center text-xs text-muted-foreground">AI горим зөвхөн эхний зургийг ашиглана.</p>
            )}
            <BuildStatus phase={recon.phase} error={recon.error} summary={summary} />
          </section>
        </aside>

        <ViewerPanel
          result={recon.result}
          busy={busy}
          material={material}
          onMaterialChange={setMaterial}
          lighting={lighting}
          onLightingChange={setLighting}
          scene={scene}
          onSceneChange={setScene}
          className="animate-rise order-first h-[62svh] min-h-[380px] rounded-none [animation-delay:90ms] lg:order-none lg:h-full lg:min-h-0 lg:rounded-[32px]"
        />

        <ArPanel
          result={recon.result}
          material={material}
          onJobUpdate={recon.updateMeshJob}
          className="animate-rise bg-background px-4 pt-2 pb-8 [animation-delay:150ms] sm:px-6 lg:col-start-2 lg:bg-transparent lg:p-0 xl:col-start-auto xl:h-full xl:min-h-0"
        />
      </main>
    </div>
  );
}

function StepLabel({ n, title }: { n: string; title: string }) {
  return (
    <h2 className="flex items-center gap-2.5 text-sm font-semibold">
      <span className="tabular flex size-6 items-center justify-center rounded-full bg-primary text-[11px] text-primary-foreground">
        {n}
      </span>
      {title}
    </h2>
  );
}
