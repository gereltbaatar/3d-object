"use client";

import { useCallback, useEffect, useState } from "react";
import { BoxIcon, HistoryIcon, LoaderIcon, ScanIcon, Trash2Icon } from "lucide-react";
import { toast } from "@yusufceng1z/ding-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { deleteScan, getHistory, openScan, type SavedScan, type ScanSummary } from "@/lib/api";
import { cn } from "@/lib/utils";

type Filter = "all" | "mesh" | "points";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Бүгд" },
  { id: "mesh", label: "3D загвар" },
  { id: "points", label: "Цэгэн үүл" },
];

type Props = {
  currentId?: string;
  refreshKey?: string;
  disabled?: boolean;
  onOpen: (scan: SavedScan) => void;
  onDeleted: (id: string) => void;
};

export function HistorySheet({ currentId, refreshKey, disabled, onOpen, onDeleted }: Props) {
  const [open, setOpen] = useState(false);
  const [scans, setScans] = useState<ScanSummary[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [opening, setOpening] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ScanSummary | null>(null);

  const refresh = useCallback(() => {
    getHistory()
      .then((r) => setScans(r.scans))
      .catch(() => setScans([]));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh, refreshKey]);

  const doneCount = scans?.filter((s) => s.status === "done").length ?? 0;
  const visible = scans?.filter((s) => filter === "all" || s.kind === filter) ?? null;

  async function handleOpen(scan: ScanSummary) {
    if (scan.status !== "done") return;
    if (disabled) {
      toast.warning("Скан бүтээгдэж дуусахыг хүлээнэ үү.");
      return;
    }
    setOpening(scan.id);
    try {
      onOpen(await openScan(scan.id));
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Сканыг нээж чадсангүй.");
    } finally {
      setOpening(null);
    }
  }

  async function confirmDelete() {
    const scan = pendingDelete;
    setPendingDelete(null);
    if (!scan) return;
    setScans((list) => list?.filter((s) => s.id !== scan.id) ?? list);
    try {
      await deleteScan(scan.id);
      onDeleted(scan.id);
      toast.success("Скан устгагдлаа.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Устгаж чадсангүй.");
      refresh();
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) refresh();
      }}
    >
      <SheetTrigger asChild>
        <button
          type="button"
          className="flex h-10 items-center gap-2 rounded-full bg-secondary pr-2 pl-4 text-sm font-semibold transition hover:bg-accent active:scale-[0.97]"
        >
          <HistoryIcon className="size-4" />
          Миний скан
          <span className="tabular flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] text-primary-foreground">
            {doneCount}
          </span>
        </button>
      </SheetTrigger>

      <SheetContent
        side="right"
        className="w-full gap-0 border-0 bg-background p-0 sm:max-w-[460px] sm:rounded-l-[32px]"
      >
        <SheetHeader className="px-6 pt-7 pb-4">
          <SheetTitle className="text-2xl font-extrabold tracking-tight uppercase">Миний скан</SheetTitle>
          <SheetDescription>
            {scans === null ? "Ачаалж байна…" : `${doneCount} хадгалсан скан. Дарж нээгээд дахин үзнэ үү.`}
          </SheetDescription>
        </SheetHeader>

        <div className="flex gap-1 px-6 pb-4" role="tablist" aria-label="Скан шүүх">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                "relative rounded-full px-3.5 py-1.5 text-sm font-semibold transition",
                filter === f.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-8">
          {visible === null ? (
            <div className="grid grid-cols-2 gap-3">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="aspect-4/5 rounded-[24px]" />
              ))}
            </div>
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-[24px] bg-secondary px-6 py-14 text-center">
              <HistoryIcon className="size-8 text-muted-foreground/60" strokeWidth={1.5} />
              <p className="text-sm text-muted-foreground">
                {filter === "all" ? "Одоогоор хадгалсан скан алга." : "Энэ төрлийн скан алга."}
              </p>
            </div>
          ) : (
            <ul className="grid grid-cols-2 gap-3">
              {visible.map((scan, i) => (
                <li key={scan.id} className="animate-rise" style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}>
                  <ScanCard
                    scan={scan}
                    current={scan.id === currentId}
                    opening={opening === scan.id}
                    onOpen={() => handleOpen(scan)}
                    onDelete={() => setPendingDelete(scan)}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </SheetContent>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <AlertDialogContent className="rounded-[28px]">
          <AlertDialogHeader>
            <AlertDialogTitle>Энэ сканыг устгах уу?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete && `${formatWhen(pendingDelete.created_at)} хийсэн`} скан болон түүний бүх файл (загвар, AR,
              цэгэн үүл) бүрмөсөн устна. Буцаах боломжгүй.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full">Болих</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={confirmDelete} className="rounded-full">
              Устгах
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  );
}

