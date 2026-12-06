"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { BoxIcon, LoaderIcon, QrCodeIcon, RulerIcon } from "lucide-react";
import { toast } from "@yusufceng1z/ding-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { Result } from "@/hooks/use-reconstruction";
import { getLanIp, updateArModel, type MeshJob } from "@/lib/api";
import { MATERIAL_PRESETS, arMaterial, sameArMaterial, type MaterialSettings } from "@/lib/material";
import { cn } from "@/lib/utils";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const CARD =
  "flex flex-col rounded-[32px] bg-card p-5 shadow-[0_1px_0_rgb(0_0_0/0.04),0_12px_40px_-12px_rgb(15_23_42/0.18)]";
const QR_CARD = cn(CARD, "shrink-0");
const SETTINGS_CARD = cn(CARD, "xl:min-h-0 xl:flex-1 xl:overflow-y-auto");

type Props = {
  result: Result | null;
  material: MaterialSettings;
  onJobUpdate: (patch: Partial<MeshJob>) => void;
  className?: string;
};

export function ArPanel({ result, material, onJobUpdate, className }: Props) {
  const ready = result?.kind === "mesh" && !!result.job.ar_url;
  return (
    <section
      aria-label="AR-д харах"
      className={cn("flex flex-col gap-5 lg:grid lg:grid-cols-2 xl:flex", className)}
    >
      {ready ? (
        <ArReady
          key={result.jobId}
          jobId={result.jobId}
          job={result.job}
          material={material}
          onJobUpdate={onJobUpdate}
        />
      ) : (
        <ArPlaceholder pointsOnly={result?.kind === "points"} />
      )}
    </section>
  );
}

function ArHeading() {
  return (
    <div className="mb-4 flex items-center gap-2">
      <h2 className="text-lg font-semibold tracking-tight">Өрөөндөө харах</h2>
      <span className="rounded-full bg-gradient-to-r from-cyan-300 to-sky-400 px-2.5 py-0.5 text-[11px] font-bold text-sky-950">
        AR
      </span>
    </div>
  );
}

function ArPlaceholder({ pointsOnly }: { pointsOnly: boolean }) {
  return (
    <>
      <div className={QR_CARD}>
        <ArHeading />
        <div className="flex flex-1 flex-col items-center justify-center gap-4 rounded-[24px] bg-secondary px-6 py-10 text-center pointer-coarse:py-6">
          <span className="flex size-[168px] items-center justify-center rounded-[24px] border-2 border-dashed border-border bg-background text-muted-foreground/60 pointer-coarse:hidden">
            <QrCodeIcon className="size-14" strokeWidth={1.25} />
          </span>
          <p className="max-w-56 text-sm leading-relaxed text-muted-foreground">
            {pointsOnly
              ? "AR-д 3D загвар скан хэрэгтэй. Цэгэн үүлийг AR-д байрлуулах боломжгүй."
              : (
                  <>
                    <span className="pointer-coarse:hidden">
                      3D загвар скан хийхэд AR код энд гарч ирнэ. iPhone-оороо уншуулаарай.
                    </span>
                    <span className="hidden pointer-coarse:inline">3D загвар скан хийгээд өрөөндөө байрлуулаарай.</span>
                  </>
                )}
          </p>
        </div>
      </div>
      <div className={SETTINGS_CARD}>
        <h2 className="mb-4 text-lg font-semibold tracking-tight">AR тохиргоо</h2>
        <div className="flex flex-1 items-center justify-center rounded-[24px] bg-secondary px-6 py-10 text-center">
          <p className="max-w-56 text-sm leading-relaxed text-muted-foreground">
            Бодит өндөр, өнгөлгөөний тохиргоо 3D загвар скан хийсний дараа гарна.
          </p>
        </div>
      </div>
    </>
  );
}

