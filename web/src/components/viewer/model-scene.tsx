"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import {
  Bounds,
  Center,
  ContactShadows,
  Environment,
  Grid,
  Lightformer,
  OrbitControls,
  useProgress,
} from "@react-three/drei";
import * as THREE from "three";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { PLYLoader } from "three/addons/loaders/PLYLoader.js";
import type { MeshJob, Point } from "@/lib/api";
import { ENVIRONMENTS, type LightingSettings, type MaterialSettings } from "@/lib/material";
import { HEIGHT_RAMP, type SceneSettings } from "@/lib/scene";

export type SceneSource =
  | { type: "points"; id: string; points: Point[] }
  | { type: "ply"; id: string; url: string; dense: boolean }
  | { type: "mesh"; id: string; objUrl: string; textures: NonNullable<MeshJob["textures"]> };

type Props = {
  source: SceneSource;
  autoRotate: boolean;
  fitKey: number;
  material: MaterialSettings;
  lighting: LightingSettings;
  scene: SceneSettings;
  dark: boolean;
  captureRef: React.RefObject<(() => string) | null>;
};

export default function ModelScene({ source, autoRotate, fitKey, material, lighting, scene, dark, captureRef }: Props) {
  const env = ENVIRONMENTS[lighting.environment];
  return (
    <>
      <Canvas
        camera={{ position: [2.4, 1.4, 3.2], fov: 38, near: 0.001, far: 1000 }}
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: true }}
      >
        <Exposure value={lighting.exposure} />
        <CaptureBridge captureRef={captureRef} />
        <Environment key={lighting.environment} resolution={256} frames={1}>
          {env.formers.map((f, i) => (
            <Lightformer
              key={i}
              form={f.form ?? "rect"}
              color={f.color}
              intensity={f.intensity}
              position={f.position}
              scale={f.scale}
              target={[0, 0, 0]}
            />
          ))}
        </Environment>
        <HeadLight intensity={env.key.intensity} color={env.key.color} />
        <hemisphereLight args={["#ffffff", "#9a9aa4", 0.6]} />
        <Suspense fallback={null}>
          <SourceContent
            key={`${source.id}-${fitKey}`}
            source={source}
            material={material}
            shadows={lighting.shadows}
            scene={scene}
            dark={dark}
          />
        </Suspense>
        <OrbitControls makeDefault enableDamping autoRotate={autoRotate} autoRotateSpeed={0.8} />
      </Canvas>
      <LoadingOverlay />
    </>
  );
}

// Follows the camera so the side being viewed is never left unlit.
function HeadLight({ intensity, color }: { intensity: number; color: string }) {
  const light = useRef<THREE.DirectionalLight>(null);
  const up = useMemo(() => new THREE.Vector3(), []);
  const right = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    if (!light.current) return;
    const distance = camera.position.length();
    up.set(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar(distance * 0.5);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(distance * 0.3);
    light.current.position.copy(camera.position).add(up).add(right);
  });
  return <directionalLight ref={light} intensity={intensity} color={color} />;
}

function Exposure({ value }: { value: number }) {
  useFrame(({ gl }) => {
    gl.toneMappingExposure = value;
  });
  return null;
}

// Renders one frame on demand and reads it back, so no preserveDrawingBuffer is needed.
function CaptureBridge({ captureRef }: { captureRef: React.RefObject<(() => string) | null> }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    captureRef.current = () => {
      gl.render(scene, camera);
      return gl.domElement.toDataURL("image/png");
    };
    return () => {
      captureRef.current = null;
    };
  }, [captureRef, gl, scene, camera]);
  return null;
}

function Floor({ size, dark }: { size: THREE.Vector3; dark: boolean }) {
  const m = Math.max(size.x, size.y, size.z);
  return (
    <Grid
      position={[0, -size.y / 2 - m * 0.002, 0]}
      args={[m * 4, m * 4]}
      cellSize={m / 12}
      cellThickness={0.6}
      sectionSize={m / 3}
      sectionThickness={1.1}
      cellColor={dark ? "#3b4150" : "#c7ccd6"}
      sectionColor={dark ? "#5d6577" : "#98a1b2"}
      fadeDistance={m * 7}
      fadeStrength={1.5}
      infiniteGrid
    />
  );
}

function Fit({ children }: { children: React.ReactNode }) {
  return (
    <Bounds fit clip observe margin={1.2}>
      {children}
    </Bounds>
  );
}

