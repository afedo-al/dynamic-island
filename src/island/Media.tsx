import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AnimatePresence, motion } from "motion/react";
import { invoke } from "@tauri-apps/api/core";
import type { MediaState } from "../shared/types";
import { useTauriEvent } from "../shared/useTauriEvent";
import { currentLine, LYRICS_LEAD_MS, type LyricLine, type Lyrics } from "./useLyrics";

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
  return positionAt(media, now);
}

function positionAt(media: MediaState, now: number) {
  const elapsed = media.playing ? Math.max(0, now - media.updatedAtMs) : 0;
  return Math.min(media.positionMs + elapsed, media.durationMs || Infinity);
}

/** Como usePosition, pero a cada fotograma: para la letra y el texto deslizante. */
function useSmoothPosition(media: MediaState): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!media.playing) return;
    let frame = 0;
    const tick = () => {
      setNow(Date.now());
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [media.playing]);
  return positionAt(media, now);
}

/**
 * Texto tipo letrero LED: si no cabe, se desliza hacia la izquierda.
 * - Con `progress` (0..1, lo cantado de la línea) el desplazamiento va al
 *   ritmo de la canción: espera un momento, recorre el texto y termina justo
 *   antes de la línea siguiente. En pausa se queda quieto.
 * - Sin `progress` (título), pasa en bucle continuo.
 */
export function Marquee({
  text,
  progress,
  innerClassName,
  innerStyle,
}: {
  text: string;
  progress?: number;
  innerClassName?: string;
  innerStyle?: CSSProperties;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState({ overflow: 0, width: 0 });

  useLayoutEffect(() => {
    const measure = () => {
      if (!box.current || !inner.current) return;
      const width = inner.current.scrollWidth;
      setSize({ overflow: Math.max(0, Math.ceil(width - box.current.clientWidth)), width });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, [text]);

  const { overflow, width } = size;
  const moving = overflow > 2;

  if (moving && progress == null) {
    // Bucle: dos copias seguidas; al llegar a la segunda se reinicia sin salto.
    const GAP = 48;
    const distance = width + GAP;
    return (
      <span ref={box} className="marquee scrolling">
        <span
          className="marquee-loop"
          style={{ "--d": `${-distance}px`, animationDuration: `${Math.max(6, distance / 32)}s` } as CSSProperties}
        >
          <span ref={inner} className={innerClassName} style={innerStyle}>{text}</span>
          <span className={innerClassName} style={{ ...innerStyle, marginLeft: GAP }} aria-hidden="true">{text}</span>
        </span>
      </span>
    );
  }

  // Espera el 12 % de la línea, se desliza hasta el 85 % y se queda al final.
  const t = progress == null ? 0 : Math.min(1, Math.max(0, (progress - 0.12) / 0.73));
  const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
  const x = moving ? -(overflow + 6) * eased : 0;
  return (
    <span ref={box} className={`marquee ${moving ? "scrolling" : ""} ${moving && t >= 1 ? "at-end" : ""} ${moving && t > 0 && t < 1 ? "mid" : ""}`}>
      <span
        ref={inner}
        className={innerClassName}
        style={{ ...innerStyle, transform: `translateX(${x}px)` }}
      >
        {text}
      </span>
    </span>
  );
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

/**
 * Texto que entra desde abajo al cambiar (título o línea de la letra) y, si
 * no cabe, se desliza como un letrero.
 */
function SlideText({ text, className, progress }: { text: string; className: string; progress?: number }) {
  return (
    <span className={`slide-text ${className}`}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={text} {...slide}>
          <Marquee text={text} progress={progress} innerClassName={className.includes("lyric") ? "lyric-fill" : undefined} />
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/** Línea de la letra que suena ahora (o null si no hay letra sincronizada). */
function useCurrentLyric(media: MediaState, lyrics: Lyrics | null | undefined) {
  const position = useSmoothPosition(media) + LYRICS_LEAD_MS;
  if (!lyrics || lyrics.status !== "found" || !lyrics.synced) return null;
  const { index, progress } = currentLine(lyrics.lines, position);
  const line = lyrics.lines[index]?.text;
  if (index < 0) return null;
  return { text: line || "♪", progress };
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
      <SlideText
        className={`title ${lyric ? "lyric" : ""}`}
        text={lyric?.text ?? media.title}
        progress={lyric?.progress}
      />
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

/** Pausa instrumental: tres puntos que se encienden mientras dura. */
function LyricDots({ progress }: { progress: number }) {
  return (
    <span className="lyric-dots" aria-label="Instrumental">
      {[0, 1, 2].map((i) => (
        <i key={i} style={{ opacity: 0.25 + 0.75 * Math.min(1, Math.max(0, progress * 3 - i)) }} />
      ))}
    </span>
  );
}

/** Altura de cada línea de la letra sincronizada (px). */
const LINE = 30;
/** Antes de la primera línea, si la intro es larga, se muestran los puntos. */
const INTRO_MIN_MS = 2500;

/**
 * Letra sincronizada: la línea que suena va en el centro, se "llena" de color
 * mientras se canta y, si es larga, se desliza como un letrero. Al pulsar una
 * línea, la canción salta a ese momento.
 */
function LyricsView({ media, lyrics }: { media: MediaState; lyrics: Lyrics }) {
  const position = useSmoothPosition(media) + LYRICS_LEAD_MS;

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

  return <SyncedLyrics lines={lyrics.lines} position={position} />;
}

function SyncedLyrics({ lines: raw, position }: { lines: LyricLine[]; position: number }) {
  // Intro larga: una "línea" vacía al principio para mostrar los puntos.
  const lines = useMemo(
    () => (raw.length && raw[0].t > INTRO_MIN_MS ? [{ t: 0, text: "" }, ...raw] : raw),
    [raw],
  );
  const { index, progress } = currentLine(lines, position);
  const seek = (t: number) => invoke("media_seek", { positionMs: Math.max(0, t) }).catch(() => {});

  return (
    <div className="lyrics synced">
      <motion.div
        className="lyrics-scroll"
        animate={{ y: LINE * 2 - Math.max(index, 0) * LINE }}
        transition={{ type: "spring", stiffness: 160, damping: 24 }}
      >
        {lines.map((l, i) => {
          const d = i - index;
          const isNow = d === 0;
          return (
            <motion.p
              key={i}
              className={isNow ? "now" : d < 0 ? "past" : "future"}
              animate={{
                opacity: isNow ? 1 : Math.max(0.16, (d < 0 ? 0.42 : 0.6) - (Math.abs(d) - 1) * 0.15),
                scale: isNow ? 1 : 0.94,
              }}
              transition={{ duration: 0.35 }}
              onClick={() => seek(l.t)}
            >
              {!l.text ? (
                <LyricDots progress={isNow ? progress : 0} />
              ) : isNow ? (
                <Marquee
                  text={l.text}
                  progress={progress}
                  innerClassName="karaoke"
                  innerStyle={{ "--p": `${progress * 100}%` } as CSSProperties}
                />
              ) : (
                <span className="lyric-text">{l.text}</span>
              )}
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
            animate={{ opacity: 1, height: 150 }}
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
