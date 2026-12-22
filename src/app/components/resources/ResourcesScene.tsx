"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { orderedResourceRepos } from "@/data/resources/resources.data";
import { xAccentColors } from "@/data/resources/palettes.data";
import styles from "./ResourcesScene.module.css";

type ResourcesSceneProps = {
  activeIndex: number;
};

type NodeRuntime = {
  group: THREE.Group;
  gem: THREE.Mesh;
  gemMaterial: THREE.ShaderMaterial;
  glow: THREE.Sprite;
  reticle: THREE.Sprite;
  reticleMaterial: THREE.SpriteMaterial;
  label: THREE.Sprite;
  labelMaterial: THREE.SpriteMaterial;
  cloud: THREE.Points;
  cloudMaterial: THREE.ShaderMaterial;
  baseScale: number;
  phase: number;
  active: number;
};

type TerminalState = {
  script: string[];
  lines: string[];
  lineIndex: number;
  charIndex: number;
  mode: "typing" | "hold" | "erasing";
  hold: number;
  eraseText: string;
  title: string;
  accentIndex: number;
};

type TerminalPane = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  material: THREE.MeshBasicMaterial;
  mesh: THREE.Mesh;
  state: TerminalState;
  baseX: number;
  baseY: number;
  baseZ: number;
  baseRotX: number;
  baseRotY: number;
  baseRotZ: number;
  phase: number;
};

const FOV = 36;
const RING_RADIUS = 4.25;
const TARGET_ANGLE = Math.PI / 2 - 0.05;
const PRIMARY_HEX = { light: "#4328a8", dark: "#fbbf24" };
const FOREGROUND_HEX = { light: "#171717", dark: "#ededed" };
const TECH_HEX = {
  cyan: { light: "#2f6f79", dark: "#9fd9df" },
  amber: { light: "#8a6a32", dark: "#e6cc94" },
  rose: { light: "#8a5162", dark: "#d6a9b8" },
};
const GLYPH_CHARS = "01{}[]<>/\\;:_=+-*#Xx$>_?";

const TERMINAL_SCRIPTS = [
  {
    title: "tty/00 :: xscriptor.dev",
    accent: "cyan",
    script: [
      "XSCRIPTOR/DEV :: atlas.log",
      "  13 organizations",
      "  101 repositories",
      "  06 domains",
      "  locale  es en de it fr",
      "  build   static / export",
      "  theme   adaptive",
      "  >> select node to inspect",
      "  >> terminal session ready",
    ],
  },
  {
    title: "tty/01 :: kavrion",
    accent: "amber",
    script: [
      "$ xpm sync --profile kavrion",
      "  resolving kernel-provider ...",
      "  [ok] kernel-core 0.1.0-kavrion",
      "  [ok] kernel-fs / ext4-ro",
      "  [ok] kernel-gfx / drm-kms",
      "  [ok] kernel-net / netlink",
      "$ x kernel list",
      "  kavrion-0.1.0  default",
      "  boot: UEFI / systemd-boot",
    ],
  },
  {
    title: "tty/02 :: rscluster",
    accent: "rose",
    script: [
      "$ rscluster inspect --all",
      "  sinf      :: cpu mem disk gpu",
      "  dirrs     :: tree / unicode",
      "  reviewers :: docs ok",
      "  netsrs    :: routes sockets",
      "  oclunex   :: privacy layer",
      "  edition 2021 / std only",
      "  [ok] workspace clean",
    ],
  },
  {
    title: "tty/03 :: xfetch",
    accent: "cyan",
    script: [
      "$ xfetch --layer net summary",
      "  interfaces  wlan0  10.0.0.24/24",
      "  routes      default via 10.0.0.1",
      "  sockets     14 listening",
      "  dns         resolver active",
      "  traffic     ext0  1.2 MiB/s",
      "  layer: net  online",
      "  catalog sync: 6 layers",
    ],
  },
  {
    title: "tty/04 :: layers",
    accent: "amber",
    script: [
      "$ xfetch layer status",
      "  catalog   indexed",
      "  dev       workflow toolkit",
      "  docs      protocol / guide",
      "  git       history + hygiene",
      "  net       local diagnostics",
      "  security  signing / verify",
      "  [ok] 6 layers available",
    ],
  },
];

function hexToVec3(hex: string) {
  const value = hex.replace("#", "");
  const full =
    value.length === 3
      ? value
          .split("")
          .map((char) => char + char)
          .join("")
      : value;
  const int = parseInt(full, 16);
  return new THREE.Vector3(
    ((int >> 16) & 255) / 255,
    ((int >> 8) & 255) / 255,
    (int & 255) / 255
  );
}

function createGlowTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const gradient = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2
  );
  gradient.addColorStop(0, "rgba(255,255,255,0.92)");
  gradient.addColorStop(0.2, "rgba(255,255,255,0.58)");
  gradient.addColorStop(0.5, "rgba(255,255,255,0.16)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createReticleTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const c = size / 2;
  const r = size * 0.4;
  ctx.strokeStyle = "#ffffff";
  ctx.lineCap = "butt";

  for (let i = 0; i < 4; i += 1) {
    const start = i * (Math.PI / 2) + 0.24;
    const end = start + Math.PI / 2 - 0.48;
    ctx.lineWidth = i === 0 ? 6 : 3;
    ctx.beginPath();
    ctx.arc(c, c, r, start, end);
    ctx.stroke();
  }

  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    const r1 = r + 8;
    const r2 = r + (i % 3 === 0 ? 20 : 13);
    ctx.globalAlpha = i % 3 === 0 ? 0.9 : 0.4;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
    ctx.lineTo(c + Math.cos(a) * r2, c + Math.sin(a) * r2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function createLabelTexture(text: string) {
  const width = 256;
  const height = 128;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, width, height);
  ctx.font =
    "600 68px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(text, width / 2, height / 2 + 4);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function createGlyphAtlas() {
  const cols = 8;
  const rows = 4;
  const cell = 64;
  const canvas = document.createElement("canvas");
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#ffffff";
  ctx.font =
    "600 44px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i < cols * rows; i += 1) {
    const ch = GLYPH_CHARS[i % GLYPH_CHARS.length];
    const x = (i % cols) * cell + cell / 2;
    const y = Math.floor(i / cols) * cell + cell / 2 + 2;
    ctx.fillText(ch, x, y);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return { texture, cols, rows };
}

function terminalAccent(isDark: boolean, index: number) {
  const key =
    index % 3 === 0
      ? TECH_HEX.cyan
      : index % 3 === 1
        ? TECH_HEX.amber
        : TECH_HEX.rose;
  return isDark ? key.dark : key.light;
}

function drawTerminal(pane: TerminalPane, isDark: boolean, time: number) {
  const { canvas, ctx, state } = pane;
  const w = canvas.width;
  const h = canvas.height;
  const bg = isDark ? "rgba(8, 10, 13, 0.52)" : "rgba(255, 255, 255, 0.68)";
  const border = isDark
    ? "rgba(237, 237, 237, 0.34)"
    : "rgba(23, 23, 23, 0.26)";
  const text = isDark
    ? "rgba(237, 237, 237, 0.92)"
    : "rgba(23, 23, 23, 0.88)";
  const dim = isDark
    ? "rgba(237, 237, 237, 0.56)"
    : "rgba(23, 23, 23, 0.52)";
  const accent = terminalAccent(isDark, state.accentIndex);

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0.75, 0.75, w - 1.5, h - 1.5);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  const tick = 16;
  ctx.beginPath();
  ctx.moveTo(0, tick);
  ctx.lineTo(0, 0);
  ctx.lineTo(tick, 0);
  ctx.moveTo(w - tick, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, tick);
  ctx.moveTo(0, h - tick);
  ctx.lineTo(0, h);
  ctx.lineTo(tick, h);
  ctx.moveTo(w - tick, h);
  ctx.lineTo(w, h);
  ctx.lineTo(w, h - tick);
  ctx.stroke();

  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.font =
    "600 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
  ctx.fillStyle = dim;
  ctx.fillText(state.title, 18, 15);
  ctx.textAlign = "right";
  ctx.fillText("X/DEV", w - 18, 15);
  ctx.textAlign = "left";

  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(16, 40);
  ctx.lineTo(w - 16, 40);
  ctx.stroke();

  const lineH = 25;
  const maxLines = 8;
  const visible = state.lines.slice(-maxLines);
  let current = "";
  if (state.mode === "typing" || state.mode === "hold") {
    current = (state.script[state.lineIndex] ?? "").slice(0, state.charIndex);
  } else if (state.mode === "erasing") {
    current = state.eraseText;
  }

  ctx.font =
    "500 16px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
  let y = 56;
  const drawLine = (line: string, withCursor: boolean) => {
    if (y > h - 46) return;
    const isAccent = line.trimStart().startsWith("$") ||
      line.includes("[ok]") ||
      line.trimStart().startsWith(">>");
    ctx.fillStyle = isAccent ? accent : text;
    ctx.fillText(line, 18, y);
    if (withCursor) {
      const cursorOn = Math.sin(time * 6.5) > -0.2;
      if (cursorOn) {
        const width = ctx.measureText(line).width;
        ctx.fillStyle = accent;
        ctx.fillRect(18 + width + 3, y + 2, 8, 15);
      }
    }
    y += lineH;
  };

  visible.forEach((line, index) => {
    drawLine(line, false);
    if (index < visible.length - 1) return;
  });

  if (state.mode === "typing" || state.mode === "hold") {
    const baseLine = state.script[state.lineIndex] ?? "";
    if (current.length > 0 || state.mode === "hold" || baseLine.length > 0) {
      drawLine(current, true);
    }
  } else if (state.mode === "erasing" && (current.length > 0 || state.lines.length === 0)) {
    drawLine(current, true);
  }

  ctx.fillStyle = dim;
  ctx.font =
    "500 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
  const footer = `-- ${String(state.lineIndex + 1).padStart(2, "0")}/${String(
    state.script.length
  ).padStart(2, "0")} -- session ${String(state.accentIndex + 1).padStart(2, "0")}`;
  ctx.fillText(footer, 18, h - 26);

  const barW = 120;
  const barX = w - 18 - barW;
  const barY = h - 23;
  ctx.strokeStyle = border;
  ctx.strokeRect(barX, barY, barW, 7);
  const progress = Math.min(
    1,
    (state.lineIndex + state.charIndex / Math.max(1, state.script[state.lineIndex]?.length ?? 1)) /
      state.script.length
  );
  ctx.fillStyle = accent;
  ctx.fillRect(barX + 1, barY + 1, (barW - 2) * progress, 5);
}

function tickTerminal(pane: TerminalPane) {
  const st = pane.state;
  const script = st.script;
  if (st.mode === "typing") {
    const line = script[st.lineIndex] ?? "";
    st.charIndex = Math.min(line.length, st.charIndex + 6);
    if (st.charIndex >= line.length) {
      st.lines.push(line);
      if (st.lines.length > 10) st.lines.shift();
      st.lineIndex += 1;
      st.charIndex = 0;
      if (st.lineIndex >= script.length) {
        st.mode = "erasing";
        st.hold = 8;
      } else {
        st.mode = "hold";
        st.hold = 3 + (st.lineIndex % 3);
      }
    }
  } else if (st.mode === "hold") {
    st.hold -= 1;
    if (st.hold <= 0) st.mode = "typing";
  } else if (st.mode === "erasing") {
    if (st.hold > 0) {
      st.hold -= 1;
      return;
    }
    if (st.eraseText.length > 0) {
      st.eraseText = st.eraseText.slice(0, Math.max(0, st.eraseText.length - 6));
    } else if (st.lines.length > 0) {
      st.eraseText = st.lines.pop() ?? "";
    } else if (st.lines.length === 0) {
      st.lineIndex = 0;
      st.charIndex = 0;
      st.eraseText = "";
      st.mode = "typing";
    }
  }
}

const NODE_VERTEX = `
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vPos;

  void main() {
    vPos = position;
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vView = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const NODE_FRAGMENT = `
  uniform float uTime;
  uniform vec3 uColor;
  uniform vec3 uColorAlt;
  uniform float uActive;
  uniform float uDark;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vPos;

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vView);
    float fresnel = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.2);
    float band = 0.5 + 0.5 * sin(vPos.y * 7.0 + vPos.x * 4.0 + uTime * (0.5 + uActive * 0.9));
    vec3 base = mix(uColor, uColorAlt, band * 0.42 + 0.1);
    vec3 col = mix(base * (0.36 + 0.14 * uDark), uColorAlt, fresnel * 0.62);
    col += vec3(1.0) * pow(fresnel, 3.2) * (0.12 + 0.13 * uDark);
    col += uColorAlt * band * 0.1;
    float scan = pow(0.5 + 0.5 * sin(vPos.y * 22.0 + uTime * 2.6), 10.0);
    col += uColorAlt * scan * (0.06 + 0.14 * uActive);
    float alpha = clamp((0.6 + fresnel * 0.34) * uOpacity, 0.0, 1.0);
    gl_FragColor = vec4(col, alpha);
  }