function LoadingOverlay() {
  const { active, progress } = useProgress();
  if (!active) return null;
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <span className="tabular rounded-full bg-background/70 px-3 py-1 text-xs text-muted-foreground backdrop-blur">
        Loading model… {Math.round(progress)}%
      </span>
    </div>
  );
}

function SourceContent({
  source,
  material,
  shadows,
  scene,
  dark,
}: {
  source: SceneSource;
  material: MaterialSettings;
  shadows: boolean;
  scene: SceneSettings;
  dark: boolean;
}) {
  if (source.type === "points") return <SparsePoints points={source.points} scene={scene} dark={dark} />;
  if (source.type === "ply") return <PlyPoints url={source.url} dense={source.dense} scene={scene} dark={dark} />;
  return (
    <MeshModel
      objUrl={source.objUrl}
      textures={source.textures}
      settings={material}
      shadows={shadows}
      grid={scene.grid}
      dark={dark}
    />
  );
}

// Photo colors are sRGB; three.js expects linear vertex colors.
function toLinear(colors: ArrayLike<number>, scale: number) {
  const out = new Float32Array(colors.length);
  const c = new THREE.Color();
  for (let i = 0; i < colors.length; i += 3) {
    c.setRGB(colors[i] / scale, colors[i + 1] / scale, colors[i + 2] / scale, THREE.SRGBColorSpace);
    out[i] = c.r;
    out[i + 1] = c.g;
    out[i + 2] = c.b;
  }
  return out;
}

// three's PLYLoader already returns linear colors as normalized integers.
function linearColors(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  const arr = attr.array;
  if (attr.normalized && !(arr instanceof Float32Array)) {
    const max = arr instanceof Uint8Array ? 255 : 65535;
    return Float32Array.from(arr as ArrayLike<number>, (v) => v / max);
  }
  return toLinear(arr as ArrayLike<number>, 1);
}

function recolor(positions: Float32Array, base: Float32Array, mode: SceneSettings["pointColor"], solid: string) {
  if (mode === "original") return base;
  const out = new Float32Array(base.length);
  if (mode === "solid") {
    const c = new THREE.Color(solid);
    for (let i = 0; i < out.length; i += 3) out.set([c.r, c.g, c.b], i);
    return out;
  }
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 1; i < positions.length; i += 3) {
    minY = Math.min(minY, positions[i]);
    maxY = Math.max(maxY, positions[i]);
  }
  const ramp = HEIGHT_RAMP.map((hex) => new THREE.Color(hex));
  const c = new THREE.Color();
  for (let i = 0; i < out.length; i += 3) {
    const t = (positions[i + 1] - minY) / (maxY - minY || 1);
    const seg = Math.min(Math.floor(t * (ramp.length - 1)), ramp.length - 2);
    c.copy(ramp[seg]).lerp(ramp[seg + 1], t * (ramp.length - 1) - seg);
    out.set([c.r, c.g, c.b], i);
  }
  return out;
}

// A disc covers ~78% of its square, so round points are drawn a bit larger.
const ROUND_COVERAGE = 1.35;

function makeDotTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(32, 32, 30, 0, Math.PI * 2);
  ctx.fill();
  return new THREE.CanvasTexture(canvas);
}

function SparsePoints({ points, scene, dark }: { points: Point[]; scene: SceneSettings; dark: boolean }) {
  const { positions, colors } = useMemo(() => {
    const pos = new Float32Array(points.length * 3);
    const col = new Float32Array(points.length * 3);
    points.forEach(([x, y, z, r, g, b], i) => {
      pos.set([x, y, z], i * 3);
      col.set([r, g, b], i * 3);
    });
    return { positions: pos, colors: toLinear(col, 255) };
  }, [points]);
  return <PointCloud positions={positions} colors={colors} perRadius={0.022} scene={scene} dark={dark} />;
}

function PlyPoints({ url, dense, scene, dark }: { url: string; dense: boolean; scene: SceneSettings; dark: boolean }) {
  const loaded = useLoader(PLYLoader, url);
  const { positions, colors } = useMemo(() => {
    const pos = Float32Array.from(loaded.getAttribute("position").array as ArrayLike<number>);
    const color = loaded.getAttribute("color");
    return { positions: pos, colors: color ? linearColors(color) : new Float32Array(pos.length).fill(0.8) };
  }, [loaded]);
  return (
    <PointCloud positions={positions} colors={colors} perRadius={dense ? 0.0065 : 0.022} scene={scene} dark={dark} />
  );
}

