import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { AnimatePresence, motion } from "motion/react";
import { invoke } from "@tauri-apps/api/core";
import type { MediaState } from "../shared/types";
import { useTauriEvent } from "../shared/useTauriEvent";
import { currentLine, type Lyrics } from "./useLyrics";

const spring = { type: "spring", stiffness: 420, damping: 34 } as const;
const slide = {
  initial: { y: 12, opacity: 0, filter: "blur(4px)" },
  animate: { y: 0, opacity: 1, filter: "blur(0px)" },
  exit: { y: -12, opacity: 0, filter: "blur(4px)" },
  transition: { duration: 0.28, ease: [0.2, 0.8, 0.2, 1] },
} as const;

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
export function usePosition(media: MediaState, tickMs = 500): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!media.playing) return;
    const t = window.setInterval(() => setNow(Date.now()), tickMs);
    return () => window.clearInterval(t);
  }, [media.playing, tickMs]);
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

/** Carátula; al cambiar de canción gira como una tarjeta (giro 3D). */
function Artwork({ media, size, radius, glow }: { media: MediaState; size: number; radius: number; glow?: boolean }) {
  return (
    <span
      className={`artwork-wrap ${glow ? "glow" : ""}`}
      style={{ width: size, height: size, borderRadius: radius, perspective: 400 }}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {media.artwork ? (
          <motion.img
            key={media.artwork.slice(-48)}
            className="artwork"
            src={media.artwork}
            alt=""
            style={{ borderRadius: radius }}
            initial={{ opacity: 0, rotateY: 90, scale: 0.9 }}
            animate={{ opacity: 1, rotateY: 0, scale: 1 }}
            exit={{ opacity: 0, rotateY: -90, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 260, damping: 24 }}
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

/** Texto que entra desde abajo al cambiar (título o línea de la letra). */
function SlideText({ text, className }: { text: string; className: string }) {
  return (
    <span className={`slide-text ${className}`}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={text} {...slide}>
          {text}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/** Línea de la letra que suena ahora (o null si no hay letra sincronizada). */
function useCurrentLyric(media: MediaState, lyrics: Lyrics | null | undefined) {
  const position = usePosition(media, 200);
  if (!lyrics || lyrics.status !== "found" || !lyrics.synced) return null;
  const { index } = currentLine(lyrics.lines, position);
  const line = lyrics.lines[index]?.text;
  return line ? line : index >= 0 ? "♪" : null;
}

/** Píldora: carátula + título (o la línea de la letra) + barras. */
export function MediaCompact({
  media,
  levels,
  lyrics,
}: {
  media: MediaState;
  levels?: number[] | null;
  lyrics?: Lyrics | null;
}) {
  const lyric = useCurrentLyric(media, lyrics);
  return (
    <>
      <Artwork media={media} size={24} radius={7} glow />
      <SlideText className={`title ${lyric ? "lyric" : ""}`} text={lyric ?? media.title} />
      <Bars playing={media.playing} levels={levels} />
    </>
  );
}

/**
 * Barra de progreso en forma de onda: la parte ya reproducida ondula mientras
 * suena y se aplana en pausa.
 */
function WaveProgress({ progress, playing }: { progress: number; playing: boolean }) {
  const path = useMemo(() => {
    let d = "M0 5";
    for (let x = 0; x < 1200; x += 20) d += ` q5 -4 10 0 t10 0`;
    return d;
  }, []);
  return (
    <div className="wave-track">
      <motion.div className="wave-played" animate={{ width: `${progress * 100}%` }} transition={spring}>
        <svg className={`wave ${playing ? "moving" : ""}`} width="1200" height="10" viewBox="0 0 1200 10" aria-hidden="true">
          <path d={path} />
        </svg>
      </motion.div>
      <motion.span className="wave-knob" animate={{ left: `${progress * 100}%` }} transition={spring} />
    </div>
  );
}

/** Letra con efecto karaoke: la línea actual se "llena" mientras se canta. */
function LyricsView({ media, lyrics }: { media: MediaState; lyrics: Lyrics }) {
  const position = usePosition(media, 100);

  if (lyrics.status === "loading") {
    return (
      <div className="lyrics state">
        <span className="lyrics-dots"><i /><i /><i /></span> Buscando la letra…
      </div>
    );
  }
  if (lyrics.status === "none") {
    return <div className="lyrics state">No se encontró letra para esta canción.</div>;
  }
  if (!lyrics.synced) {
    return (
      <div className="lyrics plain">
        {lyrics.lines.map((l, i) => (
          <p key={i}>{l.text || " "}</p>
        ))}
      </div>
    );
  }

  const { index, progress } = currentLine(lyrics.lines, position);
  const LINE = 24;
  return (
    <div className="lyrics synced">
      <motion.div
        className="lyrics-scroll"
        animate={{ y: LINE * 1.5 - Math.max(index, 0) * LINE }}
        transition={{ type: "spring", stiffness: 170, damping: 26 }}
      >
        {lyrics.lines.map((l, i) => {
          const d = i - index;
          const isNow = d === 0;
          return (
            <motion.p
              key={i}
              className={isNow ? "now" : d < 0 ? "past" : "future"}
              style={isNow ? ({ "--p": `${progress * 100}%` } as CSSProperties) : undefined}
              animate={{ opacity: isNow ? 1 : Math.max(0.18, 0.55 - Math.abs(d) * 0.14), scale: isNow ? 1 : 0.96 }}
              transition={{ duration: 0.3 }}
            >
              {l.text || "♪"}
            </motion.p>
          );
        })}
      </motion.div>
    </div>
  );
}

/** Tarjeta completa con controles (Island expandido). */
export function MediaCard({
  media,
  levels,
  lyrics,
  lyricsOpen = false,
  onToggleLyrics,
}: {
  media: MediaState;
  levels?: number[] | null;
  lyrics?: Lyrics | null;
  lyricsOpen?: boolean;
  onToggleLyrics?: () => void;
}) {
  const position = usePosition(media);
  const progress = media.durationMs > 0 ? position / media.durationMs : 0;
  const call = (cmd: string) => () => invoke(cmd).catch(() => {});
  const hasLyrics = lyrics && lyrics.status !== "none";

  return (
    <div className="media-card">
      <div className="media-top">
        <Artwork media={media} size={60} radius={14} glow />
        <div className="text">
          <SlideText className="title" text={media.title} />
          <span className="subtitle">{media.artist || media.album}</span>
          <span className="source">
            <Bars playing={media.playing} levels={levels} max={10} /> {sourceName(media.source)}
          </span>
        </div>
        {lyrics && onToggleLyrics && (
          <motion.button
            className={`lyrics-toggle ${lyricsOpen ? "on" : ""}`}
            whileTap={{ scale: 0.88 }}
            onClick={onToggleLyrics}
            disabled={!hasLyrics && !lyricsOpen}
            aria-pressed={lyricsOpen}
            title={hasLyrics ? "Letra" : "Sin letra"}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 6h11M4 10h11M4 14h7" />
              <circle cx="17.5" cy="16.5" r="2.5" />
              <path d="M20 16.5V7l-3 1" />
            </svg>
          </motion.button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {lyricsOpen && lyrics && (
          <motion.div
            key="lyrics"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 100 }}
            exit={{ opacity: 0, height: 0 }}
            transition={spring}
            style={{ overflow: "hidden" }}
          >
            <LyricsView media={media} lyrics={lyrics} />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="media-bottom">
        {media.durationMs > 0 && (
          <div className="media-progress">
            <span>{formatTime(position)}</span>
            <WaveProgress progress={progress} playing={media.playing} />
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
