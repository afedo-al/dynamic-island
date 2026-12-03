import { useEffect, useState } from "react";
import type { MediaState } from "../shared/types";

/**
 * Letras desde LRCLIB (https://lrclib.net): base abierta, gratuita y sin
 * cuenta. Solo se envían título, artista, álbum y duración de la canción.
 */

export interface LyricLine {
  /** Inicio de la línea en ms (en letras sin sincronizar, -1). */
  t: number;
  text: string;
}

export type Lyrics =
  | { status: "loading" }
  | { status: "none" }
  | { status: "found"; synced: boolean; lines: LyricLine[] };

const cache = new Map<string, Lyrics>();
const API = "https://lrclib.net/api";

/** "[01:23.45] texto" → líneas ordenadas por tiempo (admite varias marcas por línea). */
export function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!stamps.length) continue;
    const text = raw.replace(/\[[^\]]*\]/g, "").trim();
    for (const s of stamps) {
      lines.push({ t: Math.round((Number(s[1]) * 60 + Number(s[2])) * 1000), text });
    }
  }
  return lines.sort((a, b) => a.t - b.t);
}

/** Quita añadidos típicos ("- Remastered 2011", "(feat. X)") para buscar mejor. */
function cleanTitle(title: string) {
  return title
    .replace(/\s*[-–]\s*(remaster|live|radio edit|mono|stereo|version|edit).*$/i, "")
    .replace(/\s*[([](feat\.?|ft\.?|with)\s[^)\]]*[)\]]/gi, "")
    .trim();
}

interface LrcLibTrack {
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
  instrumental?: boolean;
}

function toLyrics(track: LrcLibTrack | null): Lyrics {
  if (!track || track.instrumental) return { status: "none" };
  if (track.syncedLyrics) {
    const lines = parseLrc(track.syncedLyrics);
    if (lines.length) return { status: "found", synced: true, lines };
  }
  if (track.plainLyrics) {
    const lines = track.plainLyrics.split(/\r?\n/).map((text) => ({ t: -1, text: text.trim() }));
    return { status: "found", synced: false, lines };
  }
  return { status: "none" };
}

async function fetchLyrics(m: MediaState, signal: AbortSignal): Promise<Lyrics> {
  const artist = m.artist.split(/,|&| x /i)[0].trim();
  const params = new URLSearchParams({ artist_name: artist, track_name: m.title });
  if (m.album) params.set("album_name", m.album);
  if (m.durationMs > 0) params.set("duration", String(Math.round(m.durationMs / 1000)));

  // 1) Coincidencia exacta.
  const exact = await fetch(`${API}/get?${params}`, { signal });
  if (exact.ok) {
    const found = toLyrics(await exact.json());
    if (found.status === "found") return found;
  }
  // 2) Búsqueda flexible: la mejor que tenga letra sincronizada y duración parecida.
  const q = new URLSearchParams({ track_name: cleanTitle(m.title), artist_name: artist });
  const res = await fetch(`${API}/search?${q}`, { signal });
  if (!res.ok) return { status: "none" };
  const list = ((await res.json()) as (LrcLibTrack & { duration?: number })[]) ?? [];
  const target = m.durationMs / 1000;
  const best =
    list.find((t) => t.syncedLyrics && (!target || Math.abs((t.duration ?? target) - target) < 4)) ??
    list.find((t) => t.syncedLyrics) ??
    list.find((t) => t.plainLyrics) ??
    null;
  return toLyrics(best);
}

/** Letra de lo que suena. `null` si está desactivado o no hay música. */
export function useLyrics(media: MediaState | null, enabled: boolean): Lyrics | null {
  const key = media && enabled && media.title ? `${media.artist}|${media.title}|${media.album}` : null;
  const [lyrics, setLyrics] = useState<Lyrics | null>(key ? (cache.get(key) ?? null) : null);
  // Sin conexión no se sabe si hay letra: se vuelve a intentar al rato.
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: solo al cambiar de canción (o al reintentar), no en cada actualización de posición.
  useEffect(() => {
    if (!key || !media) {
      setLyrics(null);
      return;
    }
    const hit = cache.get(key);
    if (hit) {
      setLyrics(hit);
      return;
    }
    setLyrics({ status: "loading" });
    const ctrl = new AbortController();
    let retry = 0;
    fetchLyrics(media, ctrl.signal)
      .then((l) => {
        cache.set(key, l);
        setLyrics(l);
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        // Error de red (no "no hay letra"): no se guarda y se reintenta en 20 s.
        setLyrics({ status: "none" });
        if (attempt < 5) retry = window.setTimeout(() => setAttempt((a) => a + 1), 20_000);
      });
    return () => {
      ctrl.abort();
      window.clearTimeout(retry);
    };
  }, [key, attempt]);

  // Canción nueva: se empieza a contar de cero.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` es justo lo que dispara el reinicio.
  useEffect(() => setAttempt(0), [key]);

  return lyrics;
}

/**
 * Las líneas se resaltan un poco antes de cantarse (como hacen los
 * reproductores), para que dé tiempo a leerlas.
 */
export const LYRICS_LEAD_MS = 250;

/**
 * Línea actual y cuánto se ha cantado de ella (0..1), para el efecto karaoke
 * y el texto deslizante. Antes de la primera línea, `index` es -1 y
 * `progress` mide la intro.
 */
export function currentLine(
  lines: LyricLine[],
  positionMs: number,
): { index: number; progress: number; durationMs: number } {
  let index = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].t <= positionMs) index = i;
    else break;
  }
  const start = index < 0 ? 0 : lines[index].t;
  const end = lines[index + 1]?.t ?? start + 5000;
  const durationMs = Math.max(1, end - start);
  return { index, progress: Math.min(1, Math.max(0, (positionMs - start) / durationMs)), durationMs };
}
