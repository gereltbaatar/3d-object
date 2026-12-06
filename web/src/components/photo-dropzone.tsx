"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ImagesIcon, Trash2Icon, UploadIcon } from "lucide-react";
import { toast } from "@yusufceng1z/ding-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const ACCEPTED = /\.(jpe?g|png|bmp|heic|heif)$/i;
const MAX_THUMBS = 8;

type Props = {
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
};

export function PhotoDropzone({ files, onChange, disabled }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const thumbs = useMemo(
    () =>
      files.slice(0, MAX_THUMBS).map((f) => ({
        key: `${f.name}-${f.size}`,
        url: URL.createObjectURL(f),
        ext: f.name.split(".").pop()?.toUpperCase() ?? "",
      })),
    [files]
  );
  useEffect(() => () => thumbs.forEach((t) => URL.revokeObjectURL(t.url)), [thumbs]);

  const totalMb = files.reduce((sum, f) => sum + f.size, 0) / 1024 / 1024;

  function accept(list: FileList | null) {
    if (!list || disabled) return;
    const all = Array.from(list);
    const picked = all.filter((f) => ACCEPTED.test(f.name));
    if (picked.length < all.length) {
      toast.warning(`${all.length - picked.length} файлыг алгаслаа. JPG, PNG эсвэл HEIC зураг ашиглана уу.`);
    }
    if (picked.length) onChange(picked);
  }

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          accept(e.dataTransfer.files);
        }}
        className={cn(
          "rounded-[28px] bg-secondary p-2.5 transition-[background,box-shadow]",
          dragging && "bg-brand/10 ring-2 ring-brand"
        )}
      >
        {files.length === 0 ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            className="flex w-full flex-col items-center justify-center gap-3 rounded-[22px] px-6 py-9 text-center outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className="flex size-14 items-center justify-center rounded-full bg-background text-foreground shadow-sm">
              <ImagesIcon className="size-6" />
            </span>
            <span className="space-y-1">
              <span className="block text-[15px] font-semibold">Зургуудаа энд чирж оруулна уу</span>
              <span className="block text-sm text-muted-foreground">Объектыг бүтэн тойруулж 20–40 зураг</span>
              <span className="block text-xs text-muted-foreground/80">JPG, PNG эсвэл iPhone-ий HEIC зураг</span>
            </span>
          </button>
        ) : (
          <>
            <ul className="grid grid-cols-4 gap-2" aria-label="Сонгосон зургууд">
              {thumbs.map((t, i) => (
                <li
                  key={t.key}
                  className="animate-rise relative aspect-3/4 overflow-hidden rounded-2xl bg-background"
                  style={{ animationDelay: `${i * 30}ms` }}
                >
                  {/* Chrome can't preview HEIC, so this label shows instead. */}
                  <span className="tabular absolute inset-0 flex items-center justify-center text-[11px] font-medium text-muted-foreground">
                    {t.ext}
                  </span>
                  {/* eslint-disable-next-line @next/next/no-img-element -- local blob previews */}
                  <img
                    src={t.url}
                    alt=""
                    className="relative size-full object-cover"
                    onError={(e) => {
                      e.currentTarget.hidden = true;
                    }}
                  />
                </li>
              ))}
            </ul>
            <p className="tabular px-2 pt-2.5 pb-0.5 text-xs text-muted-foreground">
              {files.length} зураг · {totalMb.toFixed(1)} MB
              {files.length > MAX_THUMBS && ` · ${MAX_THUMBS}-ийг харуулж байна`}
            </p>
          </>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <Button
          size="lg"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className="h-14 gap-2.5 rounded-full px-4 text-[15px] font-semibold shadow-lg shadow-black/10 duration-150 active:scale-[0.95]"
        >
          <UploadIcon className="size-5" />
          {files.length ? "Дахин сонгох" : "Зураг сонгох"}
        </Button>
        <Button
          variant="secondary"
          size="lg"
          disabled={disabled || files.length === 0}
          onClick={() => onChange([])}
          className="h-14 gap-2 rounded-full px-4 text-[15px] font-semibold duration-150 active:scale-[0.95]"
        >
          <Trash2Icon className="size-[18px]" />
          Арилгах
        </Button>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.bmp,.heic,.heif,image/heic,image/heif"
        multiple
        hidden
        onChange={(e) => {
          accept(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}
