/**
 * Escaparate para capturas (solo `npm run dev`, no entra en el build).
 *
 * Simula el backend con `mockIPC` y datos inventados —canción, letra, apps e
 * iconos ficticios— para que las capturas del README no muestren nada del
 * equipo de nadie ni contenido con derechos.
 *
 *   /showcase.html?view=island            píldora con música
 *   /showcase.html?view=island&open=now   Island abierto en una pestaña
 *   /showcase.html?view=dock              dock
 */
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { emit } from "@tauri-apps/api/event";
import { DEFAULT_SETTINGS, type Settings } from "../shared/useSettings";
import type { MediaState, PinnedApp, SystemStats, WindowInfo } from "../shared/types";
import "./showcase.css";

const params = new URLSearchParams(location.search);
const view = params.get("view") ?? "island";
const open = params.get("open");
const style = (params.get("style") ?? "classic") as Settings["islandStyle"];

// ── Imágenes generadas (sin logotipos ni carátulas reales) ──────────────────

function artwork(): string {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const bg = g.createLinearGradient(0, 0, 256, 256);
  bg.addColorStop(0, "#ff6a88");
  bg.addColorStop(0.55, "#8a5cff");
  bg.addColorStop(1, "#1fb5ff");
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 256);
  // Olas
  g.globalAlpha = 0.35;
  g.fillStyle = "#ffffff";
  for (let k = 0; k < 4; k++) {
    g.beginPath();
    g.moveTo(0, 256);
    for (let x = 0; x <= 256; x += 4) g.lineTo(x, 150 + k * 26 + Math.sin(x / 28 + k) * 12);
    g.lineTo(256, 256);
    g.fill();
  }
  g.globalAlpha = 0.9;
  g.beginPath();
  g.arc(178, 78, 34, 0, Math.PI * 2);
  g.fillStyle = "#ffe8a3";
  g.fill();
  return c.toDataURL("image/png");
}

/** Icono genérico de app: cuadrado redondeado con degradado y un símbolo simple. */
function icon(from: string, to: string, glyph: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>
    <rect x="4" y="4" width="56" height="56" rx="15" fill="url(#g)"/>
    <g fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">${glyph}</g></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

const GLYPHS = {
  browser: `<circle cx="32" cy="32" r="16"/><path d="M16 32h32M32 16c6 6 6 26 0 32M32 16c-6 6-6 26 0 32"/>`,
  music: `<path d="M26 42V20l16-4v22"/><circle cx="22" cy="42" r="5"/><circle cx="38" cy="38" r="5"/>`,
  code: `<path d="M24 22l-10 10 10 10M40 22l10 10-10 10"/>`,
  chat: `<path d="M16 20h32v20H28l-8 7v-7h-4z"/>`,
  mail: `<rect x="15" y="20" width="34" height="24" rx="3"/><path d="M15 22l17 12 17-12"/>`,
  notes: `<path d="M20 16h18l8 8v24H20z"/><path d="M26 30h14M26 38h10"/>`,
  photo: `<rect x="15" y="18" width="34" height="28" rx="4"/><circle cx="26" cy="28" r="3"/><path d="M17 44l11-10 8 7 5-4 8 7"/>`,
  folder: `<path d="M15 22h12l4 4h18v18H15z"/>`,
  download: `<path d="M32 16v20M24 28l8 8 8-8M18 46h28"/>`,
  trash: `<path d="M20 22h24M26 22v-4h12v4M22 22l2 24h16l2-24"/>`,
};

// ── Datos de ejemplo ─────────────────────────────────────────────────────────

const now = Date.now();
const media: MediaState = {
  title: "Mareas de neón",
  artist: "Lumen Drive",
  album: "Costa nocturna",
  source: "Musica.exe",
  playing: !params.has("paused"),
  positionMs: 47_500,
  durationMs: 214_000,
  updatedAtMs: now,
  artwork: artwork(),
  canNext: true,
  canPrevious: true,
};

/** Letra inventada para la demostración. */
const LRC = [
  [2.0, ""],
  [14.0, "Se enciende la ciudad cuando el mar se va"],
  [19.5, "y las luces bailan sobre el asfalto"],
  [25.0, "llevo tu voz guardada en la radio"],
  [31.0, "como una ola que nunca se rompe"],
  [37.0, "♪"],
  [44.5, "Mareas de neón, me llevan contigo"],
  [50.5, "cruzando avenidas que brillan sin ruido"],
  [56.5, "si el mundo se apaga, seguimos aquí"],
  [62.5, "flotando en la noche, flotando sin fin"],
  [69.0, "Y cuando amanezca no quiero volver"],
]
  .map(([t, s]) => {
    const sec = t as number;
    const mm = String(Math.floor(sec / 60)).padStart(2, "0");
    const ss = (sec % 60).toFixed(2).padStart(5, "0");
    return `[${mm}:${ss}] ${s}`;
  })
  .join("\n");

const settings: Settings = {
  ...DEFAULT_SETTINGS,
  onboarded: true,
  islandStyle: style,
  islandShape: (params.get("shape") ?? "pill") as Settings["islandShape"],
  musicLayout: (params.get("layout") ?? "live") as Settings["musicLayout"],
  weatherCity: "Ciudad de ejemplo",
  weatherLat: 0,
  weatherLon: 0,
  widgetA: "worldclock",
  widgetB: "moon",
  worldClockTz: "Asia/Tokyo",
};

const stats: SystemStats = {
  battery: { percent: Number(params.get("battery") ?? 84), charging: params.has("charging") },
  cpu: 18,
  ram: 46,
  volume: { level: 0.62, muted: false },
};

const apps: { name: string; exe: string; icon: string; title: string }[] = [
  {
    name: "Navegador",
    exe: "C:\\Apps\\navegador.exe",
    icon: icon("#4f8cff", "#2ad1c9", GLYPHS.browser),
    title: "Inicio",
  },
  {
    name: "Música",
    exe: "C:\\Apps\\musica.exe",
    icon: icon("#ff5f8f", "#8a5cff", GLYPHS.music),
    title: "Mareas de neón",
  },
  { name: "Editor", exe: "C:\\Apps\\editor.exe", icon: icon("#3a7bfd", "#6d4aff", GLYPHS.code), title: "Island.tsx" },
  { name: "Chat", exe: "C:\\Apps\\chat.exe", icon: icon("#22c55e", "#0ea5a4", GLYPHS.chat), title: "Equipo" },
  { name: "Correo", exe: "C:\\Apps\\correo.exe", icon: icon("#f59e0b", "#ef4444", GLYPHS.mail), title: "Bandeja" },
  { name: "Notas", exe: "C:\\Apps\\notas.exe", icon: icon("#facc15", "#f97316", GLYPHS.notes), title: "Ideas" },
  { name: "Fotos", exe: "C:\\Apps\\fotos.exe", icon: icon("#ec4899", "#f97316", GLYPHS.photo), title: "Fotos" },
];
const pinned: PinnedApp[] = apps.slice(0, 5).map(({ name, exe, icon }) => ({ name, path: exe, icon }));
const windows: WindowInfo[] = [0, 1, 2, 3, 6].map((i, n) => ({
  hwnd: 100 + n,
  title: apps[i].title,
  exe: apps[i].exe,
  appName: apps[i].name,
  icon: apps[i].icon,
  active: i === 2,
  minimized: false,
  monitor: 0,
}));
const extras = [
  { id: "downloads", name: "Descargas", icon: icon("#38bdf8", "#2563eb", GLYPHS.download), full: null },
  { id: "documents", name: "Documentos", icon: icon("#fbbf24", "#f59e0b", GLYPHS.folder), full: null },
  { id: "recycle", name: "Papelera", icon: icon("#94a3b8", "#64748b", GLYPHS.trash), full: false },
];

// Tareas de ejemplo (el Island las lee de localStorage).
const today = new Date();
const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
// Las horas van por delante de la actual para que ningún recordatorio salte.
const later = (min: number) => {
  const d = new Date(Math.min(now + min * 60_000, new Date(today).setHours(23, 50, 0, 0)));
  return `${String(d.getHours()).padStart(2, "0")}:${String(Math.floor(d.getMinutes() / 5) * 5).padStart(2, "0")}`;
};
localStorage.setItem(
  "mareola.tasks",
  JSON.stringify([
    { id: "t1", text: "Revisar el diseño del dock", date: day, time: later(90), done: false },
    { id: "t2", text: "Llamar al equipo", date: day, done: true },
    { id: "t3", text: "Preparar la demo", date: day, time: later(180), done: false },
  ]),
);
localStorage.setItem("mareola.lyricsOpen", open === "now" || params.has("lyrics") ? "1" : "0");

// ── Backend simulado ─────────────────────────────────────────────────────────

const json = (data: unknown) => new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } });
const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://lrclib.net/api/get"))
    return json({ syncedLyrics: LRC, plainLyrics: null, instrumental: false });
  if (url.startsWith("https://lrclib.net/")) return json([]);
  if (url.startsWith("https://api.open-meteo.com/"))
    return json({
      current: { temperature_2m: 24, weather_code: 1, is_day: 1 },
      daily: { temperature_2m_max: [27], temperature_2m_min: [17] },
    });
  return realFetch(input, init);
};