function ArReady({
  jobId,
  job,
  material,
  onJobUpdate,
}: {
  jobId: string;
  job: MeshJob;
  material: MaterialSettings;
  onJobUpdate: (patch: Partial<MeshJob>) => void;
}) {
  const estimatedHeight = job.size_cm?.[1] ?? 0;
  const [height, setHeight] = useState(String(job.ar_height_cm ?? Math.round(estimatedHeight)));
  const [includeMaterial, setIncludeMaterial] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lanIp, setLanIp] = useState<string | null | undefined>(undefined);
  const { hostname, port } = window.location;
  const isLocal = LOCAL_HOSTS.has(hostname);

  useEffect(() => {
    if (!isLocal) return;
    getLanIp()
      .then(({ lan_ip }) => setLanIp(lan_ip))
      .catch(() => setLanIp(null));
  }, [isLocal]);

  // undefined = still looking up the Wi-Fi address, null = none found.
  const suffix = port ? `:${port}` : "";
  const host = !isLocal ? `${hostname}${suffix}` : lanIp ? `${lanIp}${suffix}` : lanIp;
  const arUrl = host && job.ar_url ? `http://${host}${job.ar_url}#allowsContentScaling=0` : null;

  const parsed = Number(height);
  const valid = Number.isFinite(parsed) && parsed >= 0.5 && parsed <= 1000;
  const materialSynced = includeMaterial ? sameArMaterial(material, job.ar_material) : !job.ar_material;
  const dirty = valid && (parsed !== job.ar_height_cm || !materialSynced);
  const presetLabel =
    MATERIAL_PRESETS.find((p) => p.id === material.preset)?.label ??
    (material.preset === "custom" ? "Өөрийн" : "Эх");

  async function applyChanges(e: React.FormEvent) {
    e.preventDefault();
    if (!dirty) return;
    setSaving(true);
    try {
      const res = await updateArModel(jobId, {
        height_cm: parsed,
        material: includeMaterial ? arMaterial(material) : null,
      });
      onJobUpdate(res);
      toast.success(`AR загвар шинэчлэгдлээ: ${res.ar_height_cm} см өндөр${res.ar_material ? `, ${presetLabel}` : ""}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "AR загварыг шинэчилж чадсангүй.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className={cn(QR_CARD, "animate-rise")}>
        <ArHeading />
        {arUrl && (
          <a
            href={arUrl}
            rel="ar"
            className="hidden h-14 items-center justify-center gap-2.5 rounded-full bg-gradient-to-r from-cyan-300 to-sky-400 text-[15px] font-semibold text-sky-950 shadow-lg shadow-sky-500/20 transition active:scale-[0.96] pointer-coarse:flex"
          >
            <BoxIcon className="size-5" />
            AR-д нээх
          </a>
        )}
        <div className="relative flex flex-1 flex-col items-center justify-center rounded-[24px] bg-[radial-gradient(120%_90%_at_50%_0%,#e6fbff,#f2f2f8_60%)] p-4 pointer-coarse:hidden">
          <div className="relative w-full rounded-[22px] bg-white p-4 shadow-[0_10px_30px_-10px_rgb(15_23_42/0.35)]">
            {arUrl ? (
              <QRCodeSVG
                value={arUrl}
                size={320}
                level="M"
                marginSize={0}
                fgColor="#0b0f14"
                style={{ width: "100%", height: "auto", display: "block" }}
              />
            ) : (
              <div className="flex aspect-square w-full items-center justify-center text-center text-xs text-muted-foreground">
                {host === null ? "Wi-Fi хаяг олдсонгүй" : <LoaderIcon className="size-5 animate-spin" />}
              </div>
            )}
            {saving && (
              <div className="absolute inset-0 flex items-center justify-center rounded-[22px] bg-white/85">
                <LoaderIcon className="size-5 animate-spin" />
              </div>
            )}
          </div>
          <p className="mt-3 text-sm font-medium">iPhone-ий камераар уншуулна уу</p>
        </div>
      </div>

      <div className={cn(SETTINGS_CARD, "animate-rise [animation-delay:60ms]")}>
        <h2 className="mb-4 text-lg font-semibold tracking-tight">AR тохиргоо</h2>
        <form onSubmit={applyChanges} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="ar-height" className="flex items-center gap-1.5 text-sm">
              <RulerIcon className="size-3.5 text-brand-foreground" /> Бодит өндөр
            </Label>
            <div className="relative">
              <Input
                id="ar-height"
                type="number"
                inputMode="decimal"
                min={0.5}
                max={1000}
                step={0.1}
                value={height}
                onChange={(e) => setHeight(e.target.value)}
                aria-invalid={!valid}
                className="tabular h-11 rounded-full border-0 bg-secondary px-4 pr-12 text-[15px] shadow-none"
              />
              <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm text-muted-foreground">
                см
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-2xl bg-secondary px-4 py-3">
            <Label htmlFor="ar-material" className="flex flex-col items-start gap-0.5 font-normal">
              <span className="text-sm font-medium">Сонгосон материалыг ашиглах</span>
              <span className="text-xs text-muted-foreground">{presetLabel} өнгөлгөө ба өнгө</span>
            </Label>
            <Switch id="ar-material" checked={includeMaterial} onCheckedChange={setIncludeMaterial} />
          </div>

          <button
            type="submit"
            disabled={!dirty || saving}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground transition hover:bg-primary/85 active:scale-[0.98] disabled:bg-secondary disabled:text-muted-foreground"
          >
            {saving && <LoaderIcon className="size-4 animate-spin" />}
            {dirty ? "AR загварыг шинэчлэх" : "AR загвар шинэчлэгдсэн"}
          </button>
        </form>
      </div>
    </>
  );
}