function ScanCard({
  scan,
  current,
  opening,
  onOpen,
  onDelete,
}: {
  scan: ScanSummary;
  current: boolean;
  opening: boolean;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const running = scan.status === "running";
  const failed = scan.status === "failed";
  const details = [
    scan.num_images ? `${scan.num_images} зураг` : null,
    scan.kind === "mesh" && scan.ar_height_cm ? `${scan.ar_height_cm} см` : null,
    scan.kind === "points" && scan.num_points ? `${scan.num_points.toLocaleString()} цэг` : null,
  ].filter(Boolean);

  return (
    <div
      className={cn(
        "group relative aspect-4/5 overflow-hidden rounded-[24px] bg-secondary transition",
        current && "ring-2 ring-brand ring-offset-2 ring-offset-background"
      )}
    >
      <button
        type="button"
        disabled={running || failed}
        onClick={onOpen}
        aria-label={`${formatWhen(scan.created_at)} хийсэн скан нээх`}
        className="absolute inset-0 outline-none focus-visible:ring-3 focus-visible:ring-ring/60 disabled:cursor-default"
      >
        {scan.thumb_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- thumbnails come from the local API
          <img
            src={scan.thumb_url}
            alt=""
            className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          <span className="flex size-full items-center justify-center bg-[radial-gradient(120%_90%_at_50%_10%,#ffffff,#e9ecf3)] text-foreground/25">
            {scan.kind === "mesh" ? (
              <BoxIcon className="size-12" strokeWidth={1.2} />
            ) : (
              <ScanIcon className="size-12" strokeWidth={1.2} />
            )}
          </span>
        )}
        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent px-3.5 pt-10 pb-3 text-left text-white">
          <span className="block text-[13px] font-semibold">{formatWhen(scan.created_at)}</span>
          {details.length > 0 && <span className="block text-[11px] text-white/75">{details.join(" · ")}</span>}
        </span>
      </button>

      <span className="pointer-events-none absolute top-2.5 left-2.5 flex gap-1">
        <span className="rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold tracking-wide text-slate-900 backdrop-blur">
          {scan.kind === "mesh" ? "3D" : "ЦЭГ"}
        </span>
        {scan.ar_height_cm ? (
          <span className="rounded-full bg-gradient-to-r from-cyan-300 to-sky-400 px-2 py-0.5 text-[10px] font-bold text-sky-950">
            AR
          </span>
        ) : null}
      </span>

      {!running && (
        <button
          type="button"
          onClick={onDelete}
          aria-label="Сканыг устгах"
          className="absolute top-2 right-2 flex size-8 items-center justify-center rounded-full bg-white/90 text-slate-700 opacity-100 shadow-sm backdrop-blur transition hover:bg-white hover:text-destructive sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
        >
          <Trash2Icon className="size-4" />
        </button>
      )}

      {(running || opening || failed) && (
        <span
          className={cn(
            "pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm font-semibold backdrop-blur-[2px]",
            failed ? "bg-white/70 text-destructive" : "bg-white/60 text-foreground"
          )}
        >
          {failed ? "Амжилтгүй болсон" : <LoaderIcon className="size-5 animate-spin" />}
          {running && "Бүтээж байна…"}
        </span>
      )}
    </div>
  );
}

function formatWhen(iso: string) {
  const date = new Date(iso);
  const minutes = Math.round((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return "Саяхан";
  if (minutes < 60) return `${minutes} мин өмнө`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} цагийн өмнө`;
  const days = Math.round(hours / 24);
  if (days === 1) return "Өчигдөр";
  if (days < 7) return `${days} өдрийн өмнө`;
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, "0")}.${String(date.getDate()).padStart(2, "0")}`;
}