mockWindows(view === "dock" ? "dock" : "island");
mockIPC(
  (cmd) => {
    switch (cmd) {
      case "get_settings":
        return settings;
      case "media_current":
        return media;
      case "system_stats":
        return stats;
      case "get_radios":
        return { wifi: true, bluetooth: true };
      case "get_brightness":
        return 70;
      case "get_shelf":
        return [];
      case "list_windows":
        return windows;
      case "get_pinned":
        return pinned;
      case "get_dock_extras":
        return extras;
      case "dock_monitor":
        return 0;
      default:
        return null;
    }
  },
  { shouldMockEvents: true },
);

// ── Montaje ──────────────────────────────────────────────────────────────────

document.body.dataset.view = view;
if (view === "dock") {
  await import("../dock/main");
} else {
  await import("../island/main");
}

// Para grabaciones: un script puede lanzar eventos del "backend" (p. ej. abrir el Island).
(window as unknown as { showcase: unknown }).showcase = { emit };

// Eventos de "tiempo real": visualizador y, si se pide, el Island abierto.
await new Promise((r) => setTimeout(r, 400));
let phase = 0;
setInterval(() => {
  phase += 0.35;
  const levels = Array.from(
    { length: 6 },
    (_, i) => 0.35 + 0.6 * Math.abs(Math.sin(phase + i * 1.3)) * (0.6 + 0.4 * Math.sin(phase * 0.7 + i)),
  );
  emit("audio-levels", levels);
}, 60);
if (open) {
  emit("island-hover", true);
  if (open !== "today") {
    await new Promise((r) => setTimeout(r, 500));
    const label = { now: "Música", calendar: "Agenda", files: "Archivos", control: "Control" }[open];
    const tab = [...document.querySelectorAll<HTMLElement>("button, [role=tab]")].find(
      (b) => b.getAttribute("aria-label") === label || b.title === label || b.textContent?.trim() === label,
    );
    tab?.click();
  }
}
