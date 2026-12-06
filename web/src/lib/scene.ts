export type BackgroundId =
  | "studio"
  | "white"
  | "sand"
  | "sky"
  | "lilac"
  | "graphite"
  | "midnight"
  | "black"
  | "custom";

export type PointColorMode = "original" | "solid" | "height";

export type SceneSettings = {
  background: BackgroundId;
  customColor: string;
  grid: boolean;
  pointSize: number;
  pointColor: PointColorMode;
  pointSolid: string;
  roundPoints: boolean;
};

export const DEFAULT_SCENE: SceneSettings = {
  background: "studio",
  customColor: "#7c6cf0",
  grid: false,
  pointSize: 1,
  pointColor: "original",
  pointSolid: "#22d3ee",
  roundPoints: true,
};

export type Backdrop = { label: string; inner: string; outer: string; dark: boolean };

export const BACKGROUNDS: Record<Exclude<BackgroundId, "custom">, Backdrop> = {
  studio: { label: "Студи", inner: "#ffffff", outer: "#e2e5ee", dark: false },
  white: { label: "Цагаан", inner: "#ffffff", outer: "#ffffff", dark: false },
  sand: { label: "Элсэн", inner: "#fdfaf4", outer: "#e8ddcc", dark: false },
  sky: { label: "Тэнгэр", inner: "#f4fcff", outer: "#c9e4f2", dark: false },
  lilac: { label: "Нил ягаан", inner: "#7563ea", outer: "#2a1d78", dark: true },
  graphite: { label: "Графит", inner: "#41444d", outer: "#16171b", dark: true },
  midnight: { label: "Шөнө", inner: "#22305a", outer: "#060914", dark: true },
  black: { label: "Хар", inner: "#161616", outer: "#000000", dark: true },
};

// Colors for the "height" point mode, bottom to top.
export const HEIGHT_RAMP = ["#22d3ee", "#8b5cf6", "#f97316"];

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]: [number, number, number]) {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

function mix(a: string, b: string, t: number) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return rgbToHex([0, 1, 2].map((i) => ca[i] + (cb[i] - ca[i]) * t) as [number, number, number]);
}

function isDark(hex: string) {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 115;
}

export function resolveBackdrop(scene: SceneSettings): Backdrop {
  if (scene.background !== "custom") return BACKGROUNDS[scene.background];
  const dark = isDark(scene.customColor);
  return {
    label: "Өөрийн",
    inner: mix(scene.customColor, "#ffffff", dark ? 0.18 : 0.6),
    outer: scene.customColor,
    dark,
  };
}

export function backdropCss(b: Backdrop) {
  return `radial-gradient(110% 80% at 50% 10%, ${b.inner}, ${b.outer})`;
}
