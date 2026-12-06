"use client";

import { useState } from "react";
import { RotateCcwIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  DEFAULT_LIGHTING,
  DEFAULT_MATERIAL,
  ENVIRONMENTS,
  MATERIAL_PRESETS,
  applyPreset,
  type EnvironmentId,
  type LightingSettings,
  type MaterialSettings,
} from "@/lib/material";
import {
  BACKGROUNDS,
  DEFAULT_SCENE,
  HEIGHT_RAMP,
  backdropCss,
  resolveBackdrop,
  type BackgroundId,
  type PointColorMode,
  type SceneSettings,
} from "@/lib/scene";
import { cn } from "@/lib/utils";

type Props = {
  view: "mesh" | "points";
  scene: SceneSettings;
  onSceneChange: (s: SceneSettings) => void;
  material: MaterialSettings;
  onMaterialChange: (m: MaterialSettings) => void;
  lighting: LightingSettings;
  onLightingChange: (l: LightingSettings) => void;
  onClose: () => void;
};

const POINT_COLORS: { id: PointColorMode; label: string }[] = [
  { id: "original", label: "Жинхэнэ" },
  { id: "solid", label: "Нэг өнгө" },
  { id: "height", label: "Өндрөөр" },
];

export function MaterialPanel({
  view,
  scene,
  onSceneChange,
  material,
  onMaterialChange,
  lighting,
  onLightingChange,
  onClose,
}: Props) {
  const [tab, setTab] = useState<"main" | "scene">("main");
  const set = <K extends keyof MaterialSettings>(key: K, value: MaterialSettings[K]) =>
    onMaterialChange({ ...material, [key]: value, preset: "custom" });
  const setScene = <K extends keyof SceneSettings>(key: K, value: SceneSettings[K]) =>
    onSceneChange({ ...scene, [key]: value });
  const tabs = [
    { id: "main" as const, label: view === "mesh" ? "Материал" : "Цэг" },
    { id: "scene" as const, label: "Дэвсгэр" },
  ];

  return (
    <div className="animate-rise flex max-h-full w-[288px] flex-col overflow-hidden rounded-2xl border border-border bg-popover/90 shadow-2xl shadow-black/40 backdrop-blur-xl">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">Тохиргоо</h2>
        <Button
          variant="ghost"
          size="icon-xs"
          className="ml-auto"
          aria-label="Бүх тохиргоог анхны байдалд буцаах"
          onClick={() => {
            onMaterialChange(DEFAULT_MATERIAL);
            onLightingChange(DEFAULT_LIGHTING);
            onSceneChange(DEFAULT_SCENE);
          }}
        >
          <RotateCcwIcon />
        </Button>
        <Button variant="ghost" size="icon-xs" aria-label="Хаах" onClick={onClose}>
          <XIcon />
        </Button>
      </div>

      <div className="flex gap-1 px-4 pt-3" role="tablist" aria-label="Тохиргооны төрөл">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "flex-1 rounded-full py-1.5 text-xs font-semibold transition",
              tab === t.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-5 p-4">
          {tab === "main" && view === "points" && <PointsSection scene={scene} setScene={setScene} />}

          {tab === "scene" && <BackgroundSection scene={scene} setScene={setScene} onSceneChange={onSceneChange} />}

          {tab === "main" && view === "mesh" && (
            <>
              <Section title="Бэлэн сонголт">
                <div className="grid grid-cols-4 gap-2">
                  {MATERIAL_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onMaterialChange(applyPreset(material, p.id))}
                      aria-pressed={material.preset === p.id}
                      className="group flex flex-col items-center gap-1.5 rounded-lg p-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <span
                        className={cn(
                          "size-10 rounded-full ring-1 ring-border transition-all group-hover:scale-105",
                          material.preset === p.id && "ring-2 ring-primary ring-offset-2 ring-offset-popover",
                        )}
                        style={{ background: p.swatch }}
                      />
                      <span
                        className={cn(
                          "text-[11px] text-muted-foreground",
                          material.preset === p.id && "text-foreground",
                        )}
                      >
                        {p.label}
                      </span>
                    </button>
                  ))}
                </div>
              </Section>

              <Separator />

              <Section title="Үндсэн өнгө">
                <Toggle
                  id="use-texture"
                  label="Зургийн бүтэц"
                  checked={material.useTexture}
                  onChange={(v) => set("useTexture", v)}
                />
                <ColorField
                  label={material.useTexture ? "Өнгөний туяа" : "Өнгө"}
                  value={material.useTexture ? material.tint : material.baseColor}
                  onChange={(v) => set(material.useTexture ? "tint" : "baseColor", v)}
                />
                <SliderField
                  label="Тодрол"
                  value={material.brightness}
                  min={0.2}
                  max={2.5}
                  step={0.01}
                  onChange={(v) => set("brightness", v)}
                />
                <SliderField
                  label="Ханалт"
                  value={material.saturation}
                  min={0}
                  max={2}
                  step={0.01}
                  disabled={!material.useTexture}
                  onChange={(v) => set("saturation", v)}
                />
              </Section>

              <Separator />

              <Section title="Гадаргуу">
                <SliderField
                  label="Барзгар"
                  value={material.roughness}
                  min={0}
                  max={1}
                  step={0.01}
                  onChange={(v) => set("roughness", v)}
                />
                <SliderField
                  label="Металл"
                  value={material.metalness}
                  min={0}
                  max={1}
                  step={0.01}
                  onChange={(v) => set("metalness", v)}
                />
                <SliderField
                  label="Өнгөлгөө"
                  value={material.clearcoat}
                  min={0}
                  max={1}
                  step={0.01}
                  onChange={(v) => set("clearcoat", v)}
                />
                <SliderField
                  label="Гадаргуун нарийвчлал"
                  hint="viewer only"
                  value={material.normalStrength}
                  min={0}
                  max={2.5}
                  step={0.01}
                  onChange={(v) => set("normalStrength", v)}
                />
                <SliderField
                  label="Хонхорын сүүдэр"
                  hint="viewer only"
                  value={material.aoIntensity}
                  min={0}
                  max={2}
                  step={0.01}
                  onChange={(v) => set("aoIntensity", v)}
                />
                <Toggle
                  id="wireframe"
                  label="Торон хэлбэр"
                  checked={material.wireframe}
                  onChange={(v) => set("wireframe", v)}
                />
              </Section>
            </>
          )}

          {tab === "scene" && view === "mesh" && (
            <>
              <Separator />

              <Section title="Гэрэлтүүлэг">
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(ENVIRONMENTS) as EnvironmentId[]).map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onLightingChange({ ...lighting, environment: id })}
                      aria-pressed={lighting.environment === id}
                      className={cn(
                        "flex items-center gap-2 rounded-lg border border-border px-2 py-1.5 text-left text-xs transition-colors outline-none hover:bg-accent/50 focus-visible:ring-3 focus-visible:ring-ring/50",
                        lighting.environment === id && "border-primary/60 bg-primary/[0.06] text-foreground",
                      )}
                    >
                      <span
                        className="size-4 shrink-0 rounded-full ring-1 ring-border"
                        style={{ background: ENVIRONMENTS[id].swatch }}
                      />
                      {ENVIRONMENTS[id].label}
                    </button>
                  ))}
                </div>
                <SliderField
                  label="Экспозиц"
                  value={lighting.exposure}
                  min={0.3}
                  max={2.5}
                  step={0.01}
                  onChange={(v) => onLightingChange({ ...lighting, exposure: v })}
                />
                <Toggle
                  id="shadows"
                  label="Газрын сүүдэр"
                  checked={lighting.shadows}
                  onChange={(v) => onLightingChange({ ...lighting, shadows: v })}
                />
              </Section>
            </>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

