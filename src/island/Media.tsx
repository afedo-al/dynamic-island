import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { invoke } from "@tauri-apps/api/core";
import type { MediaState } from "../shared/types";
import { useTauriEvent } from "../shared/useTauriEvent";

const spring = { type: "spring", stiffness: 420, damping: 34 } as const;

/** Lo que suena en Windows (Spotify, navegador, etc.), vía el proveedor SMTC. */
export function useMedia(): MediaState | null {
  const [media, setMedia] = useState<MediaState | null>(null);
  useEffect(() => {
    invoke<MediaState | null>("media_current").then(setMedia).catch(() => {});
  }, []);
  useTauriEvent<MediaState | null>("media-update", setMedia);
  return media;
}

/** Posición interpolada: las apps solo avisan al cambiar de estado, no cada segundo. */
function usePosition(media: MediaState): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!media.playing) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [media.playing]);
  const elapsed = media.playing ? Math.max(0, now - media.updatedAtMs) : 0;
  return Math.min(media.positionMs + elapsed, media.durationMs || Infinity);
}

function formatTime(ms: number) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** "Spotify.exe" → "Spotify", "Microsoft.ZuneMusic_8wek…!Microsoft.ZuneMusic" → "ZuneMusic". */
function sourceName(source: string) {
  const app = (source.split("!").pop() ?? source).replace(/\.exe$/i, "");
  return app.split(".").pop() ?? app;
}

function Artwork({ media, size, radius, glow }: { media: MediaState; size: number; radius: number; glow?: boolean }) {
  return (
    <span className={`artwork-wrap ${glow ? "glow" : ""}`} style={{ width: size, height: size, borderRadius: radius }}>
      <AnimatePresence mode="popLayout" initial={false}>
        {media.artwork ? (
          <motion.img
            key={media.artwork.slice(-48)}
            className="artwork"
            src={media.artwork}
            alt=""
            style={{ borderRadius: radius }}
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.08 }}
            transition={spring}
          />
        ) : (
          <span className="artwork placeholder" style={{ borderRadius: radius }}>♪</span>
        )}
      </AnimatePresence>
    </span>
  );
}

/**
 * Barras con el color de la carátula. Con `levels` (audio real del sistema)
 * siguen al sonido; sin ellos, usan una animación de reserva.
 */
export function Bars({ playing, levels, max = 15 }: { playing: boolean; levels?: number[] | null; max?: number }) {
  const live = playing && !!levels;
  return (
    <span className={`bars ${playing && !live ? "playing" : ""} ${live ? "live" : ""}`} aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          style={
            live
              ? { height: `${3 + levels![i] * (max - 3)}px` }
              : { animationDelay: `${i * -0.19}s`, animationDuration: `${0.7 + (i % 3) * 0.17}s` }
          }
        />
      ))}
    </span>
  );
}

/** Píldora: carátula + título + barras. */
export function MediaCompact({ media, levels }: { media: MediaState; levels?: number[] | null }) {
  return (
    <>
      <Artwork media={media} size={24} radius={7} glow />
      <span className="title">{media.title}</span>
      <Bars playing={media.playing} levels={levels} />
    </>
  );
}

/** Tarjeta completa con controles (Island expandido). */
export function MediaCard({ media, levels }: { media: MediaState; levels?: number[] | null }) {
  const position = usePosition(media);
  const progress = media.durationMs > 0 ? position / media.durationMs : 0;
  const call = (cmd: string) => () => invoke(cmd).catch(() => {});

  return (
    <div className="media-card">
      <div className="media-top">
        <Artwork media={media} size={60} radius={14} glow />
        <div className="text">
          <span className="title">{media.title}</span>
          <span className="subtitle">{media.artist || media.album}</span>
          <span className="source">
            <Bars playing={media.playing} levels={levels} max={10} /> {sourceName(media.source)}
          </span>
        </div>
      </div>
      <div className="media-bottom">
        {media.durationMs > 0 && (
          <div className="media-progress">
            <span>{formatTime(position)}</span>
            <div className="bar">
              <motion.div className="fill" animate={{ width: `${progress * 100}%` }} transition={spring} />
            </div>
            <span>-{formatTime(Math.max(0, media.durationMs - position))}</span>
          </div>
        )}
        <div className="controls">
          <motion.button whileTap={{ scale: 0.85 }} aria-label="Anterior" disabled={!media.canPrevious} onClick={call("media_previous")}>
            <svg viewBox="0 0 24 24"><path d="M6 5h2v14H6zM20 5v14L9 12z" /></svg>
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.85 }}
            className="play"
            aria-label={media.playing ? "Pausar" : "Reproducir"}
            onClick={call("media_toggle")}
          >
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.svg
                key={media.playing ? "pause" : "play"}
                viewBox="0 0 24 24"
                initial={{ scale: 0.4, opacity: 0, rotate: -30 }}
                animate={{ scale: 1, opacity: 1, rotate: 0 }}
                exit={{ scale: 0.4, opacity: 0, rotate: 30 }}
                transition={spring}
              >
                {media.playing ? <path d="M6 5h4v14H6zM14 5h4v14h-4z" /> : <path d="M7 4v16l13-8z" />}
              </motion.svg>
            </AnimatePresence>
          </motion.button>
          <motion.button whileTap={{ scale: 0.85 }} aria-label="Siguiente" disabled={!media.canNext} onClick={call("media_next")}>
            <svg viewBox="0 0 24 24"><path d="M16 5h2v14h-2zM4 5v14l11-7z" /></svg>
          </motion.button>
        </div>
      </div>
    </div>
  );
}
