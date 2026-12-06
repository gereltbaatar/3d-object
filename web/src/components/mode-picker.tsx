"use client";

import { ChevronRightIcon } from "lucide-react";
import type { Mode } from "@/lib/api";
import { cn } from "@/lib/utils";

type Props = {
  value: Mode;
  onChange: (mode: Mode) => void;
  meshAvailable: boolean;
  meshReason?: string;
  disabled?: boolean;
};

const OPTIONS = [
  {
    value: "mesh" as const,
    title: "3D загвар скан",
    detail: "Apple Object Capture-аар бүтэн, өнгө бүтэцтэй загвар. AR-д бэлэн.",
    meta: "~3 мин",
    badge: "AR",
    art: <MeshArt />,
  },
  {
    value: "ai" as const,
    title: "AI загвар",
    detail: "Ганц зурагнаас TRELLIS.2 цэвэрхэн, битүү загвар зохиож гаргана. Зураг Hugging Face руу илгээгдэнэ.",
    meta: "~2–3 мин · 1 зураг",
    badge: "AI",
    art: <SparkArt />,
  },
  {
    value: "points" as const,
    title: "Цэгэн үүл скан",
    detail: "Хурдан, өнгөт цэгүүд. Ямар ч компьютер дээр ажиллана.",
    meta: "~1 мин",
    badge: null,
    art: <DotsArt />,
  },
];

export function ModePicker({ value, onChange, meshAvailable, meshReason, disabled }: Props) {
  return (
    <fieldset className="space-y-2.5" disabled={disabled}>
      <legend className="sr-only">Скан төрөл</legend>
      {OPTIONS.map((opt) => {
        const unavailable = opt.value === "mesh" && !meshAvailable;
        const selected = value === opt.value;
        return (
          <label
            key={opt.value}
            className={cn(
              "group relative block cursor-pointer overflow-hidden rounded-[28px] p-5 pr-28 transition-all duration-300",
              "has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/60",
              selected
                ? "bg-[linear-gradient(115deg,#06080b_30%,#1d2d36_70%,#4f6f7d)] text-white shadow-xl shadow-slate-900/20"
                : "bg-secondary text-foreground hover:bg-accent",
              unavailable && "cursor-not-allowed opacity-50"
            )}
          >
            <input
              type="radio"
              name="scan-mode"
              value={opt.value}
              checked={selected}
              disabled={unavailable}
              onChange={() => onChange(opt.value)}
              className="sr-only"
            />
            {opt.badge && (
              <span className="absolute top-0 right-0 rounded-bl-2xl rounded-tr-[28px] bg-gradient-to-r from-cyan-300 to-sky-400 px-3.5 py-1 text-xs font-bold tracking-wide text-sky-950">
                {opt.badge}
              </span>
            )}
            <span className="flex items-center gap-1.5 text-lg font-semibold tracking-tight">
              {opt.title}
              <ChevronRightIcon className="size-4.5 opacity-70 transition-transform group-hover:translate-x-0.5" />
            </span>
            <span className={cn("mt-1 block text-sm leading-relaxed", selected ? "text-white/75" : "text-muted-foreground")}>
              {unavailable ? meshReason || "Apple silicon-той Mac хэрэгтэй." : opt.detail}
            </span>
            <span className={cn("tabular mt-2 block text-xs", selected ? "text-cyan-200" : "text-muted-foreground")}>
              {opt.meta}
            </span>
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute top-1/2 -right-3 size-28 -translate-y-1/2 transition-colors",
                selected ? "text-white/35" : "text-foreground/15"
              )}
            >
              {opt.art}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

function MeshArt() {
  return (
    <svg viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="3" className="size-full">
      <ellipse cx="50" cy="50" rx="38" ry="38" />
      <ellipse cx="50" cy="50" rx="38" ry="14" transform="rotate(-35 50 50)" />
      <ellipse cx="50" cy="50" rx="38" ry="14" transform="rotate(35 50 50)" />
      <ellipse cx="50" cy="50" rx="14" ry="38" />
    </svg>
  );
}

function SparkArt() {
  return (
    <svg viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" className="size-full">
      <path d="M50 12c3 20 10 27 30 30-20 3-27 10-30 30-3-20-10-27-30-30 20-3 27-10 30-30z" />
      <path d="M78 64c1.5 9 4.5 12 13 13-8.5 1.5-11.5 4.5-13 13-1.5-8.5-4.5-11.5-13-13 8.5-1 11.5-4 13-13z" />
    </svg>
  );
}

function DotsArt() {
  const dots = [];
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const d = Math.hypot(r - 2, c - 2);
      if (d > 2.6) continue;
      dots.push(<circle key={`${r}-${c}`} cx={14 + c * 18} cy={14 + r * 18} r={d < 1 ? 6 : d < 2 ? 4.5 : 3.2} />);
    }
  }
  return (
    <svg viewBox="0 0 100 100" fill="currentColor" className="size-full">
      {dots}
    </svg>
  );
}
