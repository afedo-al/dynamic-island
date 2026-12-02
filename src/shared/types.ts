/** Lo que una app/script manda al Island (ver src-tauri/src/events_server.rs). */
export interface Activity {
  id: string;
  source?: string;
  title: string;
  subtitle?: string;
  icon?: string;
  progress?: number;
  priority?: number;
  ttl?: number;
  accent?: string;
  actions?: { id: string; label: string }[];
}

/** Lo que suena en Windows (src-tauri/src/media.rs). */
export interface MediaState {
  title: string;
  artist: string;
  album: string;
  source: string;
  playing: boolean;
  positionMs: number;
  durationMs: number;
  updatedAtMs: number;
  artwork: string | null;
  canNext: boolean;
  canPrevious: boolean;
}

/** src-tauri/src/system.rs */
export interface SystemStats {
  battery: { percent: number; charging: boolean } | null;
  cpu: number;
  ram: number;
  volume: { level: number; muted: boolean } | null;
}

/** null = el equipo no tiene esa radio. */
export interface Radios {
  wifi: boolean | null;
  bluetooth: boolean | null;
}

export interface PinnedApp {
  path: string;
  name: string;
  icon: string | null;
}

/** Ventana abierta tal como la reporta el backend. */
export interface WindowInfo {
  hwnd: number;
  title: string;
  exe: string;
  appName: string;
  icon: string | null;
  active: boolean;
  minimized: boolean;
  /** Monitor en el que está la ventana. */
  monitor: number;
}