`;

const X_VERTEX = `
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vPos;

  void main() {
    vPos = position;
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vView = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const X_FRAGMENT = `
  uniform float uTime;
  uniform vec3 uPrimary;
  uniform vec3 uAccentA;
  uniform vec3 uAccentB;
  uniform float uDark;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vPos;

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vView);
    float facing = clamp(dot(n, v), 0.0, 1.0);
    float fresnel = pow(1.0 - facing, 2.3);
    float p = vPos.x * 0.65 + vPos.y * 0.46;
    float wave = 0.5 + 0.5 * sin(p * 2.2 + uTime * 0.25 + n.x * 1.6 + n.y * 1.3);
    float wave2 = 0.5 + 0.5 * sin(p * 1.2 - uTime * 0.18 + 2.1 + n.z * 2.2);
    float scan = pow(0.5 + 0.5 * sin(vPos.y * 26.0 - uTime * 1.5), 12.0);
    vec3 chromeA = mix(uPrimary, uAccentA, wave);
    vec3 chromeB = mix(uAccentB, uPrimary, wave * 0.5);
    vec3 chrome = mix(chromeA, chromeB, smoothstep(0.25, 0.85, wave2));
    vec3 col = chrome * (0.24 + 0.16 * uDark);
    col += chrome * fresnel * 0.48;
    col += mix(uAccentA, uAccentB, 0.5 + 0.5 * n.y) * pow(fresnel, 2.0) * 0.34;
    col += vec3(1.0) * pow(fresnel, 4.0) * (0.06 + 0.09 * uDark);
    col += uAccentA * scan * 0.08;
    float alpha = clamp(0.44 + fresnel * 0.36, 0.0, 0.86);
    gl_FragColor = vec4(col, alpha);
  }
`;

const CLOUD_VERTEX = `
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSize;
  uniform float uActive;
  varying float vTwinkle;

  void main() {
    vec3 p = position;
    float a = uTime * 0.26 + aPhase * 6.2831;
    p.x += sin(a) * 0.04;
    p.y += cos(a * 1.25) * 0.04;
    p.z += sin(a * 0.8) * 0.04;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    vTwinkle = 0.55 + 0.45 * sin(uTime * 1.35 + aPhase * 18.0);
    gl_PointSize = uSize * uPixelRatio * (8.0 / max(0.1, -mvPosition.z)) * (0.62 + 0.38 * vTwinkle) * (1.0 + uActive * 0.25);
  }
`;

const CLOUD_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vTwinkle;

  void main() {
    float d = length(gl_PointCoord - 0.5);
    float alpha = smoothstep(0.5, 0.04, d) * uOpacity * (0.45 + 0.55 * vTwinkle);
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const STAR_VERTEX = `
  attribute float aPhase;
  attribute float aSize;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vTwinkle;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    vTwinkle = 0.45 + 0.55 * sin(uTime * 0.55 + aPhase * 6.2831);
    gl_PointSize = aSize * uPixelRatio * (15.0 / max(0.1, -mvPosition.z));
  }
`;

const STAR_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vTwinkle;

  void main() {
    float d = length(gl_PointCoord - 0.5);
    float alpha = smoothstep(0.5, 0.02, d) * uOpacity * vTwinkle;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const GLYPH_VERTEX = `
  attribute float aGlyph;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aSize;
  attribute float aTint;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uCols;
  uniform float uRows;
  uniform vec3 uColor;
  uniform vec3 uAccent;
  varying vec2 vCell;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vec3 p = position;
    float cycle = fract(uTime * aSpeed + aPhase);
    p.y += (cycle - 0.5) * 1.15;
    p.x += sin((uTime * 0.16 + aPhase) * 6.2831) * 0.1;
    float fadeIn = smoothstep(0.0, 0.18, cycle);
    float fadeOut = 1.0 - smoothstep(0.66, 0.94, cycle);
    vAlpha = fadeIn * fadeOut;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = aSize * uPixelRatio * (15.0 / max(0.1, -mvPosition.z));
    float colIndex = mod(aGlyph, uCols);
    float rowIndex = floor(aGlyph / uCols);
    vCell = vec2(colIndex, rowIndex);
    vColor = mix(uColor, uAccent, aTint * 0.5);
  }
`;

const GLYPH_FRAGMENT = `
  uniform sampler2D uAtlas;
  uniform float uCols;
  uniform float uRows;
  uniform float uOpacity;
  varying vec2 vCell;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vec2 cell = vec2(1.0 / uCols, 1.0 / uRows);
    vec2 uv = vec2(
      (vCell.x + gl_PointCoord.x) * cell.x,
      1.0 - (vCell.y + gl_PointCoord.y) * cell.y
    );
    vec4 tex = texture2D(uAtlas, uv);
    float alpha = tex.a * vAlpha * uOpacity;
    if (alpha < 0.02) discard;
    gl_FragColor = vec4(vColor, alpha);
  }
`;

export default function ResourcesScene({ activeIndex }: ResourcesSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tagRef = useRef<HTMLDivElement>(null);
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;

  const orgCount = orderedResourceRepos.length;
  const safeActiveIndex = ((activeIndex % orgCount) + orgCount) % orgCount;
  const activeOrg = orderedResourceRepos[safeActiveIndex];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      return;
    }

    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 120);
    camera.position.set(0, 0.35, 12.2);

    const world = new THREE.Group();
    scene.add(world);

    const disposables: Array<{ dispose: () => void }> = [];
    function track<T extends { dispose: () => void }>(resource: T): T;
    function track<T extends { dispose: () => void }>(
      resource: T | null
    ): T | null;
    function track<T extends { dispose: () => void }>(
      resource: T | null
    ): T | null {
      if (resource) disposables.push(resource);
      return resource;
    }

    const glowTexture = track(createGlowTexture());
    const reticleTexture = track(createReticleTexture());
    const glyphAtlas = createGlyphAtlas();
    if (glyphAtlas) track(glyphAtlas.texture);

    const timeUniform = { value: 0 };
    const pixelRatioUniform = { value: 1 };

    let isDark = document.documentElement.classList.contains("dark");

    const starCount = 900;
    const starPositions = new Float32Array(starCount * 3);
    const starPhases = new Float32Array(starCount);
    const starSizes = new Float32Array(starCount);
    for (let i = 0; i < starCount; i += 1) {
      const radius = 12 + Math.random() * 24;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = radius * Math.cos(phi) * 0.7;
      starPositions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
      starPhases[i] = Math.random();
      starSizes[i] = 0.8 + Math.random() * 2.1;
    }
    const starGeometry = track(new THREE.BufferGeometry());
    starGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(starPositions, 3)
    );
    starGeometry.setAttribute(
      "aPhase",
      new THREE.BufferAttribute(starPhases, 1)
    );
    starGeometry.setAttribute(
      "aSize",
      new THREE.BufferAttribute(starSizes, 1)
    );
    const starMaterial = track(
      new THREE.ShaderMaterial({
        vertexShader: STAR_VERTEX,
        fragmentShader: STAR_FRAGMENT,
        uniforms: {
          uTime: timeUniform,
          uPixelRatio: pixelRatioUniform,
          uColor: { value: hexToVec3(FOREGROUND_HEX.dark) },
          uOpacity: { value: 0.5 },
        },
        transparent: true,
        depthWrite: false,
      })
    );
    const stars = new THREE.Points(starGeometry, starMaterial);
    stars.renderOrder = -1;
    scene.add(stars);

    const terminalSpecs = [
      {
        pos: [-0.05, 0.1, -3.4],
        rot: [0.02, 0.05, 0],
        scale: 1.38,
        opacity: 0.78,
        variant: 0,
      },
      {
        pos: [-2.9, 1.45, -2.0],
        rot: [0.05, 0.38, -0.04],
        scale: 0.95,
        opacity: 0.94,
        variant: 1,
      },
      {
        pos: [2.95, 1.35, -2.2],
        rot: [0.03, -0.42, 0.04],
        scale: 0.95,
        opacity: 0.94,
        variant: 2,
      },
      {
        pos: [-2.2, -1.8, -2.7],
        rot: [-0.04, 0.3, 0.05],
        scale: 0.82,
        opacity: 0.88,
        variant: 3,
      },
      {
        pos: [2.15, -1.75, -2.9],
        rot: [-0.03, -0.32, -0.04],
        scale: 0.82,
        opacity: 0.88,
        variant: 4,
      },
    ];

    const terminalGeometry = track(new THREE.PlaneGeometry(2.9, 1.8125));
    const terminals: TerminalPane[] = terminalSpecs.map((spec, index) => {
      const canvasEl = document.createElement("canvas");
      canvasEl.width = 512;
      canvasEl.height = 320;
      const ctx = canvasEl.getContext("2d");
      if (!ctx) throw new Error("2d context unavailable");
      const texture = track(new THREE.CanvasTexture(canvasEl));
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      const material = track(
        new THREE.MeshBasicMaterial({
          map: texture,
          transparent: true,
          opacity: spec.opacity,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const mesh = new THREE.Mesh(terminalGeometry, material);
      mesh.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
      mesh.rotation.set(spec.rot[0], spec.rot[1], spec.rot[2]);
      mesh.scale.setScalar(spec.scale);
      mesh.renderOrder = -2;
      world.add(mesh);
      const def = TERMINAL_SCRIPTS[spec.variant % TERMINAL_SCRIPTS.length];
      const pane: TerminalPane = {
        canvas: canvasEl,
        ctx,
        texture,
        material,
        mesh,
        state: {
          script: [...def.script],
          lines: [],
          lineIndex: 0,
          charIndex: 0,
          mode: "typing",
          hold: index % 3,
          eraseText: "",
          title: def.title,
          accentIndex: spec.variant,
        },
        baseX: spec.pos[0],
        baseY: spec.pos[1],
        baseZ: spec.pos[2],
        baseRotX: spec.rot[0],
        baseRotY: spec.rot[1],
        baseRotZ: spec.rot[2],
        phase: index * 1.7 + 0.4,
      };
      drawTerminal(pane, isDark, 0);
      texture.needsUpdate = true;
      return pane;
    });

    const glyphCount = 215;
    const glyphPositions = new Float32Array(glyphCount * 3);
    const glyphIndex = new Float32Array(glyphCount);
    const glyphPhases = new Float32Array(glyphCount);
    const glyphSpeeds = new Float32Array(glyphCount);
    const glyphSizes = new Float32Array(glyphCount);
    const glyphTints = new Float32Array(glyphCount);
    for (let i = 0; i < glyphCount; i += 1) {
      glyphPositions[i * 3] = (Math.random() - 0.5) * 15;
      glyphPositions[i * 3 + 1] = (Math.random() - 0.5) * 6.6;
      glyphPositions[i * 3 + 2] = -5.6 + Math.random() * 7.4;
      glyphIndex[i] = Math.floor(Math.random() * 32);
      glyphPhases[i] = Math.random();
      glyphSpeeds[i] = 0.055 + Math.random() * 0.13;
      glyphSizes[i] = 7 + Math.random() * 11;
      glyphTints[i] = Math.random() > 0.78 ? 1 : 0;
    }
    const glyphGeometry = track(new THREE.BufferGeometry());
    glyphGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(glyphPositions, 3)
    );
    glyphGeometry.setAttribute(
      "aGlyph",
      new THREE.BufferAttribute(glyphIndex, 1)
    );
    glyphGeometry.setAttribute(
      "aPhase",
      new THREE.BufferAttribute(glyphPhases, 1)
    );
    glyphGeometry.setAttribute(
      "aSpeed",
      new THREE.BufferAttribute(glyphSpeeds, 1)
    );
    glyphGeometry.setAttribute(
      "aSize",
      new THREE.BufferAttribute(glyphSizes, 1)
    );
    glyphGeometry.setAttribute(
      "aTint",
      new THREE.BufferAttribute(glyphTints, 1)
    );
    const glyphMaterial = track(
      new THREE.ShaderMaterial({
        vertexShader: GLYPH_VERTEX,
        fragmentShader: GLYPH_FRAGMENT,
        uniforms: {
          uTime: timeUniform,
          uPixelRatio: pixelRatioUniform,
          uAtlas: { value: glyphAtlas?.texture ?? null },
          uCols: { value: glyphAtlas?.cols ?? 8 },
          uRows: { value: glyphAtlas?.rows ?? 4 },
          uColor: { value: hexToVec3(FOREGROUND_HEX.dark) },
          uAccent: { value: hexToVec3(PRIMARY_HEX.dark) },
          uOpacity: { value: 0.55 },
        },
        transparent: true,
        depthWrite: false,
      })
    );
    const glyphs = new THREE.Points(glyphGeometry, glyphMaterial);
    glyphs.renderOrder = -1;
    world.add(glyphs);

    const xGroup = new THREE.Group();
    world.add(xGroup);

    const xMaterial = track(
      new THREE.ShaderMaterial({
        vertexShader: X_VERTEX,
        fragmentShader: X_FRAGMENT,
        uniforms: {
          uTime: timeUniform,
          uPrimary: { value: hexToVec3(PRIMARY_HEX.dark) },
          uAccentA: { value: hexToVec3(xAccentColors[0]) },
          uAccentB: { value: hexToVec3(xAccentColors[4]) },
          uDark: { value: 1 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );

    const barGeometry = track(new THREE.BoxGeometry(2.1, 0.34, 0.28, 1, 1, 1));
    const barEdges = track(new THREE.EdgesGeometry(barGeometry));
    const edgeMaterial = track(
      new THREE.LineBasicMaterial({
        color: new THREE.Color(PRIMARY_HEX.dark),
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      })
    );

    const barA = new THREE.Mesh(barGeometry, xMaterial);
    barA.rotation.z = Math.PI / 4;
    const barB = new THREE.Mesh(barGeometry, xMaterial);
    barB.rotation.z = -Math.PI / 4;
    const edgeA = new THREE.LineSegments(barEdges, edgeMaterial);
    edgeA.rotation.z = Math.PI / 4;
    edgeA.scale.setScalar(1.004);
    const edgeB = new THREE.LineSegments(barEdges, edgeMaterial);
    edgeB.rotation.z = -Math.PI / 4;
    edgeB.scale.setScalar(1.004);
    xGroup.add(barA, barB, edgeA, edgeB);

    const coreGeometry = track(new THREE.IcosahedronGeometry(0.3, 1));
    const coreMesh = new THREE.Mesh(coreGeometry, xMaterial);
    xGroup.add(coreMesh);

    const xGlowMaterial = track(
      new THREE.SpriteMaterial({
        map: glowTexture ?? undefined,
        color: new THREE.Color(xAccentColors[4]),
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      })
    );
    const xGlow = new THREE.Sprite(xGlowMaterial);
    xGlow.scale.set(4.6, 4.6, 1);
    xGlow.position.set(0, 0, -0.4);
    xGroup.add(xGlow);
    xGroup.scale.setScalar(0.9);

    const gyroAMaterial = track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(PRIMARY_HEX.dark),
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      })
    );
    const gyroA = new THREE.Mesh(
      track(new THREE.TorusGeometry(2.25, 0.011, 6, 170)),
      gyroAMaterial
    );
    gyroA.rotation.set(1.05, 0.32, 0.2);

    const gyroBMaterial = track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(FOREGROUND_HEX.dark),
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
      })
    );
    const gyroB = new THREE.Mesh(
      track(new THREE.TorusGeometry(1.72, 0.008, 6, 150)),
      gyroBMaterial
    );
    gyroB.rotation.set(0.55, 1.1, -0.35);
    world.add(gyroA, gyroB);

    const ringTilt = new THREE.Group();
    ringTilt.rotation.x = -0.3;
    ringTilt.rotation.z = 0.04;
    world.add(ringTilt);

    const ringSpin = new THREE.Group();
    ringTilt.add(ringSpin);

    const orbitRing = new THREE.LineLoop(
      track(
        (() => {
          const points: THREE.Vector3[] = [];
          const segments = 180;
          for (let i = 0; i < segments; i += 1) {
            const a = (i / segments) * Math.PI * 2;
            points.push(
              new THREE.Vector3(
                Math.cos(a) * RING_RADIUS,
                0,
                Math.sin(a) * RING_RADIUS
              )
            );
          }
          return new THREE.BufferGeometry().setFromPoints(points);
        })()
      ),
      track(
        new THREE.LineBasicMaterial({
          color: new THREE.Color(FOREGROUND_HEX.dark),
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
        })
      )
    );
    ringTilt.add(orbitRing);

    const tickCount = 78;
    const tickGeometry = track(new THREE.BoxGeometry(0.11, 0.008, 0.02));
    const tickMaterial = track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(FOREGROUND_HEX.dark),
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      })
    );
    const ticks = new THREE.InstancedMesh(tickGeometry, tickMaterial, tickCount);
    const tickMatrix = new THREE.Matrix4();
    const tickQuat = new THREE.Quaternion();
    const tickPos = new THREE.Vector3();
    const tickScale = new THREE.Vector3();
    for (let i = 0; i < tickCount; i += 1) {
      const a = (i / tickCount) * Math.PI * 2;
      tickPos.set(Math.cos(a) * RING_RADIUS, 0, Math.sin(a) * RING_RADIUS);
      tickQuat.setFromEuler(new THREE.Euler(0, -a, 0));
      const s = i % 6 === 0 ? 1.9 : 1;
      tickScale.set(s, 1, s);
      tickMatrix.compose(tickPos, tickQuat, tickScale);
      ticks.setMatrixAt(i, tickMatrix);
    }
    ticks.instanceMatrix.needsUpdate = true;
    ringTilt.add(ticks);

    const innerRing = new THREE.LineLoop(
      track(
        (() => {
          const points: THREE.Vector3[] = [];
          const segments = 140;
          const radius = RING_RADIUS * 0.76;
          for (let i = 0; i < segments; i += 1) {
            const a = (i / segments) * Math.PI * 2;
            points.push(
              new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius)
            );
          }
          return new THREE.BufferGeometry().setFromPoints(points);
        })()
      ),
      track(
        new THREE.LineDashedMaterial({
          color: new THREE.Color(PRIMARY_HEX.dark),
          transparent: true,
          opacity: 0.32,
          dashSize: 0.16,
          gapSize: 0.12,
          depthWrite: false,
        })
      )
    );
    innerRing.computeLineDistances();
    ringTilt.add(innerRing);

    const nodes: NodeRuntime[] = [];
    const nodeGeometry = track(new THREE.OctahedronGeometry(0.25, 0));

    orderedResourceRepos.forEach((org, i) => {
      const angle = (i / orgCount) * Math.PI * 2;
      const nodeGroup = new THREE.Group();
      nodeGroup.position.set(
        Math.cos(angle) * RING_RADIUS,
        0,
        Math.sin(angle) * RING_RADIUS
      );
      ringSpin.add(nodeGroup);

      const accentHex = xAccentColors[i % xAccentColors.length];
      const accentAltHex = xAccentColors[(i + 4) % xAccentColors.length];

      const gemMaterial = track(
        new THREE.ShaderMaterial({
          vertexShader: NODE_VERTEX,
          fragmentShader: NODE_FRAGMENT,
          uniforms: {
            uTime: timeUniform,
            uColor: { value: hexToVec3(accentHex) },
            uColorAlt: { value: hexToVec3(accentAltHex) },
            uActive: { value: 0 },
            uDark: { value: 1 },
            uOpacity: { value: 1 },
          },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const gem = new THREE.Mesh(nodeGeometry, gemMaterial);
      gem.rotation.set(i * 0.7, i * 0.4, i * 0.3);
      nodeGroup.add(gem);

      const glowMaterial = track(
        new THREE.SpriteMaterial({
          map: glowTexture ?? undefined,
          color: new THREE.Color(accentHex),
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
        })
      );
      const glow = new THREE.Sprite(glowMaterial);
      glow.position.set(0, 0, -0.05);
      nodeGroup.add(glow);

      const reticleMaterial = track(
        new THREE.SpriteMaterial({
          map: reticleTexture ?? undefined,
          color: new THREE.Color(accentHex),
          transparent: true,
          opacity: 0.08,
          depthWrite: false,
        })
      );
      const reticle = new THREE.Sprite(reticleMaterial);
      reticle.position.set(0, 0, 0.02);
      nodeGroup.add(reticle);

      const labelTexture = track(
        createLabelTexture(String(i + 1).padStart(2, "0"))
      );
      const labelMaterial = track(
        new THREE.SpriteMaterial({
          map: labelTexture ?? undefined,
          color: new THREE.Color(FOREGROUND_HEX.dark),
          transparent: true,
          opacity: 0.5,
          depthWrite: false,
          depthTest: false,
        })
      );
      const label = new THREE.Sprite(labelMaterial);
      label.position.set(0, -0.62, 0);
      label.scale.set(0.56, 0.28, 1);
      label.renderOrder = 8;
      nodeGroup.add(label);

      const repoCount = org.repos.length;
      const cloudPositions = new Float32Array(repoCount * 3);
      const cloudPhases = new Float32Array(repoCount);
      for (let j = 0; j < repoCount; j += 1) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const radius = 0.32 + Math.random() * 0.5;
        cloudPositions[j * 3] = radius * Math.sin(phi) * Math.cos(theta);
        cloudPositions[j * 3 + 1] = radius * Math.cos(phi) * 0.72;
        cloudPositions[j * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
        cloudPhases[j] = Math.random();
      }
      const cloudGeometry = track(new THREE.BufferGeometry());
      cloudGeometry.setAttribute(
        "position",
        new THREE.BufferAttribute(cloudPositions, 3)
      );
      cloudGeometry.setAttribute(
        "aPhase",
        new THREE.BufferAttribute(cloudPhases, 1)
      );
      const cloudMaterial = track(
        new THREE.ShaderMaterial({
          vertexShader: CLOUD_VERTEX,
          fragmentShader: CLOUD_FRAGMENT,
          uniforms: {
            uTime: timeUniform,
            uPixelRatio: pixelRatioUniform,
            uColor: { value: hexToVec3(accentHex) },
            uSize: { value: 5.2 },
            uOpacity: { value: 0.36 },
            uActive: { value: 0 },
          },
          transparent: true,
          depthWrite: false,
        })
      );
      const cloud = new THREE.Points(cloudGeometry, cloudMaterial);
      nodeGroup.add(cloud);

      nodes.push({
        group: nodeGroup,
        gem,
        gemMaterial,
        glow,
        reticle,
        reticleMaterial,
        label,
        labelMaterial,
        cloud,
        cloudMaterial,
        baseScale: 0.34 + Math.min(0.28, repoCount * 0.014),
        phase: i * 1.37,
        active: 0,
      });
    });

    const linkGeometry = track(new THREE.BufferGeometry());
    linkGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(6), 3)
    );
    const linkMaterial = track(
      new THREE.LineBasicMaterial({
        color: new THREE.Color(xAccentColors[0]),
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      })
    );
    const link = new THREE.Line(linkGeometry, linkMaterial);
    ringSpin.add(link);

    let width = 1;
    let height = 1;
    let cameraZ = 12.2;
    let baseCameraY = 0.35;
    let worldScale = 1;
    let desktop = true;

    const pointerTarget = { x: 0, y: 0 };
    const pointerCurrent = { x: 0, y: 0 };
    let spinCurrent = 0;
    let spinTarget = 0;
    let spinInitialized = false;

    const activeAccent = hexToVec3(xAccentColors[0]);
    const activeAccentAlt = hexToVec3(xAccentColors[4]);
    const primaryColor = hexToVec3(PRIMARY_HEX.dark);
    const foregroundColor = hexToVec3(FOREGROUND_HEX.dark);

    const targetPrimary = hexToVec3(PRIMARY_HEX.dark);
    const targetAccent = hexToVec3(xAccentColors[0]);
    const targetAccentAlt = hexToVec3(xAccentColors[4]);
    const targetForeground = hexToVec3(FOREGROUND_HEX.dark);

    function applyTheme() {
      isDark = document.documentElement.classList.contains("dark");
      targetPrimary.copy(hexToVec3(isDark ? PRIMARY_HEX.dark : PRIMARY_HEX.light));
      targetForeground.copy(
        hexToVec3(isDark ? FOREGROUND_HEX.dark : FOREGROUND_HEX.light)
      );
      const fgColor = new THREE.Color(
        isDark ? FOREGROUND_HEX.dark : FOREGROUND_HEX.light
      );
      const primaryColorThree = new THREE.Color(
        isDark ? PRIMARY_HEX.dark : PRIMARY_HEX.light
      );
      nodes.forEach((node) => {
        node.labelMaterial.color.copy(fgColor);
        node.gemMaterial.uniforms.uDark.value = isDark ? 1 : 0;
      });
      xMaterial.uniforms.uDark.value = isDark ? 1 : 0;
      starMaterial.uniforms.uColor.value.copy(
        hexToVec3(isDark ? FOREGROUND_HEX.dark : FOREGROUND_HEX.light)
      );
      starMaterial.uniforms.uOpacity.value = isDark ? 0.52 : 0.2;
      edgeMaterial.color.copy(primaryColorThree);
      edgeMaterial.opacity = isDark ? 0.42 : 0.5;
      gyroAMaterial.color.copy(primaryColorThree);
      gyroAMaterial.opacity = isDark ? 0.3 : 0.34;
      gyroBMaterial.color.copy(fgColor);
      gyroBMaterial.opacity = isDark ? 0.18 : 0.24;
      (orbitRing.material as THREE.LineBasicMaterial).color.copy(fgColor);
      (orbitRing.material as THREE.LineBasicMaterial).opacity = isDark ? 0.25 : 0.34;
      tickMaterial.color.copy(fgColor);
      tickMaterial.opacity = isDark ? 0.28 : 0.36;
      (innerRing.material as THREE.LineDashedMaterial).color.copy(
        primaryColorThree
      );
      (innerRing.material as THREE.LineDashedMaterial).opacity = isDark
        ? 0.34
        : 0.42;
      glyphMaterial.uniforms.uColor.value.copy(
        hexToVec3(isDark ? FOREGROUND_HEX.dark : FOREGROUND_HEX.light)
      );
      glyphMaterial.uniforms.uAccent.value.copy(
        hexToVec3(isDark ? PRIMARY_HEX.dark : PRIMARY_HEX.light)
      );
      glyphMaterial.uniforms.uOpacity.value = isDark ? 0.5 : 0.34;
      terminals.forEach((pane) => {
        drawTerminal(pane, isDark, 0);
        pane.texture.needsUpdate = true;
      });
    }

    function updateActiveTargets() {
      const index = activeIndexRef.current;
      const safe = ((index % orgCount) + orgCount) % orgCount;
      const accentHex = xAccentColors[safe % xAccentColors.length];
      const altHex = xAccentColors[(safe + 4) % xAccentColors.length];
      targetAccent.copy(hexToVec3(accentHex));
      targetAccentAlt.copy(hexToVec3(altHex));
      const angle = (safe / orgCount) * Math.PI * 2;
      spinTarget = angle - TARGET_ANGLE;
      if (!spinInitialized) {
        spinCurrent = spinTarget;
        spinInitialized = true;
      }
    }

    updateActiveTargets();
    applyTheme();

    const themeObserver = new MutationObserver(() => {
      applyTheme();
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    function updateViewport() {
      width = window.innerWidth;
      height = window.innerHeight;
      desktop = width >= 1024;
      const aspect = width / Math.max(height, 1);
      const dprCap = width < 700 ? 1.35 : 1.7;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
      renderer.setSize(width, height, false);
      pixelRatioUniform.value = renderer.getPixelRatio();
      camera.aspect = aspect;

      if (desktop) {
        worldScale = aspect > 1.75 ? 1.02 : 1;
        world.scale.setScalar(worldScale);
        cameraZ = aspect > 1.75 ? 12.6 : 12.2;
        baseCameraY = 0.35;
        world.position.set(0, 0, 0);
      } else {
        worldScale = width < 700 ? 0.6 : 0.84;
        world.scale.setScalar(worldScale);
        const halfWidthNeeded = 5.05 * worldScale;
        const halfWidthAtUnit =
          Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * Math.max(aspect, 0.35);
        cameraZ = Math.max(13.5, halfWidthNeeded / halfWidthAtUnit);
        baseCameraY = 0.1;
        world.position.set(0, width < 700 ? 2.55 : 2.1, 0);
      }

      camera.position.set(0, baseCameraY, cameraZ);
      camera.updateProjectionMatrix();
    }

    updateViewport();

    const resizeHandler = () => updateViewport();
    window.addEventListener("resize", resizeHandler);

    const pointerHandler = (event: PointerEvent) => {
      pointerTarget.x = (event.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      pointerTarget.y = (event.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
    };
    const pointerLeave = () => {
      pointerTarget.x = 0;
      pointerTarget.y = 0;
    };
    window.addEventListener("pointermove", pointerHandler, { passive: true });
    window.addEventListener("pointerleave", pointerLeave);

    const timer = new THREE.Timer();
    timer.connect(document);

    const tagVector = new THREE.Vector3();
    let taggedIndex = -1;
    let linkIndex = -1;
    let ready = false;
    let terminalAccum = 0;
    let lastElapsed = 0;

    function updateTag() {
      const tag = tagRef.current;
      if (!tag) return;
      const index = activeIndexRef.current;
      const safe = ((index % orgCount) + orgCount) % orgCount;
      if (safe !== taggedIndex) taggedIndex = safe;
      const node = nodes[safe];
      if (!node) return;
      node.group.getWorldPosition(tagVector);
      tagVector.project(camera);
      const x = (tagVector.x * 0.5 + 0.5) * width;
      const y = (-tagVector.y * 0.5 + 0.5) * height;
      const visible =
        tagVector.z > -1 &&
        tagVector.z < 1 &&
        x > 0 &&
        x < width &&
        y > 0 &&
        y < height;
      tag.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -230%)`;
      tag.classList.toggle(styles.tagVisible ?? "", visible);
    }

    function updateLink(index: number) {
      if (index === linkIndex) return;
      linkIndex = index;
      const node = nodes[index];
      if (!node) return;
      const attr = linkGeometry.getAttribute("position") as THREE.BufferAttribute;
      attr.setXYZ(0, 0, 0, 0);
      attr.setXYZ(1, node.group.position.x, node.group.position.y, node.group.position.z);
      attr.needsUpdate = true;
      linkMaterial.color.set(xAccentColors[index % xAccentColors.length]);
    }

    function animate(time?: number) {
      if (document.hidden) return;
      timer.update(time);
      const dt = Math.min(Math.max(timer.getDelta(), 0), 0.05);
      const elapsed = timer.getElapsed();
      timeUniform.value = elapsed;

      const indexRaw = activeIndexRef.current;
      const safeIndex = ((indexRaw % orgCount) + orgCount) % orgCount;

      updateActiveTargets();

      const elapsedDelta = Math.max(0, elapsed - lastElapsed);
      lastElapsed = elapsed;
      terminalAccum += Math.min(elapsedDelta, 0.5);
      if (terminalAccum >= 0.075) {
        const steps = Math.min(10, Math.floor(terminalAccum / 0.075));
        terminalAccum -= steps * 0.075;
        terminals.forEach((pane) => {
          for (let step = 0; step < steps; step += 1) tickTerminal(pane);
          drawTerminal(pane, isDark, elapsed);
          pane.texture.needsUpdate = true;
        });
      }
      terminals.forEach((pane) => {
        pane.mesh.position.y =
          pane.baseY + Math.sin(elapsed * 0.34 + pane.phase) * 0.06;
        pane.mesh.position.x =
          pane.baseX + Math.sin(elapsed * 0.2 + pane.phase * 0.7) * 0.04;
        pane.mesh.rotation.y =
          pane.baseRotY + Math.sin(elapsed * 0.22 + pane.phase) * 0.035;
      });

      const ease = 1 - Math.exp(-dt * 3.6);
      const easeFast = 1 - Math.exp(-dt * 6.5);
      pointerCurrent.x += (pointerTarget.x - pointerCurrent.x) * ease;
      pointerCurrent.y += (pointerTarget.y - pointerCurrent.y) * ease;

      activeAccent.lerp(targetAccent, easeFast);
      activeAccentAlt.lerp(targetAccentAlt, easeFast);
      primaryColor.lerp(targetPrimary, easeFast);
      foregroundColor.lerp(targetForeground, easeFast);

      let diff = spinTarget - spinCurrent;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      spinCurrent += diff * ease;
      ringSpin.rotation.y = spinCurrent + Math.sin(elapsed * 0.3) * 0.022;

      xMaterial.uniforms.uPrimary.value.copy(primaryColor);
      xMaterial.uniforms.uAccentA.value.copy(activeAccent);
      xMaterial.uniforms.uAccentB.value.copy(activeAccentAlt);
      xGlowMaterial.color.setRGB(
        activeAccentAlt.x,
        activeAccentAlt.y,
        activeAccentAlt.z
      );
      xGlowMaterial.opacity =
        (isDark ? 0.14 : 0.06) + Math.sin(elapsed * 1.0) * 0.018;
      linkMaterial.color.setRGB(
        activeAccent.x,
        activeAccent.y,
        activeAccent.z
      );
      xGlow.scale.setScalar(4.5 + Math.sin(elapsed * 0.7) * 0.12);

      xGroup.rotation.y =
        Math.sin(elapsed * 0.24) * 0.26 + pointerCurrent.x * 0.1;
      xGroup.rotation.x =
        Math.sin(elapsed * 0.19) * 0.08 + pointerCurrent.y * 0.07;
      xGroup.rotation.z = Math.sin(elapsed * 0.15) * 0.04;
      coreMesh.rotation.y = elapsed * 0.2;
      coreMesh.rotation.x = elapsed * 0.13;

      gyroA.rotation.z += dt * 0.1;
      gyroA.rotation.x += dt * 0.035;
      gyroB.rotation.y += dt * 0.14;
      gyroB.rotation.z -= dt * 0.045;
      innerRing.rotation.y = elapsed * 0.08;
      stars.rotation.y = elapsed * 0.005;

      nodes.forEach((node, i) => {
        const isActive = i === safeIndex;
        const targetActive = isActive ? 1 : 0;
        node.active += (targetActive - node.active) * easeFast;

        const bob = Math.sin(elapsed * 0.8 + node.phase) * 0.045;
        node.group.position.y = bob;

        const scale = node.baseScale * (1 + node.active * 0.42);
        node.gem.scale.set(0.82 * scale, 1.55 * scale, 0.82 * scale);
        node.gem.rotation.y = elapsed * 0.26 + node.phase;
        node.gem.rotation.x = Math.sin(elapsed * 0.34 + node.phase) * 0.22;
        node.gemMaterial.uniforms.uActive.value = node.active;

        const glowScale =
          0.42 +
          node.baseScale * 0.8 +
          node.active * 0.58 +
          Math.sin(elapsed * 1.2 + node.phase) * 0.025;
        node.glow.scale.set(glowScale, glowScale, 1);
        (node.glow.material as THREE.SpriteMaterial).opacity =
          (0.16 + node.active * 0.44) * (isDark ? 1 : 0.72);

        const reticleScale = 0.52 + node.baseScale * 0.55 + node.active * 0.4;
        node.reticle.scale.set(reticleScale, reticleScale, 1);
        node.reticleMaterial.opacity = 0.05 + node.active * 0.56;
        node.reticleMaterial.rotation = elapsed * 0.24 + node.phase;

        node.label.position.y = -(0.42 + node.baseScale * 0.5);
        const labelScale = 1 + node.active * 0.15;
        node.label.scale.set(0.42 * labelScale, 0.21 * labelScale, 1);
        node.labelMaterial.opacity = 0.42 * (1 - node.active * 0.76);

        const cloudScale = 1 + node.active * 0.18;
        node.cloud.scale.setScalar(cloudScale);
        node.cloud.rotation.y = elapsed * 0.16 + node.phase;
        node.cloudMaterial.uniforms.uOpacity.value = 0.28 + node.active * 0.52;
        node.cloudMaterial.uniforms.uActive.value = node.active;
      });

      updateLink(safeIndex);

      const scrollNorm = Math.min(
        1,
        Math.max(0, window.scrollY / Math.max(height, 1))
      );
      const parallaxX = pointerCurrent.x * 0.5;
      const parallaxY = -pointerCurrent.y * 0.28;
      camera.position.x += (parallaxX - camera.position.x) * ease;
      camera.position.y +=
        (baseCameraY + parallaxY + scrollNorm * 0.22 - camera.position.y) *
        ease;
      camera.position.z += (cameraZ - camera.position.z) * ease;
      camera.lookAt(0, 0, 0);

      updateTag();

      renderer.render(scene, camera);
      if (!ready) {
        ready = true;
        canvas?.classList.add(styles.ready ?? "ready");
      }
    }

    renderer.setAnimationLoop(animate);

    return () => {
      renderer.setAnimationLoop(null);
      timer.dispose();
      themeObserver.disconnect();
      window.removeEventListener("resize", resizeHandler);
      window.removeEventListener("pointermove", pointerHandler);
      window.removeEventListener("pointerleave", pointerLeave);
      disposables.forEach((resource) => {
        try {
          resource.dispose();
        } catch {}
      });
      renderer.dispose();
      canvas?.classList.remove(styles.ready ?? "ready");
    };
  }, []);

  return (
    <>
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
      <div ref={tagRef} className={styles.tag} aria-hidden="true">
        <span className={styles.tagIndex}>
          {String(safeActiveIndex + 1).padStart(2, "0")} /{" "}
          {String(orgCount).padStart(2, "0")}
        </span>
        <span className={styles.tagName}>
          {activeOrg?.displayName ?? activeOrg?.name}
        </span>
      </div>
    </>
  );
}
