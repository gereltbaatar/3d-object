export type MaterialSettings = {
  preset: string;
  useTexture: boolean;
  baseColor: string;
  tint: string;
  brightness: number;
  saturation: number;
  roughness: number;
  metalness: number;
  clearcoat: number;
  normalStrength: number;
  aoIntensity: number;
  wireframe: boolean;
};

export type EnvironmentId = "studio" | "golden" | "overcast" | "gallery";

export type LightingSettings = {
  environment: EnvironmentId;
  exposure: number;
  shadows: boolean;
};

export const DEFAULT_MATERIAL: MaterialSettings = {
  preset: "original",
  useTexture: true,
  baseColor: "#d8d2c8",
  tint: "#ffffff",
  brightness: 1,
  saturation: 1,
  roughness: 0.9,
  metalness: 0,
  clearcoat: 0,
  normalStrength: 1,
  aoIntensity: 1,
  wireframe: false,
};

export const DEFAULT_LIGHTING: LightingSettings = {
  environment: "studio",
  exposure: 1,
  shadows: true,
};

type Preset = {
  id: string;
  label: string;
  swatch: string;
  values: Partial<MaterialSettings>;
};

const ORIGINAL_LOOK = { useTexture: true, tint: "#ffffff", brightness: 1, saturation: 1 };

export const MATERIAL_PRESETS: Preset[] = [
  {
    id: "original",
    label: "Эх",
    swatch: "radial-gradient(circle at 35% 30%, #8a7a62, #2a241c 70%)",
    values: { ...ORIGINAL_LOOK, roughness: 0.9, metalness: 0, clearcoat: 0 },
  },
  {
    id: "vivid",
    label: "Тод",
    swatch: "radial-gradient(circle at 35% 30%, #c49a5c, #2b1d0e 70%)",
    values: { ...ORIGINAL_LOOK, brightness: 1.15, saturation: 1.35, roughness: 0.7, metalness: 0, clearcoat: 0.1 },
  },
  {
    id: "lacquer",
    label: "Лак",
    swatch: "radial-gradient(circle at 32% 28%, #fff 0 6%, #7d6c55 14%, #1d1812 72%)",
    values: { ...ORIGINAL_LOOK, roughness: 0.45, metalness: 0, clearcoat: 0.8 },
  },
  {
    id: "satin",
    label: "Сатин",
    swatch: "radial-gradient(circle at 35% 30%, #b8a68a, #3a3226 60%, #1a1610)",
    values: { ...ORIGINAL_LOOK, saturation: 1.1, roughness: 0.6, metalness: 0, clearcoat: 0.25 },
  },
  {
    id: "bronze",
    label: "Хүрэл",
    swatch: "radial-gradient(circle at 32% 28%, #ffe2b0 0 5%, #c08a4a 20%, #4a2e12 75%)",
    values: { useTexture: false, baseColor: "#c08a4a", brightness: 1, saturation: 1, roughness: 0.32, metalness: 1, clearcoat: 0.1 },
  },
  {
    id: "ceramic",
    label: "Керамик",
    swatch: "radial-gradient(circle at 32% 28%, #fff 0 7%, #eeeae3 22%, #a9a49b 80%)",
    values: { useTexture: false, baseColor: "#f2efe9", brightness: 1, saturation: 1, roughness: 0.25, metalness: 0, clearcoat: 0.6 },
  },
  {
    id: "clay",
    label: "Шавар",
    swatch: "radial-gradient(circle at 35% 30%, #e6e0d6, #9c958a 75%)",
    values: { useTexture: false, baseColor: "#d8d2c8", brightness: 1, saturation: 1, roughness: 0.95, metalness: 0, clearcoat: 0 },
  },
];

export function applyPreset(current: MaterialSettings, presetId: string): MaterialSettings {
  const preset = MATERIAL_PRESETS.find((p) => p.id === presetId);
  return preset ? { ...current, ...preset.values, preset: presetId } : current;
}

type LightformerSpec = {
  color: string;
  intensity: number;
  position: [number, number, number];
  scale: [number, number];
  form?: "rect" | "circle" | "ring";
};

export const ENVIRONMENTS: Record<
  EnvironmentId,
  { label: string; swatch: string; key: { color: string; intensity: number }; formers: LightformerSpec[] }
> = {
  studio: {
    label: "Студи",
    swatch: "linear-gradient(135deg, #f4f1ea, #8d8a84)",
    key: { color: "#ffffff", intensity: 1.2 },
    formers: [
      { color: "#ffffff", intensity: 2.2, position: [0, 5, 2], scale: [8, 3] },
      { color: "#ffffff", intensity: 1.2, position: [-5, 1, 1], scale: [2, 6] },
      { color: "#ffffff", intensity: 1.2, position: [5, 1, 1], scale: [2, 6] },
      { color: "#ffffff", intensity: 0.5, position: [0, 1, -5], scale: [6, 3] },
    ],
  },
  golden: {
    label: "Үдшийн нар",
    swatch: "linear-gradient(135deg, #ffcf8a, #b4552a 60%, #2c3550)",
    key: { color: "#ffc58a", intensity: 1.6 },
    formers: [
      { color: "#ffb36b", intensity: 3, position: [-5, 2, 2], scale: [3, 5] },
      { color: "#ffd9a8", intensity: 1.2, position: [0, 5, 0], scale: [6, 6] },
      { color: "#5a6fa8", intensity: 0.8, position: [5, 1, -2], scale: [3, 5] },
    ],
  },
  overcast: {
    label: "Бүрхэг",
    swatch: "linear-gradient(135deg, #e3ebf3, #8a99aa)",
    key: { color: "#e8f0ff", intensity: 0.7 },
    formers: [
      { color: "#eaf1ff", intensity: 1.8, position: [0, 6, 0], scale: [12, 12] },
      { color: "#cfdbea", intensity: 0.8, position: [0, 1, 6], scale: [10, 4] },
      { color: "#cfdbea", intensity: 0.8, position: [0, 1, -6], scale: [10, 4] },
    ],
  },
  gallery: {
    label: "Галерей",
    swatch: "radial-gradient(circle at 50% 20%, #fff7e6, #2a2620 55%, #0d0c0a)",
    key: { color: "#fff1dc", intensity: 2 },
    formers: [
      { color: "#fff4e0", intensity: 4, position: [1, 6, 2], scale: [1.6, 1.6], form: "circle" },
      { color: "#ffffff", intensity: 0.25, position: [-5, 1, 0], scale: [3, 6] },
    ],
  },
};

const AR_KEYS = ["useTexture", "baseColor", "tint", "brightness", "saturation", "roughness", "metalness", "clearcoat"] as const;

export function arMaterial(m: MaterialSettings) {
  return Object.fromEntries(AR_KEYS.map((k) => [k, m[k]]));
}

export function sameArMaterial(a: MaterialSettings, b: Record<string, unknown> | null | undefined) {
  if (!b) return AR_KEYS.every((k) => a[k] === DEFAULT_MATERIAL[k]);
  return AR_KEYS.every((k) => a[k] === b[k]);
}
