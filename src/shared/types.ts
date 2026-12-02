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
}