function PointCloud({
  positions,
  colors,
  perRadius,
  scene,
  dark,
}: {
  positions: Float32Array;
  colors: Float32Array;
  perRadius: number;
  scene: SceneSettings;
  dark: boolean;
}) {
  const { geometry, radius, size } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(recolor(positions, colors, scene.pointColor, scene.pointSolid), 3));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return {
      geometry: geo,
      radius: geo.boundingSphere?.radius ?? 1,
      size: geo.boundingBox!.getSize(new THREE.Vector3()),
    };
  }, [positions, colors, scene.pointColor, scene.pointSolid]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const dot = useMemo(() => makeDotTexture(), []);
  useEffect(() => () => dot.dispose(), [dot]);

  return (
    <>
      <Fit>
        <Center>
          <points geometry={geometry}>
            <pointsMaterial
              key={scene.roundPoints ? "round" : "square"}
              size={radius * perRadius * scene.pointSize * (scene.roundPoints ? ROUND_COVERAGE : 1)}
              vertexColors
              sizeAttenuation
              map={scene.roundPoints ? dot : null}
              alphaTest={scene.roundPoints ? 0.5 : 0}
            />
          </points>
        </Center>
      </Fit>
      {scene.grid && <Floor size={size} dark={dark} />}
    </>
  );
}

const SATURATION_CHUNK = `#include <map_fragment>
{
  float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  diffuseColor.rgb = mix(vec3(lum), diffuseColor.rgb, uSaturation);
}`;

// The uniform reads material.userData on every frame, so the saturation slider never recompiles the shader.
function injectSaturation(this: THREE.Material, shader: THREE.WebGLProgramParametersWithUniforms) {
  const material = () => this;
  shader.uniforms.uSaturation = {
    get value() {
      return material().userData.saturation ?? 1;
    },
  };
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform float uSaturation;")
    .replace("#include <map_fragment>", SATURATION_CHUNK);
}

function MeshModel({
  objUrl,
  textures,
  settings,
  shadows,
  grid,
  dark,
}: {
  objUrl: string;
  textures: NonNullable<MeshJob["textures"]>;
  settings: MaterialSettings;
  shadows: boolean;
  grid: boolean;
  dark: boolean;
}) {
  const object = useLoader(OBJLoader, objUrl);
  const urls = [textures.color, textures.normal, textures.ao].filter((u): u is string => !!u);
  const loaded = useLoader(THREE.TextureLoader, urls);
  const pick = (url?: string) => (url ? loaded[urls.indexOf(url)] : undefined);
  const colorMap = pick(textures.color);
  const normalMap = pick(textures.normal);
  const aoMap = pick(textures.ao);

  const { geometries, center, size } = useMemo(() => {
    const found: THREE.BufferGeometry[] = [];
    object.traverse((child) => {
      if (child instanceof THREE.Mesh) found.push(child.geometry);
    });
    const box = new THREE.Box3().setFromObject(object);
    return {
      geometries: found,
      center: box.getCenter(new THREE.Vector3()).negate(),
      size: box.getSize(new THREE.Vector3()),
    };
  }, [object]);

  const textured = settings.useTexture && !!colorMap;
  const color = useMemo(
    () => new THREE.Color(textured ? settings.tint : settings.baseColor).multiplyScalar(settings.brightness),
    [textured, settings.tint, settings.baseColor, settings.brightness]
  );

  return (
    <>
      <Fit>
        <group position={center}>
          {geometries.map((geometry, i) => (
            <mesh key={i} geometry={geometry}>
              <meshPhysicalMaterial
                key={textured ? "textured" : "flat"}
                map={textured ? colorMap : null}
                color={color}
                roughness={settings.roughness}
                metalness={settings.metalness}
                clearcoat={settings.clearcoat}
                clearcoatRoughness={0.08}
                normalMap={normalMap ?? null}
                normalScale={[settings.normalStrength, settings.normalStrength]}
                aoMap={aoMap ?? null}
                aoMapIntensity={settings.aoIntensity}
                wireframe={settings.wireframe}
                side={THREE.DoubleSide}
                userData={{ saturation: textured ? settings.saturation : 1 }}
                onBeforeCompile={injectSaturation}
              />
            </mesh>
          ))}
        </group>
      </Fit>
      {shadows && (
        <ContactShadows
          position={[0, -size.y / 2 - size.y * 0.002, 0]}
          scale={Math.max(size.x, size.z) * 2.4}
          far={size.y * 0.8}
          blur={2.5}
          opacity={0.6}
          resolution={512}
          frames={1}
        />
      )}
      {grid && <Floor size={size} dark={dark} />}
    </>
  );
}
