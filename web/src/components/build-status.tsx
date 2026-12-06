"use client";

import { CircleAlertIcon, CircleCheckIcon } from "lucide-react";
import type { Phase } from "@/hooks/use-reconstruction";

type Props = {
  phase: Phase;
  error: string | null;
  summary?: string;
};

export function BuildStatus({ phase, error, summary }: Props) {
  if (phase === "error") {
    return (
      <div role="alert" className="animate-rise flex gap-2.5 rounded-2xl bg-destructive/10 p-4 text-sm">
        <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-destructive" />
        <p className="leading-relaxed text-destructive">{error}</p>
      </div>
    );
  }

  if (phase === "done") {
    return (
      <div className="animate-rise flex items-center gap-2.5 rounded-2xl bg-secondary p-4 text-sm">
        <CircleCheckIcon className="size-4 shrink-0 text-primary" />
        <p className="text-muted-foreground">{summary}</p>
      </div>
    );
  }

  return null;
}