function PointsSection({
  scene,
  setScene,
}: {
  scene: SceneSettings;
  setScene: <K extends keyof SceneSettings>(key: K, value: SceneSettings[K]) => void;
}) {
  return (
    <>
      <Section title="Цэгийн өнгө">
        <div className="grid grid-cols-3 gap-1.5">
          {POINT_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={scene.pointColor === c.id}
              onClick={() => setScene("pointColor", c.id)}
              className={cn(
                "flex flex-col items-center gap-1.5 rounded-xl border border-border p-2 text-[11px] transition outline-none hover:bg-accent/50 focus-visible:ring-3 focus-visible:ring-ring/50",
                scene.pointColor === c.id && "border-primary/60 bg-primary/[0.06] text-foreground",
              )}
            >
              <span
                className="h-3 w-full rounded-full ring-1 ring-border"
                style={{
                  background:
                    c.id === "original"
                      ? "linear-gradient(90deg,#1c1a17,#6b5a43,#c9a36b)"
                      : c.id === "solid"
                        ? scene.pointSolid
                        : `linear-gradient(90deg,${HEIGHT_RAMP.join(",")})`,
                }}
              />
              {c.label}
            </button>
          ))}
        </div>
        {scene.pointColor === "solid" && (
          <ColorField label="Өнгө" value={scene.pointSolid} onChange={(v) => setScene("pointSolid", v)} />
        )}
      </Section>

      <Separator />

      <Section title="Цэгийн хэлбэр">
        <SliderField
          label="Хэмжээ"
          value={scene.pointSize}
          min={0.3}
          max={3}
          step={0.05}
          onChange={(v) => setScene("pointSize", v)}
        />
        <Toggle
          id="round-points"
          label="Дугуй цэг"
          checked={scene.roundPoints}
          onChange={(v) => setScene("roundPoints", v)}
        />
      </Section>
    </>
  );
}

function BackgroundSection({
  scene,
  setScene,
  onSceneChange,
}: {
  scene: SceneSettings;
  setScene: <K extends keyof SceneSettings>(key: K, value: SceneSettings[K]) => void;
  onSceneChange: (s: SceneSettings) => void;
}) {
  return (
    <Section title="Арын дэвсгэр">
      <div className="grid grid-cols-4 gap-2">
        {(Object.keys(BACKGROUNDS) as Exclude<BackgroundId, "custom">[]).map((id) => (
          <BackdropSwatch
            key={id}
            label={BACKGROUNDS[id].label}
            css={backdropCss(BACKGROUNDS[id])}
            selected={scene.background === id}
            onClick={() => setScene("background", id)}
          />
        ))}
      </div>
      <div className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2">
        <span className="text-xs">
          Өөрийн өнгө
          <span className="tabular ml-2 text-muted-foreground uppercase">{scene.customColor}</span>
        </span>
        <span
          className={cn(
            "relative size-7 overflow-hidden rounded-full ring-1 ring-border",
            scene.background === "custom" && "ring-2 ring-primary ring-offset-2 ring-offset-popover",
          )}
          style={{
            background: backdropCss(resolveBackdrop({ ...scene, background: "custom" })),
          }}
        >
          <input
            type="color"
            value={scene.customColor}
            onChange={(e) =>
              onSceneChange({
                ...scene,
                background: "custom",
                customColor: e.target.value,
              })
            }
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            aria-label="Арын дэвсгэрийн өөрийн өнгө"
          />
        </span>
      </div>
      <Toggle id="grid-floor" label="Торон шал" checked={scene.grid} onChange={(v) => setScene("grid", v)} />
    </Section>
  );
}

function BackdropSwatch({
  label,
  css,
  selected,
  onClick,
}: {
  label: string;
  css: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className="group flex flex-col items-center gap-1.5 rounded-lg p-0.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span
        className={cn(
          "h-9 w-full rounded-xl ring-1 ring-border transition-transform group-hover:scale-105",
          selected && "ring-2 ring-primary ring-offset-2 ring-offset-popover",
        )}
        style={{ background: css }}
      />
      <span className={cn("text-[10px] text-muted-foreground", selected && "text-foreground")}>{label}</span>
    </button>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-[10px] font-medium tracking-[0.14em] text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  );
}

function SliderField({
  label,
  hint,
  value,
  min,
  max,
  step,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <div className={cn("space-y-2", disabled && "opacity-40")}>
      <div className="flex items-baseline justify-between text-xs">
        <span>
          {label}
          {hint && <span className="ml-1.5 text-[10px] text-muted-foreground">{hint}</span>}
        </span>
        <span className="tabular text-muted-foreground">{value.toFixed(2)}</span>
      </div>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onValueChange={([v]) => onChange(v)}
        aria-label={label}
      />
    </div>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 text-xs">
      {label}
      <span className="flex items-center gap-2">
        <span className="tabular text-muted-foreground uppercase">{value}</span>
        <span className="relative size-6 overflow-hidden rounded-md ring-1 ring-border" style={{ background: value }}>
          <input
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            aria-label={label}
          />
        </span>
      </span>
    </label>
  );
}

function Toggle({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <Label htmlFor={id} className="text-xs font-normal">
        {label}
      </Label>
      <Switch id={id} size="sm" checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
